import type { PopupPorts } from "../core/ports.ts";
import {
  createButton,
  createElement,
  createMessage,
  errorText,
  type Component,
} from "./components/dom.ts";
import { Tabs, type TabName } from "./components/Tabs.ts";
import { ExportView } from "./views/ExportView.ts";
import { ImportView } from "./views/ImportView.ts";

export interface PopupOptions {
  initialTab?: TabName;
  /**
   * What the Import tab does without a file: show a start screen with a "Choose file"
   * button (default), or open the file picker and switch only once a file is chosen.
   */
  importEntry?: "start-screen" | "picker";
  /** Replaces the file picker where the popup can't survive it (Firefox). */
  openImportTab?: () => void;
  /** The ID of a playlist to open on the Export tab once playlists are in. */
  initialPlaylist?: string;
  /** Replaces the file picker for recovering titles where the popup can't survive it (Firefox). */
  openRecoverTab?: (playlistId: string) => void;
}

/** The whole popup. Knows nothing about browsers or YouTube: those come in as ports. */
export class PopupApp implements Component {
  readonly element = createElement("main", { className: "pt-popup" });
  readonly #ports: PopupPorts;
  readonly #options: PopupOptions;
  readonly #content = createElement("div", { className: "pt-content" });
  readonly #fileInput = createElement("input", {
    attributes: { type: "file", accept: ".json,application/json", "aria-label": "Playlist file" },
  });
  readonly #exportView: ExportView;
  readonly #importView: ImportView;
  readonly #tabs: Tabs;

  constructor(ports: PopupPorts, options: PopupOptions = {}) {
    this.#ports = ports;
    this.#options = options;
    this.#exportView = new ExportView(ports, {
      initialPlaylist: options.initialPlaylist,
      openRecoverTab: options.openRecoverTab,
    });
    this.#importView = new ImportView(ports, {
      chooseFile: options.openImportTab ?? (() => this.#fileInput.click()),
      opensTab: options.openImportTab !== undefined,
      onImported: () => void this.#exportView.refresh(),
    });
    this.#tabs = new Tabs(
      { export: this.#exportView.element, import: this.#importView.element },
      (name) => this.#requestTab(name),
    );
    this.#tabs.select(options.initialTab ?? "export");

    this.#fileInput.hidden = true;
    this.#fileInput.addEventListener("change", () => {
      const file = this.#fileInput.files?.[0];
      // Otherwise choosing the same file again wouldn't fire "change".
      this.#fileInput.value = "";
      if (file) void this.openFile(file);
    });

    this.element.append(
      createElement("h1", { className: "pt-title", text: "Playlist Transfer" }),
      this.#content,
      this.#fileInput,
    );
  }

  async start(): Promise<void> {
    this.#content.replaceChildren();
    try {
      switch (await this.#ports.session.getState()) {
        case "signed-in":
          this.#content.replaceChildren(this.#tabs.element);
          if (await this.#importView.resume()) this.#tabs.select("import");
          await this.#exportView.refresh();
          return;
        case "signed-out":
          this.#content.replaceChildren(
            createMessage(
              "account",
              "Sign in to YouTube",
              "You'll sign in on Google's own page and come straight back here. This extension never sees your password.",
              [createButton("Continue to sign in", "primary", () => this.#ports.openSignIn())],
            ),
          );
          return;
        case "elsewhere":
          this.#content.replaceChildren(
            createMessage(
              "list",
              "Open YouTube first",
              "Playlist Transfer works in YouTube tabs. Open one, then click the extension icon.",
            ),
          );
      }
    } catch (error) {
      this.#content.replaceChildren(
        createMessage("warning", "Can't read this tab", errorText(error), [
          createButton("Try again", "secondary", () => void this.start()),
        ]),
      );
    }
  }

  /** Shows `file` for review on the Import tab. */
  async openFile(file: File): Promise<void> {
    await this.#importView.openFile(file);
    this.#tabs.select("import");
  }

  /** Recovers what the open playlist's deleted and private videos were, from an earlier export. */
  async recoverFrom(file: File): Promise<void> {
    this.#tabs.select("export");
    await this.#exportView.recoverFrom(file);
  }

  #requestTab(name: TabName): void {
    const pickFirst = name === "import" && this.#options.importEntry === "picker";
    if (pickFirst && !this.#importView.isBusy) this.#fileInput.click();
    else this.#tabs.select(name);
  }
}
