import { PlaylistFile } from "../../core/PlaylistFile.ts";
import type { Playlist, PlaylistDraft } from "../../core/playlist.ts";
import {
  subjectOf,
  type ImportRequest,
  type ImportState,
  type ImportSubject,
  type PopupPorts,
} from "../../core/ports.ts";
import {
  countVideos,
  createButton,
  createElement,
  createMessage,
  errorText,
  type Component,
} from "../components/dom.ts";
import { Notice } from "../components/Notice.ts";
import { PRIVACY_LABELS } from "../components/PrivacyField.ts";
import { ReviewForm } from "./ReviewForm.ts";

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

  #showReview(draft: PlaylistDraft | Playlist, fileName: string, error?: string): void {
    this.#isBusy = true;
    const form = new ReviewForm(this.#ports, {
      draft,
      fileName,
      error,
      chooseFile: this.#options.chooseFile,
      onSubmit: (request) => void this.#import(request),
    });
    this.element.replaceChildren(form.element);
  }

  async #import(request: ImportRequest): Promise<void> {
    const { draft, fileName } = request;
    this.#showProgress(subjectOf(request), 0, draft.videos.length);
    try {
      await this.#ports.importer.start(request);
    } catch (error) {
      // Back to the form, with the user's edits.
      this.#showReview(draft, fileName, errorText(error));
    }
  }

  #showImport(state: ImportState): void {
    this.#isBusy = true;
    switch (state.status) {
      case "running":
        this.#showProgress(state, state.done, state.total);
        return;
      case "failed":
        this.#showReview(state.request.draft, state.request.fileName, state.error);
        void this.#ports.importer.dismiss();
        return;
      case "done":
        this.#showResult(state);
        this.#options.onImported();
    }
  }

  #showProgress({ title, isExisting }: ImportSubject, done: number, total: number): void {
    this.element.replaceChildren(
      createElement("div", { className: "pt-message" }, [
        createElement("h2", { text: `${isExisting ? "Adding to" : "Creating"} “${title}”` }),
        createElement("progress", {
          attributes: { max: String(total), value: String(done), "aria-label": "Import progress" },
        }),
        createElement("p", { text: `${done} of ${countVideos(total)}` }),
        createElement("p", { text: "You can keep browsing, but leave this YouTube tab open." }),
      ]),
    );
  }

  #showResult(state: ImportState & { status: "done" }): void {
    const { url, skipped, stopped } = state.result;
    const { heading, text } = describeResult(state);
    const message = createMessage(stopped ? "warning" : "check", heading, text, [
      createButton("Open playlist", "primary", () => {
        void this.#ports.importer.dismiss();
        this.#ports.openUrl(url);
      }),
      createButton("Import another", "link", () => {
        void this.#ports.importer.dismiss();
        this.#showStart();
      }),
    ]);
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

function describeResult({ title, privacy, isExisting, result }: ImportState & { status: "done" }): {
  heading: string;
  text: string;
} {
  const added = `${countVideos(result.added)} added`;
  if (result.stopped) {
    const { reason, missing } = result.stopped;
    return {
      heading: `“${title}” is incomplete`,
      text: `${added}, ${missing} still missing. ${reason} Import the same file again to add the rest.`,
    };
  }
  return isExisting
    ? { heading: `Added to “${title}”`, text: `${added}.` }
    : {
        heading: `“${title}” is on YouTube`,
        text: `${added}, ${PRIVACY_LABELS[privacy].toLowerCase()} playlist.`,
      };
}
