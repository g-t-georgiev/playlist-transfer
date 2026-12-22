import type { KnownVideo } from "./playlist.ts";

/** A video's ID in a watch page link, on YouTube or YouTube Music. */
const WATCH_URL = /^https:\/\/(?:www\.|music\.)?youtube\.com\/watch\?v=([\w-]{11})(?:&|$)/;

interface Entry {
  id: string;
  title: string;
  channel: string;
  time: string | null;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** The words every title starts with (`fromEnd`: ends with), as the text they make up. */
function sharedWords(titles: string[], fromEnd: boolean): string {
  const split = titles.map((title) => {
    const words = title.split(" ");
    return fromEnd ? words.reverse() : words;
  });
  const [first = []] = split;
  let count = 0;
  // A whole title is never all prefix: one word at least stays the video's.
  while (
    count < first.length - 1 &&
    split.every((words) => words.length - 1 > count && words[count] === first[count])
  ) {
    count++;
  }
  const words = first.slice(0, count);
  return (fromEnd ? words.reverse() : words).join(" ");
}

/**
 * What a Google Takeout watch history (`watch-history.json`) says the videos were.
 * Its titles carry "Watched" in the account's language, before or after the title,
 * so the words all its titles share are taken off, whatever they say. Returns null
 * for anything that isn't a watch history.
 */
export function parseWatchHistory(json: unknown): Map<string, KnownVideo> | null {
  if (!Array.isArray(json)) return null;
  const entries: Entry[] = [];
  for (const item of json as unknown[]) {
    if (typeof item !== "object" || item === null) continue;
    const { title, titleUrl, subtitles, time } = item as Record<string, unknown>;
    const id = WATCH_URL.exec(text(titleUrl))?.[1];
    if (!id) continue;
    const channel = Array.isArray(subtitles)
      ? text((subtitles[0] as { name?: unknown })?.name)
      : "";
    const iso = Date.parse(text(time));
    entries.push({
      id,
      title: text(title),
      channel,
      time: Number.isNaN(iso) ? null : new Date(iso).toISOString(),
    });
  }
  if (entries.length === 0) return json.length === 0 ? new Map() : null;

  // Too few titles would share more than the verb: then only the English one is known.
  const titles = [...new Set(entries.map(({ title }) => title))];
  const prefix = titles.length > 2 ? sharedWords(titles, false) : "Watched";
  const suffix = titles.length > 2 ? sharedWords(titles, true) : "";

  const known = new Map<string, KnownVideo>();
  for (const { id, title, channel, time } of entries) {
    let name = title;
    if (prefix && name.startsWith(`${prefix} `)) name = name.slice(prefix.length + 1);
    if (suffix && name.endsWith(` ${suffix}`)) name = name.slice(0, -suffix.length - 1);
    // A video already gone when watched is listed by its link, which says nothing new.
    if (!name || WATCH_URL.test(name)) continue;
    const current = known.get(id);
    if (current && (current.seenAt ?? "") >= (time ?? "")) continue;
    known.set(id, { title: name, channel, durationSeconds: null, seenAt: time });
  }
  return known;
}
