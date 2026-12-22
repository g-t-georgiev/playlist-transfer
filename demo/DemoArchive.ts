import type { KnownVideo } from "../src/core/playlist.ts";
import type { VideoArchive } from "../src/core/ports.ts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A Wayback Machine that saved only some pages, as the real one does: here, every other lost video. */
export class DemoArchive implements VideoArchive {
  readonly allowed = true;
  #asked = 0;

  allow(): Promise<boolean> {
    return Promise.resolve(true);
  }

  async find(): Promise<KnownVideo | null> {
    await wait(900);
    if (this.#asked++ % 2 === 1) return null;
    return {
      title: "Night Drive",
      channel: "The Late Ferries",
      durationSeconds: 242,
      seenAt: "2025-11-14T09:30:00.000Z",
    };
  }
}
