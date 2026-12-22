import type { PlaylistDraft } from "../core/playlist.ts";
import type { Importer, ImportState } from "../core/ports.ts";
import type { ImportStore } from "./ImportStore.ts";
import { KEEP_ALIVE_PORT, type StartImport } from "./messages.ts";

/** The popup's side: hands the import to the background and follows it through the store. */
export class BackgroundImporter implements Importer {
  readonly #store: ImportStore;
  readonly #findTabId: () => Promise<number | undefined>;

  constructor(store: ImportStore, findTabId: () => Promise<number | undefined>) {
    this.#store = store;
    this.#findTabId = findTabId;
  }

  async start(draft: PlaylistDraft, fileName: string): Promise<void> {
    const tabId = await this.#findTabId();
    if (tabId === undefined) throw new Error("The YouTube tab was closed. Open YouTube again.");
    chrome.runtime.connect({ name: KEEP_ALIVE_PORT });
    const message: StartImport = { type: "start-import", tabId, draft, fileName };
    const problem = await chrome.runtime.sendMessage<StartImport, string | null>(message);
    if (problem) throw new Error(problem);
  }

  current(): Promise<ImportState | null> {
    return this.#store.read();
  }

  onChange(listener: (state: ImportState) => void): void {
    this.#store.onChange(listener);
  }

  dismiss(): Promise<void> {
    return this.#store.clear();
  }
}
