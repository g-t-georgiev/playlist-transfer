import type { ListedVideo, Video } from "../../core/playlist.ts";
import {
  countVideos,
  createButton,
  createElement,
  createIcon,
  formatDuration,
  type Component,
} from "./dom.ts";

interface Row {
  video: ListedVideo;
  element: HTMLElement;
  /** Null for a deleted or private video, which can't be selected. */
  checkbox: HTMLInputElement | null;
  searchText: string;
}

export interface VideoListOptions {
  thumbnailUrl: (video: Video) => string | null;
  openUrl: (url: string) => void;
  onChange: () => void;
}

/** Sites that may still know a deleted or private video by its ID, when YouTube no longer says what it was. */
export const lookupLinks = (id: string): { name: string; url: string }[] => [
  {
    name: "Wayback Machine",
    url: `https://web.archive.org/web/*/https://www.youtube.com/watch?v=${encodeURIComponent(id)}`,
  },
  { name: "Google", url: `https://www.google.com/search?q=${encodeURIComponent(`"${id}"`)}` },
];

const COPY_LABEL = "Copy ID";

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
  #onlyUnavailable = false;
  readonly #selectAll: HTMLInputElement;
  readonly #count = createElement("span");
  readonly #empty = createElement("p", { className: "pt-videos-empty", text: "No video matches" });

  constructor(videos: ListedVideo[], options: VideoListOptions) {
    this.#options = options;
    this.#rows = videos.map((video) =>
      video.available ? this.#createRow(video) : this.#createUnavailableRow(video),
    );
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
      ...this.#createUnavailableBar(),
      list,
      this.#empty,
    );
    this.#update();
  }

  get selected(): Video[] {
    return this.#included.filter(({ checkbox }) => checkbox?.checked).map(({ video }) => video);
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
    checkbox.checked = true;

    const element = createElement("li", {}, [
      createElement("label", { className: "pt-video", attributes: { title: video.title } }, [
        checkbox,
        this.#createThumbnail(video),
        createElement("span", { className: "pt-video-text" }, [
          createElement("span", { className: "pt-video-title", text: video.title }),
          createElement("span", { className: "pt-video-channel", text: video.channel }),
        ]),
        createElement("span", {
          className: "pt-video-duration",
          text: formatDuration(video.durationSeconds),
        }),
      ]),
    ]);
    const searchText = `${video.title} ${video.channel} ${video.id}`.toLocaleLowerCase();
    return { video, element, checkbox, searchText };
  }

  /** YouTube keeps only the ID of a deleted or private video: show it, and where to find out what it was. */
  #createUnavailableRow(video: ListedVideo): Row {
    const id = createElement("code", { className: "pt-video-id", text: video.id });
    const copy = createButton(COPY_LABEL, "link", () => void this.#copy(id, copy));
    const links = lookupLinks(video.id).map(({ name, url }) => {
      const link = createButton(name, "link", () => this.#options.openUrl(url));
      link.setAttribute("aria-label", `Look up ${video.id} on ${name}`);
      return link;
    });

    const element = createElement("li", {}, [
      createElement("div", { className: "pt-video is-unavailable" }, [
        createElement("span", { className: "pt-checkbox-space" }),
        this.#createThumbnail(video),
        createElement("span", { className: "pt-video-text" }, [
          createElement("span", { className: "pt-video-title", text: video.title }),
          createElement("span", { className: "pt-video-channel" }, ["Unavailable · ID ", id]),
          createElement("span", { className: "pt-video-lookup" }, [copy, ...links]),
        ]),
      ]),
    ]);
    const searchText = `${video.title} ${video.id}`.toLocaleLowerCase();
    return { video, element, checkbox: null, searchText };
  }

  /** Some browsers refuse the clipboard to a popup: then the ID is left selected, ready to copy with the keyboard. */
  async #copy(id: HTMLElement, button: HTMLButtonElement): Promise<void> {
    let copied = false;
    try {
      await navigator.clipboard.writeText(id.textContent);
      copied = true;
    } catch {
      getSelection()?.selectAllChildren(id);
      copied = document.execCommand("copy");
    }
    button.textContent = copied ? "Copied" : "ID selected";
    setTimeout(() => {
      button.textContent = COPY_LABEL;
    }, 2000);
  }

  /** Says how many videos are gone, and lets the list show only those. */
  #createUnavailableBar(): HTMLElement[] {
    const count = this.#rows.filter(({ checkbox }) => checkbox === null).length;
    if (count === 0) return [];
    const toggle = createButton("Show only these", "link", () => {
      this.#onlyUnavailable = !this.#onlyUnavailable;
      toggle.textContent = this.#onlyUnavailable ? "Show all" : "Show only these";
      this.#applyVisibility();
    });
    return [
      createElement("div", { className: "pt-videos-unavailable" }, [
        createIcon("warning"),
        createElement("span", { text: `${countVideos(count)} deleted or private` }),
        toggle,
      ]),
    ];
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
  get #selectable(): (Row & { checkbox: HTMLInputElement })[] {
    return this.#rows.filter(
      (row): row is Row & { checkbox: HTMLInputElement } =>
        row.checkbox !== null && !row.element.hidden,
    );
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
    for (const { video, element, checkbox, searchText } of this.#rows) {
      element.hidden =
        this.#excluded.has(video.id) ||
        (this.#onlyUnavailable && checkbox !== null) ||
        !searchText.includes(this.#query);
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
