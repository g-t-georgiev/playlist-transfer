import type { ImportResult, PlaylistLibrary } from "../src/core/ports.ts";
import type {
  ListedVideo,
  Playlist,
  PlaylistDraft,
  PlaylistSummary,
} from "../src/core/playlist.ts";

export type ImportOutcome = "success" | "skips" | "fails";

type Entry = Playlist & { id: string; savedFrom: string | null };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Made-up videos: `[title, channel, seconds]`, or a title alone for one that is gone. */
type Seed = [string, string, number] | string;

let lastVideo = 0;
const toVideos = (seeds: Seed[]): ListedVideo[] =>
  seeds.map((seed) => {
    const id = `demo${String(++lastVideo).padStart(7, "0")}`;
    if (typeof seed === "string") {
      return { id, title: seed, channel: "", durationSeconds: null, available: false };
    }
    const [title, channel, durationSeconds] = seed;
    return { id, title, channel, durationSeconds, available: true };
  });

const LECTURES: Seed[] = Array.from({ length: 240 }, (_, index) => [
  `Lecture ${index + 1}: ${["Vectors", "Eigenvalues", "Projections", "Least squares"][index % 4]}`,
  "Open Lecture Hall",
  2400 + ((index * 137) % 1500),
]);

const createEntries = (): Entry[] => [
  {
    id: "road-trip",
    title: "Road trip 2026",
    description: "Sofia to the coast, windows down.",
    privacy: "unlisted",
    savedFrom: null,
    videos: toVideos([
      ["Harbour Lights", "Mira Vale", 224],
      ["Six Lanes to the Sea", "The Late Ferries", 251],
      ["Paper Suns", "Kestrel Avenue", 198],
      "Private video",
      ["Gravel and Honey", "Tomas Orr", 305],
      ["Second Sunrise (Live at the Quarry)", "Mira Vale", 412],
      ["Motel Pool", "Low Tide Radio", 187],
      ["Black Sea Drive", "Ana Petrova Trio", 276],
      "Deleted video",
      ["Turn Left at the Lighthouse", "The Late Ferries", 233],
      ["Everything We Packed", "Kestrel Avenue", 261],
      ["Last Petrol for 90 km", "Tomas Orr", 219],
    ]),
  },
  {
    id: "focus",
    title: "Deep focus",
    description: "",
    privacy: "private",
    savedFrom: null,
    videos: toVideos([
      ["Rain on a Tin Roof, 3 Hours", "Quiet Rooms", 10_800],
      ["Slow Piano for Long Evenings", "Hollis Grey", 5423],
      ["Night Train Ambience", "Quiet Rooms", 7204],
      ["Drift, Pt. 1", "Low Tide Radio", 1893],
    ]),
  },
  {
    id: "empty",
    title: "Watch with Dad",
    description: "",
    privacy: "private",
    savedFrom: null,
    videos: [],
  },
  {
    id: "lectures",
    title: "Linear algebra, full course",
    description: "All 240 lectures in order.",
    privacy: "public",
    savedFrom: "Open Lecture Hall",
    videos: toVideos(LECTURES),
  },
  {
    id: "bread",
    title: "Sourdough from scratch",
    description: "Starter to loaf in five short videos.",
    privacy: "public",
    savedFrom: "Crumb & Crust",
    videos: toVideos([
      ["Making a starter", "Crumb & Crust", 612],
      ["Mixing and autolyse", "Crumb & Crust", 498],
      ["Stretch and fold", "Crumb & Crust", 345],
      ["Shaping", "Crumb & Crust", 420],
      ["Baking without a Dutch oven", "Crumb & Crust", 733],
    ]),
  },
];

/** An account in memory. Imports really add playlists to it, so they show up on the Export tab. */
export class DemoLibrary implements PlaylistLibrary {
  outcome: ImportOutcome = "success";
  readonly #entries = createEntries();

  async list(): Promise<PlaylistSummary[]> {
    await wait(150);
    return this.#entries.map(({ id, title, videos, savedFrom }) => ({
      id,
      title,
      videoCount: videos.length,
      savedFrom,
    }));
  }

  async get(id: string): Promise<Playlist> {
    await wait(450);
    const entry = this.#entries.find((candidate) => candidate.id === id);
    if (!entry) throw new Error("This playlist no longer exists.");
    return entry;
  }

  async create(draft: PlaylistDraft, onProgress: (done: number) => void): Promise<ImportResult> {
    const total = draft.videos.length;
    const step = Math.max(1, Math.ceil(total / 20));
    for (let done = 0; done < total; done += step) {
      await wait(110);
      if (this.outcome === "fails" && done >= total / 2) {
        throw new Error("YouTube stopped responding, so nothing was saved. Try again.");
      }
      onProgress(Math.min(done + step, total));
    }

    const skipped = this.outcome === "skips" ? draft.videos.slice(0, 2) : [];
    const videos = draft.videos.slice(skipped.length);
    const id = `imported-${this.#entries.length}`;
    this.#entries.unshift({
      ...draft,
      id,
      savedFrom: null,
      videos: videos.map((video) => ({ ...video, available: true })),
    });
    return {
      url: `https://www.youtube.com/playlist?list=${id}`,
      added: videos.length,
      skipped,
    };
  }
}
