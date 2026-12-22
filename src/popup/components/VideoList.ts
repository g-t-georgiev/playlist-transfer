import type { ListedVideo, Video } from "../../core/playlist.ts";
import { createElement, formatDuration, type Component } from "./dom.ts";

interface Row {
  video: ListedVideo;
  element: HTMLElement;
  checkbox: HTMLInputElement;
  searchText: string;
}

export interface VideoListOptions {
  thumbnailUrl: (video: Video) => string | null;
  onChange: () => void;
}

/** The videos to export or import, each with a checkbox. Unticking replaces a remove button, so it can be undone. */
export class VideoList implements Component {
  readonly element = createElement("section", {
    className: "pt-videos",
    attributes: { "aria-label": "Videos" },
  });
  readonly #options: VideoListOptions;
  readonly #rows: Row[];
  #excluded: ReadonlySet<string> = new Set();
  #query = "";
  readonly #selectAll: HTMLInputElement;
  readonly #count = createElement("span");
  readonly #empty = createElement("p", { className: "pt-videos-empty", text: "No video matches" });

  constructor(videos: ListedVideo[], options: VideoListOptions) {
    this.#options = options;
    this.#rows = videos.map((video) => this.#createRow(video));
    this.#selectAll = createElement("input", { attributes: { type: "checkbox" } });
    this.#selectAll.addEventListener("change", () => this.#toggleVisible(this.#selectAll.checked));

    const search = createElement("input", {
      className: "pt-input pt-videos-search",
      attributes: { type: "search", placeholder: "Filter", "aria-label": "Filter videos" },
    });
    search.addEventListener("input", () => this.#filter(search.value));

    const list = createElement("ul", { className: "pt-videos-list" });
    list.append(...this.#rows.map((row) => row.element));
    list.addEventListener("change", () => this.#changed());
    this.#empty.hidden = true;

    this.element.append(
      createElement("div", { className: "pt-videos-header" }, [
        createElement("label", { className: "pt-select-all" }, [this.#selectAll, this.#count]),
        search,
      ]),
      list,
      this.#empty,
    );
    this.#update();
  }

  get selected(): Video[] {
    return this.#included.filter(({ checkbox }) => checkbox.checked).map(({ video }) => video);
  }

  /** How many videos the list has, without excluded ones. */
  get size(): number {
    return this.#included.length;
  }

  /** Takes the videos with these IDs out of the list. Ticks are kept for when they come back. */
  exclude(ids: ReadonlySet<string>): void {
    this.#excluded = ids;
    this.#applyVisibility();
  }

  get #included(): Row[] {
    return this.#rows.filter(({ video }) => !this.#excluded.has(video.id));
  }

  #createRow(video: ListedVideo): Row {
    const checkbox = createElement("input", { attributes: { type: "checkbox" } });
    checkbox.checked = video.available;
    checkbox.disabled = !video.available;

    const title = video.available ? video.title : `${video.title} (unavailable)`;
    const element = createElement("li", {}, [
      createElement(
        "label",
        { className: `pt-video${video.available ? "" : " is-unavailable"}`, attributes: { title } },
        [
          checkbox,
          this.#createThumbnail(video),
          createElement("span", { className: "pt-video-text" }, [
            createElement("span", { className: "pt-video-title", text: title }),
            createElement("span", { className: "pt-video-channel", text: video.channel }),
          ]),
          createElement("span", {
            className: "pt-video-duration",
            text: formatDuration(video.durationSeconds),
          }),
        ],
      ),
    ]);
    const searchText = `${video.title} ${video.channel}`.toLocaleLowerCase();
    return { video, element, checkbox, searchText };
  }

  #createThumbnail(video: ListedVideo): HTMLElement {
    const thumbnail = createElement("span", { className: "pt-thumbnail" });
    const url = video.available ? this.#options.thumbnailUrl(video) : null;
    if (url === null) {
      const hash = Array.from(video.id).reduce(
        (sum, char) => (sum * 31 + char.charCodeAt(0)) % 360,
        7,
      );
      thumbnail.style.setProperty("--hue", String((hash * 137) % 360));
    } else {
      thumbnail.append(
        createElement("img", { attributes: { src: url, alt: "", loading: "lazy" } }),
      );
    }
    return thumbnail;
  }

  /** The rows "select all" acts on: with a filter, only those it shows. */
  get #selectable(): Row[] {
    return this.#rows.filter((row) => row.video.available && !row.element.hidden);
  }

  #toggleVisible(checked: boolean): void {
    for (const row of this.#selectable) row.checkbox.checked = checked;
    this.#changed();
  }

  #filter(value: string): void {
    this.#query = value.trim().toLocaleLowerCase();
    this.#applyVisibility();
  }

  #applyVisibility(): void {
    for (const { video, element, searchText } of this.#rows) {
      element.hidden = this.#excluded.has(video.id) || !searchText.includes(this.#query);
    }
    this.element.hidden = this.#rows.length > 0 && this.size === 0;
    this.#empty.hidden = this.#rows.some((row) => !row.element.hidden);
    this.#update();
  }

  #changed(): void {
    this.#update();
    this.#options.onChange();
  }

  #update(): void {
    const selectable = this.#selectable;
    const checked = selectable.filter((row) => row.checkbox.checked).length;
    this.#selectAll.disabled = selectable.length === 0;
    this.#selectAll.checked = checked > 0 && checked === selectable.length;
    this.#selectAll.indeterminate = checked > 0 && checked < selectable.length;
    this.#count.textContent = `${this.selected.length} of ${this.size} selected`;
  }
}
