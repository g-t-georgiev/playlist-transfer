import {
  subjectOf,
  type Importer,
  type ImportRequest,
  type ImportState,
  type PlaylistLibrary,
} from "../src/core/ports.ts";
import type { ListedVideo, Playlist, PlaylistSummary } from "../src/core/playlist.ts";

export type ImportOutcome = "success" | "skips" | "stops" | "fails";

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
  // YouTube lets playlists share a name.
  {
    id: "dad-films",
    title: "Watch with Dad",
    description: "The film nights.",
    privacy: "unlisted",
    savedFrom: null,
    videos: toVideos([
      ["The Signalman (full film)", "Archive Reels", 5160],
      ["Building a Canoe, Start to Finish", "Slow Workshop", 3310],
    ]),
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
export class DemoLibrary implements PlaylistLibrary, Importer {
  outcome: ImportOutcome = "success";
  #state: ImportState | null = null;
  #listener: (state: ImportState) => void = () => {};
  readonly #entries = createEntries();

  async list(): Promise<PlaylistSummary[]> {
    await wait(150);
    return this.#entries.map(({ id, title, videos, savedFrom }) => ({
      id,
      title,
      videoCount: videos.length,
      savedFrom,
      canAdd: savedFrom === null,
    }));
  }

  async get(id: string): Promise<Playlist> {
    await wait(450);
    const entry = this.#entries.find((candidate) => candidate.id === id);
    if (!entry) throw new Error("This playlist no longer exists.");
    return entry;
  }

  async start(request: ImportRequest): Promise<void> {
    await wait(300);
    void this.#run(request);
  }

  current(): Promise<ImportState | null> {
    return Promise.resolve(this.#state);
  }

  /** Only the popup opened last is on screen, so only it listens. */
  onChange(listener: (state: ImportState) => void): void {
    this.#listener = listener;
  }

  dismiss(): Promise<void> {
    this.#state = null;
    return Promise.resolve();
  }

  #update(state: ImportState): void {
    this.#state = state;
    this.#listener(state);
  }

  async #run(request: ImportRequest): Promise<void> {
    const { draft, addTo } = request;
    const { videos } = draft;
    const subject = subjectOf(request);
    if (this.outcome === "fails") {
      const error = "Couldn't reach YouTube. Check your connection.";
      this.#update({ status: "failed", request, error });
      return;
    }

    const total = videos.length;
    const end = this.outcome === "stops" ? Math.ceil(total / 2) : total;
    const step = Math.max(1, Math.ceil(total / 12));
    for (let done = 0; done < end; done += step) {
      this.#update({ ...subject, status: "running", total, done });
      await wait(250);
    }

    const skipped = this.outcome === "skips" ? videos.slice(0, 2) : [];
    const added = videos.slice(skipped.length, end);
    const id = this.#save(addTo, {
      ...draft,
      videos: added.map((video) => ({ ...video, available: true })),
    });
    const reason = "YouTube is busy right now. Try again in a few minutes.";
    this.#update({
      ...subject,
      status: "done",
      result: {
        url: `https://www.youtube.com/playlist?list=${id}`,
        added: added.length,
        skipped,
        ...(end < total && { stopped: { reason, missing: total - end } }),
      },
    });
  }

  #save(addTo: string | null, playlist: Playlist): string {
    const existing = this.#entries.find(({ id }) => id === addTo);
    if (existing) {
      existing.videos = [...existing.videos, ...playlist.videos];
      return existing.id;
    }
    const id = `imported-${this.#entries.length}`;
    this.#entries.unshift({ ...playlist, id, savedFrom: null });
    return id;
  }
}
