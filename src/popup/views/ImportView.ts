import { PlaylistFile } from "../../core/PlaylistFile.ts";
import {
  DESCRIPTION_MAX,
  PRIVACY_OPTIONS,
  TITLE_MAX,
  type PlaylistDraft,
  type Privacy,
} from "../../core/playlist.ts";
import type { ImportState, PopupPorts } from "../../core/ports.ts";
import {
  countVideos,
  createButton,
  createElement,
  createMessage,
  errorText,
  uniqueId,
  type Component,
} from "../components/dom.ts";
import { Notice } from "../components/Notice.ts";
import { VideoList } from "../components/VideoList.ts";

const PRIVACY_LABELS: Record<Privacy, string> = {
  private: "Private",
  unlisted: "Unlisted",
  public: "Public",
};

export interface ImportViewOptions {
  /** Opens the file picker, or whatever replaces it. */
  chooseFile: () => void;
  onImported: () => void;
  /** Explains a "Choose file" button that opens a tab instead of a file picker. */
  opensTab: boolean;
}

/** Start screen → review and edit → progress → result. */
export class ImportView implements Component {
  readonly element = createElement("div", { className: "pt-view" });
  readonly #ports: PopupPorts;
  readonly #options: ImportViewOptions;
  #isBusy = false;

  constructor(ports: PopupPorts, options: ImportViewOptions) {
    this.#ports = ports;
    this.#options = options;
    this.#showStart();
    ports.importer.onChange((state) => this.#showImport(state));
  }

  /** Picks up an import started before the popup was last closed. Returns whether there is one. */
  async resume(): Promise<boolean> {
    const state = await this.#ports.importer.current();
    if (state) this.#showImport(state);
    return state !== null;
  }

  /** Whether there is a file under review, an import under way, or an outcome to read. */
  get isBusy(): boolean {
    return this.#isBusy;
  }

  async openFile(file: File): Promise<void> {
    try {
      const { draft } = PlaylistFile.parse(await file.text());
      this.#showReview(draft, file.name);
    } catch (error) {
      this.#showStart(errorText(error));
    }
  }

  #showStart(error?: string): void {
    this.#isBusy = false;
    const choose = createButton("Choose file", "primary", this.#options.chooseFile);
    const message = createMessage(
      "file",
      "Choose a playlist file",
      this.#options.opensTab
        ? "Opens in a new tab, because Firefox closes this window when you pick a file."
        : "You can review and edit everything before it's saved to YouTube.",
      [choose],
    );
    if (error) {
      const notice = new Notice();
      notice.show(error, "bad");
      message.append(notice.element);
    }
    this.element.replaceChildren(message);
  }

  #showReview(draft: PlaylistDraft, fileName: string, error?: string): void {
    this.#isBusy = true;

    const title = createElement("input", {
      className: "pt-input",
      attributes: { type: "text", maxlength: String(TITLE_MAX), required: "" },
    });
    title.value = draft.title;
    const description = createElement("textarea", {
      className: "pt-input",
      attributes: { rows: "2", maxlength: String(DESCRIPTION_MAX), placeholder: "Optional" },
    });
    description.value = draft.description;
    const privacy = this.#createPrivacyField(draft.privacy);
    const notice = new Notice();
    if (error) notice.show(error, "bad");

    const submit = createElement("button", {
      className: "pt-button pt-button-primary",
      attributes: { type: "submit" },
    });
    const update = () => {
      const count = videoList.selected.length;
      submit.disabled = count === 0 || title.value.trim() === "";
      submit.textContent = count === 0 ? "Import" : `Import ${countVideos(count)}`;
    };
    const videoList = new VideoList(
      draft.videos.map((video) => ({ ...video, available: true })),
      { thumbnailUrl: this.#ports.thumbnailUrl, onChange: update },
    );
    title.addEventListener("input", update);
    update();

    const form = createElement("form", { className: "pt-form" }, [
      createElement("div", { className: "pt-form-scroll" }, [
        createElement("p", { className: "pt-file" }, [
          createElement("span", { text: fileName, attributes: { title: fileName } }),
          createButton("Change", "link", this.#options.chooseFile),
        ]),
        createElement("label", { className: "pt-field" }, ["Title", title]),
        createElement("label", { className: "pt-field" }, ["Description", description]),
        privacy.element,
        videoList.element,
      ]),
      createElement("footer", { className: "pt-footer" }, [notice.element, submit]),
    ]);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const edited: PlaylistDraft = {
        title: title.value.trim(),
        description: description.value.trim(),
        privacy: privacy.value(),
        videos: videoList.selected,
      };
      void this.#import(edited, fileName);
    });
    this.element.replaceChildren(form);
  }

  #createPrivacyField(selected: Privacy): { element: HTMLElement; value: () => Privacy } {
    const name = uniqueId("privacy");
    const inputs = PRIVACY_OPTIONS.map((value) => {
      const input = createElement("input", { attributes: { type: "radio", name, value } });
      input.checked = value === selected;
      return input;
    });
    const element = createElement("fieldset", { className: "pt-field pt-privacy" }, [
      createElement("legend", { text: "Privacy" }),
      createElement(
        "div",
        { className: "pt-segments" },
        inputs.map((input) =>
          createElement("label", {}, [
            input,
            createElement("span", { text: PRIVACY_LABELS[input.value as Privacy] }),
          ]),
        ),
      ),
    ]);
    return {
      element,
      value: () => (inputs.find((input) => input.checked)?.value ?? "private") as Privacy,
    };
  }

  async #import(draft: PlaylistDraft, fileName: string): Promise<void> {
    this.#showProgress(draft.title, 0, draft.videos.length);
    try {
      await this.#ports.importer.start(draft, fileName);
    } catch (error) {
      // Back to the form, with the user's edits.
      this.#showReview(draft, fileName, errorText(error));
    }
  }

  #showImport(state: ImportState): void {
    this.#isBusy = true;
    switch (state.status) {
      case "running":
        this.#showProgress(state.title, state.done, state.total);
        return;
      case "failed":
        this.#showReview(state.draft, state.fileName, state.error);
        void this.#ports.importer.dismiss();
        return;
      case "done":
        this.#showResult(state);
        this.#options.onImported();
    }
  }

  #showProgress(title: string, done: number, total: number): void {
    this.element.replaceChildren(
      createElement("div", { className: "pt-message" }, [
        createElement("h2", { text: `Creating “${title}”` }),
        createElement("progress", {
          attributes: { max: String(total), value: String(done), "aria-label": "Import progress" },
        }),
        createElement("p", { text: `${done} of ${countVideos(total)}` }),
        createElement("p", { text: "You can keep browsing, but leave this YouTube tab open." }),
      ]),
    );
  }

  #showResult({ title, privacy, result }: ImportState & { status: "done" }): void {
    const { url, added, skipped, stopped } = result;
    const message = createMessage(
      stopped ? "warning" : "check",
      stopped ? `“${title}” is incomplete` : `“${title}” is on YouTube`,
      stopped
        ? `${countVideos(added)} added, ${stopped.missing} still missing. ${stopped.reason}`
        : `${countVideos(added)} added, ${PRIVACY_LABELS[privacy].toLowerCase()} playlist.`,
      [
        createButton("Open playlist", "primary", () => {
          void this.#ports.importer.dismiss();
          this.#ports.openPlaylist(url);
        }),
        createButton("Import another", "link", () => {
          void this.#ports.importer.dismiss();
          this.#showStart();
        }),
      ],
    );
    message.setAttribute("role", "status");
    if (skipped.length > 0) {
      message.append(
        createElement("details", { className: "pt-skipped" }, [
          createElement("summary", {
            text: `${countVideos(skipped.length)} skipped: no longer available`,
          }),
          createElement(
            "ul",
            {},
            skipped.map((video) => createElement("li", { text: video.title })),
          ),
        ]),
      );
    }
    this.element.replaceChildren(message);
  }
}
