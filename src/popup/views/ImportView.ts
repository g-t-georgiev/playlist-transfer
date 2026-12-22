import { PlaylistFile } from "../../core/PlaylistFile.ts";
import {
  DESCRIPTION_MAX,
  PRIVACY_OPTIONS,
  TITLE_MAX,
  type PlaylistDraft,
  type Privacy,
} from "../../core/playlist.ts";
import type { ImportResult, PopupPorts } from "../../core/ports.ts";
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
  #hasFile = false;

  constructor(ports: PopupPorts, options: ImportViewOptions) {
    this.#ports = ports;
    this.#options = options;
    this.#showStart();
  }

  /** Whether there is a file under review, or being imported. */
  get hasFile(): boolean {
    return this.#hasFile;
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
    this.#hasFile = false;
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
    this.#hasFile = true;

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
    const total = draft.videos.length;
    const bar = createElement("progress", {
      attributes: { max: String(total), value: "0", "aria-label": "Import progress" },
    });
    const status = createElement("p", { text: `0 of ${countVideos(total)} added` });
    this.element.replaceChildren(
      createElement("div", { className: "pt-message" }, [
        createElement("h2", { text: `Creating “${draft.title}”` }),
        bar,
        status,
      ]),
    );

    try {
      const result = await this.#ports.library.create(draft, (done) => {
        bar.value = done;
        status.textContent = `${done} of ${countVideos(total)} added`;
      });
      this.#showResult(draft, result);
      this.#options.onImported();
    } catch (error) {
      // Back to the form, with the user's edits.
      this.#showReview(draft, fileName, errorText(error));
    }
  }

  #showResult(draft: PlaylistDraft, { url, added, skipped }: ImportResult): void {
    this.#hasFile = false;
    const message = createMessage(
      "check",
      `“${draft.title}” is on YouTube`,
      `${countVideos(added)} added, ${PRIVACY_LABELS[draft.privacy].toLowerCase()} playlist.`,
      [
        createButton("Open playlist", "primary", () => this.#ports.openPlaylist(url)),
        createButton("Import another", "link", () => this.#showStart()),
      ],
    );
    message.setAttribute("role", "status");
    if (skipped.length > 0) {
      message.append(
        createElement("details", { className: "pt-skipped" }, [
          createElement("summary", {
            text: `${countVideos(skipped.length)} skipped: no longer on YouTube`,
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
