import type { Video } from "../src/core/playlist.ts";
import type { VideoSearch } from "../src/core/ports.ts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Made-up results for any search: other uploads of the same song, as YouTube tends to have. */
export class DemoSearch implements VideoSearch {
  async search(query: string): Promise<Video[]> {
    await wait(500);
    const title = query.split(/\s+/).slice(0, 2).join(" ") || "Untitled";
    const variants: [string, string, number][] = [
      [`${title} (Official Audio)`, "Topic", 241],
      [`${title} (Remastered)`, "Archive Uploads", 238],
      [`${title} – Live Session`, "Basement Tapes", 297],
      [`${title} (Lyrics)`, "Lyric Corner", 240],
    ];
    return variants.map(([name, channel, durationSeconds], index) => ({
      id: `demoSrch${String(index).padStart(3, "0")}`,
      title: name,
      channel,
      durationSeconds,
    }));
  }
}
