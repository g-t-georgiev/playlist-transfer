import type { KnownVideo } from "../core/playlist.ts";
import type { VideoArchive } from "../core/ports.ts";

/** The origin the extension asks the browser for before its first lookup. */
export const WAYBACK_ORIGIN = "https://web.archive.org/*";

const CDX = "https://web.archive.org/cdx/search/cdx";
/** Saved copies to read at most, newest first, before giving up on a video. */
const COPIES_READ = 4;
/** The archive turns away clients that ask often: requests are spaced this far apart. */
const REQUEST_GAP_MS = 1000;
const TOO_MANY_REQUESTS = 429;

const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/** "20260503120000" as an ISO date. */
const isoFromTimestamp = (stamp: string): string =>
  `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T${stamp.slice(8, 10)}:${stamp.slice(10, 12)}:${stamp.slice(12, 14)}.000Z`;

/** Seconds in an ISO 8601 duration like "PT3M34S". */
function isoSeconds(duration: string): number | null {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration);
  if (!match || duration === "PT") return null;
  const [, hours = "0", minutes = "0", seconds = "0"] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

/**
 * What a saved copy of a watch page says the video was. Reads the page's meta tags,
 * which don't change with the language it was saved in. Null for a page that was
 * saved after the video went private, or that isn't a watch page.
 */
export function parseWatchPage(html: string, savedAt: string): KnownVideo | null {
  // An inert document: nothing in it runs or loads.
  const page = new DOMParser().parseFromString(html, "text/html");
  const meta = (selector: string) =>
    page.querySelector(`meta[${selector}]`)?.getAttribute("content")?.trim() ?? "";
  // A video already gone when saved has an empty title: " - YouTube".
  const title =
    meta('name="title"') ||
    meta('property="og:title"') ||
    page.title.trim().replace(/^-\s+YouTube$|\s+-\s+YouTube$/, "");
  if (!title || title === "YouTube") return null;

  const owner = /"ownerChannelName":("(?:[^"\\]|\\.)*")/.exec(html)?.[1];
  let channel = "";
  try {
    channel = owner ? String(JSON.parse(owner)) : "";
  } catch {
    // Left empty: the title is what matters.
  }
  channel ||=
    page.querySelector('[itemprop="author"] [itemprop="name"]')?.getAttribute("content")?.trim() ??
    "";
  return {
    title,
    channel,
    durationSeconds: isoSeconds(meta('itemprop="duration"')),
    seenAt: isoFromTimestamp(savedAt),
  };
}

/** The Internet Archive's Wayback Machine, which keeps copies of pages others asked it to save. */
export class WaybackArchive implements Pick<VideoArchive, "find"> {
  readonly #fetch: (url: string) => Promise<Response>;
  readonly #gapMs: number;
  #lastRequest = Number.NEGATIVE_INFINITY;

  constructor(fetchUrl: (url: string) => Promise<Response>, gapMs = REQUEST_GAP_MS) {
    this.#fetch = fetchUrl;
    this.#gapMs = gapMs;
  }

  async find(id: string): Promise<KnownVideo | null> {
    for (const stamp of await this.#copies(id)) {
      const response = await this.#get(`https://web.archive.org/web/${stamp}id_/${watchUrl(id)}`);
      // A copy that fails to load may be one of many: the next one can still tell.
      if (!response.ok) continue;
      const known = parseWatchPage(await response.text(), stamp);
      if (known) return known;
    }
    return null;
  }

  /** When the pages of the video were saved, newest first, one copy per distinct content. */
  async #copies(id: string): Promise<string[]> {
    const query = new URLSearchParams({
      url: watchUrl(id).replace("https://www.", ""),
      output: "json",
      fl: "timestamp",
      filter: "statuscode:200",
      collapse: "digest",
      limit: "-20",
    });
    const response = await this.#get(`${CDX}?${query}`);
    if (!response.ok) throw new Error(busy);
    let rows: unknown;
    try {
      rows = await response.json();
    } catch {
      throw new Error(busy);
    }
    if (!Array.isArray(rows)) return [];
    return rows
      .slice(1)
      .map((row: unknown) => (Array.isArray(row) ? String(row[0]) : ""))
      .filter((stamp) => /^\d{14}$/.test(stamp))
      .sort()
      .reverse()
      .slice(0, COPIES_READ);
  }

  /** Throws when the archive can't be reached or asks to slow down: then nothing can be told. */
  async #get(url: string): Promise<Response> {
    const wait = this.#lastRequest + this.#gapMs - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    this.#lastRequest = Date.now();
    let response: Response;
    try {
      response = await this.#fetch(url);
    } catch {
      throw new Error(busy);
    }
    if (response.status === TOO_MANY_REQUESTS) throw new Error(busy);
    return response;
  }
}

const busy = "The Wayback Machine didn't answer. Try again in a few minutes.";
