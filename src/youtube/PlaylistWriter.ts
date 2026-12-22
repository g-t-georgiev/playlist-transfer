import type { PlaylistDraft, Privacy, Video } from "../core/playlist.ts";
import type { ImportRequest, ImportResult } from "../core/ports.ts";
import { asText, at, findAll } from "./json.ts";
import { YOUTUBE_ORIGIN } from "./urls.ts";
import { YouTubeError, type YouTubeClient } from "./YouTubeClient.ts";

const BATCH_SIZE = 50;
/** Adds videos at an unhurried pace, to stay clear of YouTube's abuse limits. */
const PAUSE_MS = 1000;
const RETRY_DELAYS_MS = [2000, 5000, 10_000];

const PRIVACY_STATUS: Record<Privacy, string> = {
  private: "PRIVATE",
  unlisted: "UNLISTED",
  public: "PUBLIC",
};

export interface WriteProgress {
  url: string;
  done: number;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Creates a playlist, or takes an existing one, and adds the videos in batches. */
export class PlaylistWriter {
  readonly #client: YouTubeClient;
  readonly #wait: (ms: number) => Promise<void>;

  constructor(client: YouTubeClient, waitFor = wait) {
    this.#client = client;
    this.#wait = waitFor;
  }

  /**
   * Rejects only while nothing is saved. After that, trouble ends up in the result, so
   * the user learns what is already on YouTube.
   */
  async write(
    { draft, addTo }: ImportRequest,
    onProgress: (progress: WriteProgress) => Promise<void>,
  ): Promise<ImportResult> {
    const id = addTo ?? (await this.#create(draft));
    const url = `${YOUTUBE_ORIGIN}/playlist?list=${encodeURIComponent(id)}`;
    const skipped: Video[] = [];
    let done = 0;
    await onProgress({ url, done });

    try {
      while (done < draft.videos.length) {
        const batch = draft.videos.slice(done, done + BATCH_SIZE);
        skipped.push(...(await this.#add(id, batch)));
        done += batch.length;
        await onProgress({ url, done });
        if (done < draft.videos.length) await this.#wait(PAUSE_MS);
      }
    } catch (error) {
      if (addTo !== null && done === 0) throw error;
      const reason = error instanceof YouTubeError ? error.message : "Something went wrong.";
      const missing = draft.videos.length - done;
      return { url, added: done - skipped.length, skipped, stopped: { reason, missing } };
    }
    return { url, added: done - skipped.length, skipped };
  }

  async #create(draft: PlaylistDraft): Promise<string> {
    const created = await this.#client.request("playlist/create", {
      title: draft.title,
      description: draft.description,
      privacyStatus: PRIVACY_STATUS[draft.privacy],
      videoIds: [],
    });
    const id = asText(at(created, "playlistId"));
    if (!id) throw new YouTubeError("YouTube didn't create the playlist. Nothing was saved.");
    return id;
  }

  /** Adds `videos` and returns those YouTube left out, e.g. because they were deleted. */
  async #add(playlistId: string, videos: Video[]): Promise<Video[]> {
    const response = await this.#requestWithRetries("browse/edit_playlist", {
      playlistId,
      actions: videos.map(({ id }) => ({ action: "ACTION_ADD_VIDEO", addedVideoId: id })),
    });
    if (at(response, "status") !== "STATUS_SUCCEEDED") {
      throw new YouTubeError("YouTube refused to add more videos.");
    }

    // A playlist can hold the same video twice, so each confirmation counts once.
    const added = findAll(at(response, "playlistEditResults"), "videoId");
    return videos.filter(({ id }) => {
      const index = added.indexOf(id);
      if (index === -1) return true;
      added.splice(index, 1);
      return false;
    });
  }

  async #requestWithRetries(endpoint: string, body: object): Promise<unknown> {
    for (const delay of RETRY_DELAYS_MS) {
      try {
        return await this.#client.request(endpoint, body);
      } catch (error) {
        if (!(error instanceof YouTubeError && error.temporary)) throw error;
        await this.#wait(delay);
      }
    }
    return this.#client.request(endpoint, body);
  }
}
