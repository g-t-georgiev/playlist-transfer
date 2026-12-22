import { VIDEOS_MAX, type Playlist, type PlaylistSummary } from "../core/playlist.ts";
import type { PlaylistLibrary } from "../core/ports.ts";
import { parseDetails, parsePlaylists, parseVideos, type Page } from "./parse.ts";
import type { YouTubeClient } from "./YouTubeClient.ts";

/** YouTube's encoded "show unavailable videos" filter. */
const WITH_UNAVAILABLE = "wgYCCAA=";

/** Reads the playlists of the account a YouTube tab is signed in to. */
export class YouTubeLibrary implements PlaylistLibrary {
  readonly #client: YouTubeClient;

  constructor(client: YouTubeClient) {
    this.#client = client;
  }

  async list(): Promise<PlaylistSummary[]> {
    const first = await this.#client.request("browse", { browseId: "FEplaylist_aggregation" });
    return this.#collect(parsePlaylists, first);
  }

  async get(id: string, onProgress?: (loaded: number) => void): Promise<Playlist> {
    const first = await this.#client.request("browse", {
      browseId: `VL${id}`,
      params: WITH_UNAVAILABLE,
    });
    return { ...parseDetails(first), videos: await this.#collect(parseVideos, first, onProgress) };
  }

  async #collect<T>(
    parse: (response: unknown) => Page<T>,
    first: unknown,
    onProgress?: (loaded: number) => void,
  ): Promise<T[]> {
    const items: T[] = [];
    let page = parse(first);
    for (;;) {
      items.push(...page.items);
      onProgress?.(items.length);
      // An empty page would otherwise ask for itself forever.
      if (page.next === null || page.items.length === 0 || items.length >= VIDEOS_MAX) {
        return items.slice(0, VIDEOS_MAX);
      }
      page = parse(await this.#client.request("browse", { continuation: page.next }));
    }
  }
}
