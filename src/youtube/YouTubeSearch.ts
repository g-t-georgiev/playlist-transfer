import type { Video } from "../core/playlist.ts";
import type { VideoSearch } from "../core/ports.ts";
import { parseSearch } from "./parse.ts";
import type { YouTubeClient } from "./YouTubeClient.ts";

/** YouTube's own search, as the signed-in tab sees it. */
export class YouTubeSearch implements VideoSearch {
  readonly #client: YouTubeClient;

  constructor(client: YouTubeClient) {
    this.#client = client;
  }

  async search(query: string): Promise<Video[]> {
    return parseSearch(await this.#client.request("search", { query }));
  }
}
