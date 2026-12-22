import type { ImportStore } from "../import/ImportStore.ts";
import type { StartImport } from "../import/messages.ts";
import { PlaylistCreator } from "../youtube/PlaylistCreator.ts";
import { TabClient } from "../youtube/YouTubeClient.ts";

/** Runs imports for the popup, and keeps going when it closes. */
export class ImportController {
  readonly #store: ImportStore;
  readonly #createPlaylistCreator: (tabId: number) => PlaylistCreator;

  constructor(
    store: ImportStore,
    createPlaylistCreator = (tabId: number) =>
      new PlaylistCreator(new TabClient(() => Promise.resolve(tabId))),
  ) {
    this.#store = store;
    this.#createPlaylistCreator = createPlaylistCreator;
  }

  start(): void {
    // Listening is what lets the popup's keep-alive port connect.
    chrome.runtime.onConnect.addListener(() => {});
    chrome.runtime.onMessage.addListener((message: StartImport, _sender, respond) => {
      if (message.type !== "start-import") return;
      void this.#begin(message).then(respond);
      // Keeps the channel open for the answer.
      return true;
    });
  }

  /** Answers once the import is under way: with a problem for the user, or null. */
  async #begin(message: StartImport): Promise<string | null> {
    if ((await this.#store.read())?.status === "running") {
      return "Another import is still running. Wait for it to finish.";
    }
    await this.#save(message, null, 0);
    void this.#run(message);
    return null;
  }

  async #run(message: StartImport): Promise<void> {
    const { draft, fileName, tabId } = message;
    try {
      const result = await this.#createPlaylistCreator(tabId).create(draft, ({ url, done }) =>
        this.#save(message, url, done),
      );
      const { title, privacy } = draft;
      await this.#store.write({ status: "done", title, privacy, result });
    } catch (error) {
      await this.#store.write({
        status: "failed",
        draft,
        fileName,
        error: error instanceof Error ? error.message : "Something went wrong. Try again.",
      });
    }
  }

  #save({ draft }: StartImport, url: string | null, done: number): Promise<void> {
    const { title, privacy, videos } = draft;
    return this.#store.write({
      status: "running",
      title,
      privacy,
      total: videos.length,
      done,
      url,
      updatedAt: Date.now(),
    });
  }
}
