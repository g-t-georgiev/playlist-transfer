import type { PlaylistSummary } from "../../core/playlist.ts";
import { countVideos, createElement, createIcon, uniqueId, type Component } from "./dom.ts";

/** A searchable drop-down of the account's playlists (an ARIA combobox). */
export class PlaylistPicker implements Component {
  readonly element = createElement("div", { className: "pt-picker" });
  readonly #input: HTMLInputElement;
  readonly #listBox: HTMLElement;
  readonly #onSelect: (playlist: PlaylistSummary) => void;
  #playlists: PlaylistSummary[] = [];
  #selected: PlaylistSummary | null = null;
  #options: { playlist: PlaylistSummary; element: HTMLElement }[] = [];
  #activeIndex = -1;

  constructor(onSelect: (playlist: PlaylistSummary) => void) {
    this.#onSelect = onSelect;
    const listId = uniqueId("playlists");
    this.#input = createElement("input", {
      className: "pt-input",
      attributes: {
        type: "text",
        role: "combobox",
        placeholder: "Select playlist to export…",
        autocomplete: "off",
        spellcheck: "false",
        "aria-label": "Playlist to export",
        "aria-autocomplete": "list",
        "aria-controls": listId,
        "aria-expanded": "false",
      },
    });
    this.#listBox = createElement("div", {
      className: "pt-picker-list",
      attributes: { id: listId, role: "listbox", "aria-label": "Playlists" },
    });
    this.#listBox.hidden = true;

    this.#input.addEventListener("click", () => this.#open());
    this.#input.addEventListener("input", () => this.#open(this.#input.value));
    this.#input.addEventListener("blur", () => this.#close());
    this.#input.addEventListener("keydown", (event) => this.#onKeyDown(event));
    // Keeps focus in the field, whose blur would close the list before the click lands.
    this.#listBox.addEventListener("pointerdown", (event) => event.preventDefault());
    this.#listBox.addEventListener("mousedown", (event) => event.preventDefault());

    this.element.append(this.#input, createIcon("chevron"), this.#listBox);
  }

  set disabled(disabled: boolean) {
    this.#input.disabled = disabled;
  }

  setPlaylists(playlists: PlaylistSummary[]): void {
    this.#playlists = playlists;
  }

  /** Selects the playlist with this ID, as if the user had picked it. Returns whether there is one. */
  selectById(id: string): boolean {
    const playlist = this.#playlists.find((candidate) => candidate.id === id);
    if (playlist) this.#select(playlist);
    return playlist !== undefined;
  }

  #open(query = ""): void {
    this.#render(query.trim().toLocaleLowerCase());
    this.#listBox.hidden = false;
    this.#input.setAttribute("aria-expanded", "true");
    if (query === "") this.#input.select();
  }

  #close(): void {
    this.#listBox.hidden = true;
    this.#input.setAttribute("aria-expanded", "false");
    this.#input.removeAttribute("aria-activedescendant");
    this.#input.value = this.#selected?.title ?? "";
  }

  #select(playlist: PlaylistSummary): void {
    this.#selected = playlist;
    this.#close();
    this.#onSelect(playlist);
  }

  #render(query: string): void {
    const matches = this.#playlists.filter(({ title, savedFrom }) =>
      `${title} ${savedFrom ?? ""}`.toLocaleLowerCase().includes(query),
    );
    this.#options = [];
    this.#listBox.replaceChildren();

    this.#renderGroup(
      "Your playlists",
      matches.filter((playlist) => playlist.savedFrom === null),
    );
    this.#renderGroup(
      "Saved from others",
      matches.filter((playlist) => playlist.savedFrom !== null),
    );
    if (matches.length === 0) {
      const text = this.#playlists.length === 0 ? "No playlists yet" : "No playlist matches";
      this.#listBox.append(createElement("p", { className: "pt-picker-empty", text }));
    }

    const current = this.#options.findIndex((option) => option.playlist === this.#selected);
    this.#activate(current === -1 && query !== "" ? 0 : current);
  }

  #renderGroup(label: string, playlists: PlaylistSummary[]): void {
    if (playlists.length === 0) return;
    const heading = createElement("div", {
      className: "pt-picker-heading",
      text: label,
      attributes: { id: uniqueId("group") },
    });
    const group = createElement(
      "div",
      { attributes: { role: "group", "aria-labelledby": heading.id } },
      [heading],
    );

    for (const playlist of playlists) {
      const details = [playlist.savedFrom, countVideos(playlist.videoCount)].filter(Boolean);
      const element = createElement(
        "div",
        {
          className: "pt-option",
          attributes: {
            role: "option",
            id: uniqueId("option"),
            "aria-selected": String(playlist === this.#selected),
          },
        },
        [
          createElement("span", { className: "pt-option-title", text: playlist.title }),
          createElement("span", { className: "pt-option-details", text: details.join(" · ") }),
        ],
      );
      element.addEventListener("click", () => this.#select(playlist));
      this.#options.push({ playlist, element });
      group.append(element);
    }
    this.#listBox.append(group);
  }

  #activate(index: number): void {
    this.#options[this.#activeIndex]?.element.classList.remove("is-active");
    this.#activeIndex = this.#options[index] ? index : -1;
    const active = this.#options[this.#activeIndex]?.element;
    if (!active) {
      this.#input.removeAttribute("aria-activedescendant");
      return;
    }
    active.classList.add("is-active");
    active.scrollIntoView({ block: "nearest" });
    this.#input.setAttribute("aria-activedescendant", active.id);
  }

  #onKeyDown(event: KeyboardEvent): void {
    const isOpen = !this.#listBox.hidden;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        if (!isOpen) {
          this.#open();
          return;
        }
        const count = this.#options.length;
        const step = event.key === "ArrowDown" ? 1 : -1;
        const from = this.#activeIndex === -1 && step === -1 ? 0 : this.#activeIndex;
        if (count > 0) this.#activate((from + step + count) % count);
        return;
      }
      case "Enter": {
        const active = this.#options[this.#activeIndex];
        if (!isOpen) this.#open();
        else if (active) this.#select(active.playlist);
        return;
      }
      case "Escape":
        if (!isOpen) return;
        // Escape would also close the whole popup.
        event.preventDefault();
        this.#close();
    }
  }
}
