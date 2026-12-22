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

/** Pick a playlist, untick what to leave out, download the file. */
export class ExportView implements Component {
  readonly element = createElement("div", { className: "pt-view" });
  readonly #ports: PopupPorts;
  readonly #picker = new PlaylistPicker((summary) => void this.#load(summary));
  readonly #body = createElement("div", { className: "pt-view-body" });
  readonly #notice = new Notice();
  readonly #button = createButton("Export", "primary", () => this.#export());
  #playlist: Playlist | null = null;
  #videoList: VideoList | null = null;
  /** The latest playlist asked for: slower, earlier answers are dropped. */
  #requested: PlaylistSummary | null = null;

  constructor(ports: PopupPorts) {
    this.#ports = ports;
    this.element.append(
      this.#picker.element,
      this.#body,
      createElement("footer", { className: "pt-footer" }, [this.#notice.element, this.#button]),
    );
    this.#showHint();
  }

  /** (Re)loads the playlists to choose from. */
  async refresh(): Promise<void> {
    this.#picker.disabled = true;
    try {
      this.#picker.setPlaylists(await this.#ports.library.list());
      this.#picker.disabled = false;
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

  #export(): void {
    if (!this.#playlist || !this.#videoList) return;
    const { title, description, privacy } = this.#playlist;
    const videos = this.#videoList.selected;
    const file = new PlaylistFile({ title, description, privacy, videos });
    this.#ports.saveFile(file.fileName, file.serialize());
    this.#notice.show(`Exported to ${file.fileName}`, "good");
  }
}
