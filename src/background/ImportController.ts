import { subjectOf, type ImportRequest } from "../core/ports.ts";
import type { ImportStore } from "../import/ImportStore.ts";
import type { StartImport } from "../import/messages.ts";
import { PlaylistWriter } from "../youtube/PlaylistWriter.ts";
import { TabClient } from "../youtube/YouTubeClient.ts";

/** Runs imports for the popup, and keeps going when it closes. */
export class ImportController {
  readonly #store: ImportStore;
  readonly #createWriter: (tabId: number) => PlaylistWriter;

  constructor(
    store: ImportStore,
    createWriter = (tabId: number) =>
      new PlaylistWriter(new TabClient(() => Promise.resolve(tabId))),
  ) {
    this.#store = store;
    this.#createWriter = createWriter;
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
    await this.#save(message.request, null, 0);
    void this.#run(message);
    return null;
  }

  async #run({ request, tabId }: StartImport): Promise<void> {
    try {
      const result = await this.#createWriter(tabId).write(request, ({ url, done }) =>
        this.#save(request, url, done),
      );
      await this.#store.write({ ...subjectOf(request), status: "done", result });
    } catch (error) {
      await this.#store.write({
        status: "failed",
        request,
        error: error instanceof Error ? error.message : "Something went wrong. Try again.",
      });
    }
  }

  #save(request: ImportRequest, url: string | null, done: number): Promise<void> {
    return this.#store.write({
      ...subjectOf(request),
      status: "running",
      total: request.draft.videos.length,
      done,
      url,
      updatedAt: Date.now(),
    });
  }
}
