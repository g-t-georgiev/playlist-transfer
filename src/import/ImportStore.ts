import type { ImportState } from "../core/ports.ts";

/** An import under way, with what's needed to explain it if the browser stops it. */
type Running = ImportState & { status: "running"; url: string | null; updatedAt: number };
export type StoredImport = Running | Exclude<ImportState, { status: "running" }>;

const KEY = "import";
/** Longer than any pause between two updates, retries included. */
const STALE_AFTER_MS = 90_000;

/** The current import, shared by the background and the popup. Cleared when the browser closes. */
export class ImportStore {
  async read(): Promise<ImportState | null> {
    const stored = (await chrome.storage.session.get(KEY))[KEY] as StoredImport | undefined;
    if (!stored) return null;
    if (stored.status !== "running" || Date.now() - stored.updatedAt < STALE_AFTER_MS) {
      return stored;
    }
    // The browser shut the background down halfway.
    if (stored.url === null) return null;
    const { title, privacy, isExisting, url, done, total } = stored;
    const stopped = { reason: "The browser interrupted the import.", missing: total - done };
    return {
      status: "done",
      title,
      privacy,
      isExisting,
      result: { url, added: done, skipped: [], stopped },
    };
  }

  write(state: StoredImport): Promise<void> {
    return chrome.storage.session.set({ [KEY]: state });
  }

  clear(): Promise<void> {
    return chrome.storage.session.remove(KEY);
  }

  onChange(listener: (state: ImportState) => void): void {
    chrome.storage.session.onChanged.addListener((changes) => {
      const state = changes[KEY]?.newValue as StoredImport | undefined;
      if (state) listener(state);
    });
  }
}
