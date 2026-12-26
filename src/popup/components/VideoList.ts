import type { KnownVideo, ListedVideo, Video } from "../../core/playlist.ts";
import {
  countVideos,
  createButton,
  createElement,
  createIcon,
  errorText,
  formatDuration,
  type Component,
} from "./dom.ts";

interface Row {
  video: ListedVideo;
  element: HTMLElement;
  /** Null for a deleted or private video, which can't be selected. */
  checkbox: HTMLInputElement | null;
  searchText: string;
  /** The deleted or private video this one stands in for. */
  replaces?: ListedVideo;
}

type SelectableRow = Row & { checkbox: HTMLInputElement };

export interface VideoListOptions {
  thumbnailUrl: (video: Video) => string | null;
  openUrl: (url: string) => void;
  onChange: () => void;
  /** Offers to recover what deleted and private videos were, from an earlier export. */
  onRecover?: () => void;
  /** Looks deleted and private videos up online. The button waits for it to finish. */
  onLookUp?: () => Promise<void>;
  /** Lets the user swap a deleted or private video the list knows the title of for another upload. */
  searchVideos?: (query: string) => Promise<Video[]>;
}

/** How many search results to offer as replacements. */
const REPLACEMENTS_SHOWN = 5;

/** Sites that may still know a deleted or private video by its ID, when YouTube no longer says what it was. */
export const lookupLinks = (id: string): { name: string; url: string }[] => [
  {
    name: "Wayback Machine",
    url: `https://web.archive.org/web/*/https://www.youtube.com/watch?v=${encodeURIComponent(id)}`,
  },
  { name: "Google", url: `https://www.google.com/search?q=${encodeURIComponent(`"${id}"`)}` },
];

/** YouTube's search for another upload of a lost video. */
export const searchUrl = ({ title, channel }: KnownVideo): string =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} ${channel}`.trim())}`;

const COPY_LABEL = "Copy ID";

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });

/** Whether `next` says more, or more recently, than `current`. */
const isNewer = (next: KnownVideo, current: KnownVideo | undefined): boolean =>
  current === undefined || (next.seenAt ?? "") > (current.seenAt ?? "");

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
  readonly #recoverButton: HTMLButtonElement | null;
  readonly #lookUpButton: HTMLButtonElement | null = null;
  readonly #unavailableBar: HTMLElement | null = null;
  readonly #unavailableCount = createElement("span");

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

    const { onRecover } = options;
    this.#recoverButton = onRecover ? createButton("Recover titles", "link", onRecover) : null;
    const { onLookUp } = options;
    if (onLookUp) {
      const lookUp = createButton("Look up online", "link", () => {
        lookUp.disabled = true;
        void onLookUp().finally(() => {
          lookUp.disabled = false;
        });
      });
      lookUp.title = "Search the Wayback Machine for saved copies of their pages";
      this.#lookUpButton = lookUp;
    }
    this.#unavailableBar = this.#createUnavailableBar();

    this.element.append(
      createElement("div", { className: "pt-videos-header" }, [
        createElement("label", { className: "pt-select-all" }, [this.#selectAll, this.#count]),
        search,
      ]),
      ...(this.#unavailableBar ? [this.#unavailableBar] : []),
      list,
      this.#empty,
    );
    this.#update();
  }

  /** The ticked videos. */
  get selected(): Video[] {
    return this.#included.filter(({ checkbox }) => checkbox?.checked).map(({ video }) => video);
  }

  /** The ticked videos and, in their places, the deleted and private ones: what an export keeps. */
  get kept(): ListedVideo[] {
    return this.#included
      .filter(({ checkbox }) => checkbox === null || checkbox.checked)
      .map(({ video }) => video);
  }

  /** How many videos the list has, without excluded ones. */
  get size(): number {
    return this.#included.length;
  }

  /** Deleted and private videos that no export has said anything about yet. */
  get unknownCount(): number {
    return this.unknownIds.length;
  }

  /** The IDs of deleted and private videos that no export has said anything about yet. */
  get unknownIds(): string[] {
    return this.#unavailable
      .filter(({ video }) => video.lastKnown === undefined)
      .map(({ video }) => video.id);
  }

  /** Takes the videos with these IDs out of the list. Ticks are kept for when they come back. */
  exclude(ids: ReadonlySet<string>): void {
    this.#excluded = ids;
    this.#applyVisibility();
  }

  /** Shows what deleted and private videos were. Returns how many it says something new about. */
  recover(known: ReadonlyMap<string, KnownVideo>): number {
    let recovered = 0;
    for (const row of this.#unavailable) {
      const info = known.get(row.video.id);
      if (!info || !isNewer(info, row.video.lastKnown)) continue;
      if (row.video.lastKnown === undefined) recovered++;
      row.video = { ...row.video, lastKnown: info };
      this.#fillUnavailableRow(row);
    }
    this.#applyVisibility();
    return recovered;
  }

  get #included(): Row[] {
    return this.#rows.filter(({ video }) => !this.#excluded.has(video.id));
  }

  get #unavailable(): Row[] {
    return this.#rows.filter(({ checkbox }) => checkbox === null);
  }

  #createRow(video: ListedVideo, replaces?: ListedVideo): Row {
    const checkbox = createElement("input", { attributes: { type: "checkbox" } });
    checkbox.checked = true;

    const note: HTMLElement[] = [];
    if (replaces) {
      const undo = createButton("Undo", "link", () =>
        this.#swap(row, this.#createUnavailableRow(replaces)),
      );
      undo.setAttribute("aria-label", `Undo replacing ${replaces.lastKnown?.title ?? replaces.id}`);
      note.push(
        createElement("span", { className: "pt-video-channel pt-video-replaces" }, [
          `Replaces ${replaces.lastKnown?.title ?? replaces.id} · `,
          undo,
        ]),
      );
    }
    const element = createElement("li", {}, [
      createElement(
        "label",
        {
          className: replaces ? "pt-video is-replacement" : "pt-video",
          attributes: { title: video.title },
        },
        [
          checkbox,
          this.#createThumbnail(video),
          createElement("span", { className: "pt-video-text" }, [
            createElement("span", { className: "pt-video-title", text: video.title }),
            createElement("span", { className: "pt-video-channel", text: video.channel }),
            ...note,
          ]),
          createElement("span", {
            className: "pt-video-duration",
            text: formatDuration(video.durationSeconds),
          }),
        ],
      ),
    ]);
    const searchText = `${video.title} ${video.channel} ${video.id}`.toLocaleLowerCase();
    const row: Row = { video, element, checkbox, searchText, ...(replaces && { replaces }) };
    return row;
  }

  /** Puts `next` where `row` is, in the list and on screen. */
  #swap(row: Row, next: Row): void {
    const index = this.#rows.indexOf(row);
    if (index === -1) return;
    this.#rows[index] = next;
    row.element.replaceWith(next.element);
    this.#applyVisibility();
    this.#options.onChange();
  }

  /** Searches YouTube for the title a deleted or private video had, and offers what it finds. */
  async #findReplacement(
    row: Row,
    known: KnownVideo,
    search: (query: string) => Promise<Video[]>,
  ): Promise<void> {
    const open = row.element.querySelector(".pt-replacements");
    if (open) {
      open.remove();
      return;
    }
    const panel = createElement("div", {
      className: "pt-replacements",
      attributes: {
        role: "group",
        "aria-label": `Replacements for ${known.title}`,
        "aria-live": "polite",
      },
    });
    const more = createButton("More on YouTube", "link", () =>
      this.#options.openUrl(searchUrl(known)),
    );
    panel.append(
      createElement("p", { className: "pt-replacements-status", text: "Searching YouTube…" }),
    );
    row.element.append(panel);

    let found: Video[];
    try {
      found = await search(`${known.title} ${known.channel}`.trim());
    } catch (error) {
      panel.replaceChildren(
        createElement("p", { className: "pt-replacements-status", text: errorText(error) }),
        more,
      );
      return;
    }
    const listed = new Set(this.#rows.map(({ video }) => video.id));
    const offers = found.filter(({ id }) => !listed.has(id)).slice(0, REPLACEMENTS_SHOWN);
    if (offers.length === 0) {
      panel.replaceChildren(
        createElement("p", { className: "pt-replacements-status", text: "Nothing new found." }),
        more,
      );
      return;
    }
    panel.replaceChildren(
      createElement(
        "ul",
        {},
        offers.map((video) => {
          const use = createButton("Use this", "secondary", () =>
            this.#swap(row, this.#createRow({ ...video, available: true }, row.video)),
          );
          use.setAttribute("aria-label", `Use ${video.title}`);
          return createElement(
            "li",
            { className: "pt-replacement", attributes: { title: video.title } },
            [
              this.#createThumbnail({ ...video, available: true }),
              createElement("span", { className: "pt-video-text" }, [
                createElement("span", { className: "pt-video-title", text: video.title }),
                createElement("span", {
                  className: "pt-video-channel",
                  text: [video.channel, formatDuration(video.durationSeconds)]
                    .filter(Boolean)
                    .join(" · "),
                }),
              ]),
              use,
            ],
          );
        }),
      ),
      more,
    );
  }

  #createUnavailableRow(video: ListedVideo): Row {
    const row: Row = { video, element: createElement("li"), checkbox: null, searchText: "" };
    this.#fillUnavailableRow(row);
    return row;
  }

  /**
   * YouTube keeps only the ID of a deleted or private video. Shows it, what an earlier
   * export said the video was, and where to find out more.
   */
  #fillUnavailableRow(row: Row): void {
    const { video } = row;
    const known = video.lastKnown;
    const id = createElement("code", { className: "pt-video-id", text: video.id });
    const copy = createButton(COPY_LABEL, "link", () => void this.#copy(id, copy));
    const actions = [copy];
    const { searchVideos } = this.#options;
    if (known && searchVideos) {
      actions.push(
        createButton(
          "Find replacement",
          "link",
          () => void this.#findReplacement(row, known, searchVideos),
        ),
      );
    } else if (known) {
      actions.push(
        createButton("Search YouTube", "link", () => this.#options.openUrl(searchUrl(known))),
      );
    }
    for (const { name, url } of lookupLinks(video.id)) {
      const link = createButton(name, "link", () => this.#options.openUrl(url));
      link.setAttribute("aria-label", `Look up ${video.id} on ${name}`);
      actions.push(link);
    }

    const title = known?.title ?? video.title;
    const seen = known?.seenAt ? `seen ${formatDate(known.seenAt)}` : "from an export";
    const duration = formatDuration(known?.durationSeconds ?? null);
    // The channel can be long: it comes last in its line, so only it gets cut short.
    const details = known
      ? [
          createElement("span", {
            className: "pt-video-channel",
            text: ["Unavailable", known.channel].filter(Boolean).join(" · "),
          }),
          createElement("span", { className: "pt-video-channel" }, ["ID ", id, ` · ${seen}`]),
        ]
      : [createElement("span", { className: "pt-video-channel" }, ["Unavailable · ID ", id])];
    row.element.replaceChildren(
      createElement(
        "div",
        {
          className: "pt-video is-unavailable",
          attributes: { title: [title, duration].filter(Boolean).join(" · ") },
        },
        [
          createElement("span", { className: "pt-checkbox-space" }),
          this.#createThumbnail(video),
          createElement("span", { className: "pt-video-text" }, [
            createElement("span", { className: "pt-video-title", text: title }),
            ...details,
            createElement("span", { className: "pt-video-lookup" }, actions),
          ]),
        ],
      ),
    );
    row.searchText = `${title} ${known?.channel ?? ""} ${video.id}`.toLocaleLowerCase();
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

  /** Says how many videos are gone, offers to recover what they were, and lets the list show only those. */
  #createUnavailableBar(): HTMLElement | null {
    if (this.#unavailable.length === 0) return null;
    const toggle = createButton("Show only these", "link", () => {
      this.#onlyUnavailable = !this.#onlyUnavailable;
      toggle.textContent = this.#onlyUnavailable ? "Show all" : "Show only these";
      this.#applyVisibility();
    });
    return createElement("div", { className: "pt-videos-unavailable" }, [
      createIcon("warning"),
      this.#unavailableCount,
      createElement("span", { className: "pt-videos-unavailable-actions" }, [
        ...(this.#recoverButton ? [this.#recoverButton] : []),
        ...(this.#lookUpButton ? [this.#lookUpButton] : []),
        toggle,
      ]),
    ]);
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
  get #selectable(): SelectableRow[] {
    return this.#rows.filter(
      (row): row is SelectableRow => row.checkbox !== null && !row.element.hidden,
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
    if (this.#recoverButton) this.#recoverButton.hidden = this.unknownCount === 0;
    if (this.#lookUpButton) this.#lookUpButton.hidden = this.unknownCount === 0;
    const lost = this.#unavailable.length;
    this.#unavailableCount.textContent = `${countVideos(lost)} deleted or private`;
    if (this.#unavailableBar) this.#unavailableBar.hidden = lost === 0;
  }
}
