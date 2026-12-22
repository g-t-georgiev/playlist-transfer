import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  type ListedVideo,
  type Playlist,
  type PlaylistDraft,
  type PlaylistSummary,
  type Privacy,
} from "../../core/playlist.ts";
import type { ImportRequest, PopupPorts } from "../../core/ports.ts";
import {
  countVideos,
  createButton,
  createElement,
  errorText,
  type Component,
} from "../components/dom.ts";
import { Notice } from "../components/Notice.ts";
import { PrivacyField } from "../components/PrivacyField.ts";
import { SameNameNotice } from "../components/SameNameNotice.ts";
import { VideoList } from "../components/VideoList.ts";

export interface ReviewFormOptions {
  /** A file's videos say whether they are available. Those of an import that failed all were. */
  draft: PlaylistDraft | Playlist;
  fileName: string;
  error?: string | undefined;
  chooseFile: () => void;
  onSubmit: (request: ImportRequest) => void;
}

/** Where the import will go. `checking` and `unknown` hold it back: it could repeat videos. */
type Target =
  | { kind: "new" }
  | { kind: "checking" }
  | { kind: "unknown" }
  | { kind: "existing"; summary: PlaylistSummary; playlist: Playlist };

/**
 * Edits an import before it starts. While the title is one the user's playlists already
 * have, the import adds its new videos to that playlist instead of creating another.
 */
export class ReviewForm implements Component<HTMLFormElement> {
  readonly element = createElement("form", { className: "pt-form" });
  readonly #library: PopupPorts["library"];
  readonly #options: ReviewFormOptions;

  readonly #title = createElement("input", {
    className: "pt-input",
    attributes: { type: "text", maxlength: String(TITLE_MAX), required: "" },
  });
  readonly #description = createElement("textarea", {
    className: "pt-input",
    attributes: { rows: "2", maxlength: String(DESCRIPTION_MAX), placeholder: "Optional" },
  });
  readonly #privacy: PrivacyField;
  readonly #sameName: SameNameNotice;
  readonly #repeated = createElement("details", { className: "pt-repeated" });
  readonly #videoList: VideoList;
  readonly #submit = createElement("button", {
    className: "pt-button pt-button-primary",
    attributes: { type: "submit" },
  });

  /** The user's playlists that can be added to. Null until loaded. */
  #playlists: PlaylistSummary[] | null = null;
  #target: Target = { kind: "checking" };
  /** The user's own entries, while the form shows an existing playlist's. */
  #ownDetails: { description: string; privacy: Privacy } | null = null;
  /** Identifies the latest check: slower, earlier answers are dropped. */
  #check = 0;

  constructor(ports: PopupPorts, options: ReviewFormOptions) {
    this.#library = ports.library;
    this.#options = options;
    const { draft, fileName, error, chooseFile } = options;

    this.#title.value = draft.title;
    this.#description.value = draft.description;
    this.#privacy = new PrivacyField(draft.privacy);
    this.#sameName = new SameNameNotice({
      onPick: (playlist) => void this.#useExisting(playlist),
      onRetry: () => void this.#findTarget(),
    });
    this.#videoList = new VideoList(
      draft.videos.map((video): ListedVideo => ({ available: true, ...video })),
      {
        thumbnailUrl: ports.thumbnailUrl,
        openUrl: ports.openUrl,
        onChange: () => this.#update(),
        searchVideos: (query) => ports.videoSearch.search(query),
      },
    );
    const notice = new Notice();
    if (error) notice.show(error, "bad");

    this.element.append(
      createElement("div", { className: "pt-form-scroll" }, [
        createElement("p", { className: "pt-file" }, [
          createElement("span", { text: fileName, attributes: { title: fileName } }),
          createButton("Change", "link", chooseFile),
        ]),
        createElement("label", { className: "pt-field" }, ["Title", this.#title]),
        this.#sameName.element,
        createElement("label", { className: "pt-field" }, ["Description", this.#description]),
        this.#privacy.element,
        this.#repeated,
        this.#videoList.element,
      ]),
      createElement("footer", { className: "pt-footer" }, [notice.element, this.#submit]),
    );

    this.#title.addEventListener("input", () => void this.#findTarget());
    this.element.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!this.#submit.disabled) options.onSubmit(this.#createRequest());
    });
    void this.#findTarget();
  }

  /** Decides from the title where the import goes. */
  async #findTarget(): Promise<void> {
    const check = ++this.#check;
    if (this.#playlists === null) {
      this.#sameName.hide();
      this.#setTarget({ kind: "checking" });
      try {
        this.#playlists = (await this.#library.list()).filter(({ canAdd }) => canAdd);
      } catch (error) {
        if (check === this.#check) this.#showUnknown(error);
        return;
      }
      if (check !== this.#check) return;
    }

    const [first] = this.#matches;
    if (first) {
      await this.#useExisting(first);
      return;
    }
    this.#sameName.hide();
    this.#setTarget({ kind: "new" });
  }

  get #matches(): PlaylistSummary[] {
    const title = this.#title.value.trim();
    return (this.#playlists ?? []).filter((playlist) => playlist.title.trim() === title);
  }

  async #useExisting(summary: PlaylistSummary): Promise<void> {
    const check = ++this.#check;
    this.#sameName.show(this.#matches, summary);
    this.#setTarget({ kind: "checking" });
    try {
      const playlist = await this.#library.get(summary.id);
      if (check === this.#check) this.#setTarget({ kind: "existing", summary, playlist });
    } catch (error) {
      if (check === this.#check) this.#showUnknown(error);
    }
  }

  #showUnknown(error: unknown): void {
    this.#sameName.showError(errorText(error));
    this.#setTarget({ kind: "unknown" });
  }

  #setTarget(target: Target): void {
    this.#target = target;
    const existing = target.kind === "existing" ? target.playlist : null;

    this.#showDetailsOf(existing);
    const existingIds = new Set(existing?.videos.map(({ id }) => id));
    this.#videoList.exclude(existingIds);
    this.#showRepeated(this.#options.draft.videos.filter(({ id }) => existingIds.has(id)));
    this.#update();
  }

  /** Shows an existing playlist's description and privacy, locked, or gives the user's own back. */
  #showDetailsOf(existing: Playlist | null): void {
    if (existing) {
      this.#ownDetails ??= { description: this.#description.value, privacy: this.#privacy.value };
      this.#description.value = existing.description;
      this.#privacy.value = existing.privacy;
    } else if (this.#ownDetails) {
      this.#description.value = this.#ownDetails.description;
      this.#privacy.value = this.#ownDetails.privacy;
      this.#ownDetails = null;
    }
    this.#description.disabled = existing !== null;
    this.#privacy.disabled = existing !== null;
  }

  #showRepeated(videos: PlaylistDraft["videos"]): void {
    this.#repeated.hidden = videos.length === 0;
    this.#repeated.replaceChildren(
      createElement("summary", { text: `${countVideos(videos.length)} already in this playlist` }),
      createElement(
        "ul",
        {},
        videos.map(({ title }) => createElement("li", { text: title })),
      ),
    );
  }

  #update(): void {
    const count = this.#videoList.selected.length;
    const isReady = this.#target.kind === "new" || this.#target.kind === "existing";
    this.#submit.disabled = !isReady || count === 0 || this.#title.value.trim() === "";
    this.#submit.textContent = this.#submitLabel(count);
  }

  #submitLabel(count: number): string {
    switch (this.#target.kind) {
      case "checking":
        return "Checking your playlists…";
      case "existing":
        if (this.#videoList.size === 0) return "Nothing new to add";
        return count === 0 ? "Add" : `Add ${countVideos(count, "new ")}`;
      default:
        return count === 0 ? "Import" : `Import ${countVideos(count)}`;
    }
  }

  #createRequest(): ImportRequest {
    // Never an existing playlist's details: after a failure, the draft may become a new playlist.
    const { description, privacy } = this.#ownDetails ?? {
      description: this.#description.value,
      privacy: this.#privacy.value,
    };
    return {
      draft: {
        title: this.#title.value.trim(),
        description: description.trim(),
        privacy,
        videos: this.#videoList.selected,
      },
      fileName: this.#options.fileName,
      addTo: this.#target.kind === "existing" ? this.#target.summary.id : null,
    };
  }
}
