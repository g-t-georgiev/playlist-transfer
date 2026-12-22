import { PlaylistFile } from "../../core/PlaylistFile.ts";
import type { Playlist, PlaylistSummary } from "../../core/playlist.ts";
import type { PopupPorts } from "../../core/ports.ts";
import {
  countVideos,
  createButton,
  createElement,
  createMessage,
  errorText,
  type Component,
} from "../components/dom.ts";
import { Notice } from "../components/Notice.ts";
import { PlaylistPicker } from "../components/PlaylistPicker.ts";
import { VideoList } from "../components/VideoList.ts";

export interface ExportViewOptions {
  /** The ID of a playlist to open as soon as the list of playlists is in. */
  initialPlaylist?: string | undefined;
  /** Replaces the file picker where the popup can't survive it (Firefox): reopens the export in a tab. */
  openRecoverTab?: ((playlistId: string) => void) | undefined;
}

/** Pick a playlist, untick what to leave out, download the file. */
export class ExportView implements Component {
  readonly element = createElement("div", { className: "pt-view" });
  readonly #ports: PopupPorts;
  readonly #options: ExportViewOptions;
  #initialPlaylist: string | undefined;
  readonly #recoveryInput = createElement("input", {
    attributes: {
      type: "file",
      accept: ".json,application/json",
      "aria-label": "Earlier export of this playlist",
    },
  });
  readonly #picker = new PlaylistPicker((summary) => void this.#load(summary));
  readonly #body = createElement("div", { className: "pt-view-body" });
  readonly #notice = new Notice();
  readonly #button = createButton("Export", "primary", () => this.#export());
  #playlist: Playlist | null = null;
  #videoList: VideoList | null = null;
  /** The latest playlist asked for: slower, earlier answers are dropped. */
  #requested: PlaylistSummary | null = null;

  constructor(ports: PopupPorts, options: ExportViewOptions = {}) {
    this.#ports = ports;
    this.#options = options;
    this.#initialPlaylist = options.initialPlaylist;
    this.#recoveryInput.hidden = true;
    this.#recoveryInput.addEventListener("change", () => {
      const file = this.#recoveryInput.files?.[0];
      // Otherwise choosing the same file again wouldn't fire "change".
      this.#recoveryInput.value = "";
      if (file) void this.recoverFrom(file);
    });
    this.element.append(
      this.#picker.element,
      this.#body,
      createElement("footer", { className: "pt-footer" }, [this.#notice.element, this.#button]),
      this.#recoveryInput,
    );
    this.#showHint();
  }

  /** (Re)loads the playlists to choose from. */
  async refresh(): Promise<void> {
    this.#picker.disabled = true;
    try {
      this.#picker.setPlaylists(await this.#ports.library.list());
      this.#picker.disabled = false;
      const initial = this.#initialPlaylist;
      this.#initialPlaylist = undefined;
      if (initial !== undefined && this.#picker.selectById(initial)) return;
      if (!this.#requested) this.#showHint();
    } catch (error) {
      this.#body.replaceChildren(
        createMessage("warning", "Couldn't load your playlists", errorText(error), [
          createButton("Try again", "secondary", () => void this.refresh()),
        ]),
      );
    }
  }

  #showHint(): void {
    this.#body.replaceChildren(
      createMessage(
        "list",
        "Pick a playlist to start",
        "You can leave videos out before you export.",
      ),
    );
    this.#update();
  }

  async #load(summary: PlaylistSummary): Promise<void> {
    this.#requested = summary;
    this.#playlist = null;
    this.#videoList = null;
    this.#notice.clear();
    const loading = createElement("p", { className: "pt-loading", text: "Loading videos…" });
    this.#body.replaceChildren(loading);
    this.#update();

    try {
      const playlist = await this.#ports.library.get(summary.id, (loaded) => {
        loading.textContent = `Loading videos… ${loaded.toLocaleString("en")}`;
      });
      if (this.#requested !== summary) return;
      this.#playlist = playlist;
      this.#videoList = new VideoList(playlist.videos, {
        thumbnailUrl: this.#ports.thumbnailUrl,
        openUrl: this.#ports.openUrl,
        onChange: () => {
          this.#notice.clear();
          this.#update();
        },
        onRecover: () => this.#chooseRecoveryFile(summary),
        searchVideos: (query) => this.#ports.videoSearch.search(query),
      });
      this.#body.replaceChildren(this.#videoList.element);
    } catch (error) {
      if (this.#requested !== summary) return;
      this.#body.replaceChildren(
        createMessage("warning", "Couldn't load this playlist", errorText(error), [
          createButton("Try again", "secondary", () => void this.#load(summary)),
        ]),
      );
    }
    this.#update();
  }

  #update(): void {
    const count = this.#videoList?.selected.length ?? 0;
    this.#button.disabled = count === 0;
    this.#button.textContent = count === 0 ? "Export" : `Export ${countVideos(count)}`;
  }

  /**
   * Fills in what deleted and private videos were from an earlier export of the playlist,
   * which knew them while they were still available.
   */
  async recoverFrom(file: File): Promise<void> {
    const list = this.#videoList;
    if (!list) return;
    try {
      const { knownVideos } = PlaylistFile.parse(await file.text());
      const missing = list.unknownCount;
      const recovered = list.recover(knownVideos);
      if (recovered > 0) {
        this.#notice.show(`Recovered ${recovered} of ${missing} from ${file.name}`, "good");
      } else {
        this.#notice.show(
          "That file doesn't say what the missing videos were. Try an export from before they went missing.",
          "bad",
        );
      }
    } catch (error) {
      this.#notice.show(errorText(error), "bad");
    }
  }

  #chooseRecoveryFile(summary: PlaylistSummary): void {
    if (this.#options.openRecoverTab) this.#options.openRecoverTab(summary.id);
    else this.#recoveryInput.click();
  }

  #export(): void {
    if (!this.#playlist || !this.#videoList) return;
    const { title, description, privacy } = this.#playlist;
    const videos = this.#videoList.kept;
    const file = new PlaylistFile({ title, description, privacy, videos });
    this.#ports.saveFile(file.fileName, file.serialize());
    const lost = videos.filter(({ available }) => !available).length;
    this.#notice.show(
      lost === 0
        ? `Exported to ${file.fileName}`
        : `Exported to ${file.fileName}, with ${countVideos(lost)} deleted or private kept by ID`,
      "good",
    );
  }
}
