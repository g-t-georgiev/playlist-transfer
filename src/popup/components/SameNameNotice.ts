import type { PlaylistSummary } from "../../core/playlist.ts";
import { countVideos, createButton, createElement, createIcon, type Component } from "./dom.ts";

export interface SameNameNoticeOptions {
  /** The user picked another of several playlists with this name. */
  onPick: (playlist: PlaylistSummary) => void;
  onRetry: () => void;
}

/** Warns that the import will go into a playlist the user already has. */
export class SameNameNotice implements Component {
  readonly element = createElement("div", {
    className: "pt-warning",
    attributes: { role: "status" },
  });
  readonly #options: SameNameNoticeOptions;

  constructor(options: SameNameNoticeOptions) {
    this.#options = options;
    this.hide();
  }

  hide(): void {
    this.element.hidden = true;
    this.element.replaceChildren();
  }

  /** `matches` are the user's playlists with this name, `selected` the one to add to. */
  show(matches: PlaylistSummary[], selected: PlaylistSummary): void {
    const text = createElement("div", {}, [
      createElement("strong", { text: `You already have a playlist called “${selected.title}”.` }),
      createElement("p", {
        text: "Only videos it doesn't have yet will be added. Its description and privacy stay as they are. To create a separate playlist, change the title.",
      }),
    ]);
    if (matches.length > 1) text.append(this.#createPicker(matches, selected));
    this.#render(text);
  }

  showError(message: string): void {
    this.#render(
      createElement("div", {}, [
        createElement("strong", { text: "Couldn't check your existing playlists." }),
        createElement("p", { text: message }),
        createButton("Try again", "link", this.#options.onRetry),
      ]),
    );
  }

  #render(text: HTMLElement): void {
    this.element.replaceChildren(createIcon("warning"), text);
    this.element.hidden = false;
  }

  #createPicker(matches: PlaylistSummary[], selected: PlaylistSummary): HTMLElement {
    const select = createElement("select", { className: "pt-input" });
    for (const [index, { id, videoCount }] of matches.entries()) {
      const option = createElement("option", {
        text: `${index + 1}. ${countVideos(videoCount)}`,
        attributes: { value: id },
      });
      option.selected = id === selected.id;
      select.append(option);
    }
    select.addEventListener("change", () => {
      const picked = matches[select.selectedIndex];
      if (picked) this.#options.onPick(picked);
    });
    return createElement("label", {}, [`${matches.length} have this name. Add to:`, select]);
  }
}
