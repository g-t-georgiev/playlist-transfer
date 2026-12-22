import { expect, test } from "vite-plus/test";
import { readKnownVideos } from "./recovery.ts";
import { parseWatchHistory } from "./watch-history.ts";

// Shaped like Google Takeout's watch-history.json in December 2026.
const entry = (title: string, id: string | null, channel: string | null, time: string) => ({
  header: "YouTube",
  title,
  ...(id && { titleUrl: `https://www.youtube.com/watch?v=${id}` }),
  ...(channel && {
    subtitles: [{ name: channel, url: "https://www.youtube.com/channel/UCxxxxxxxxxxxxxxxxxxxxxx" }],
  }),
  time,
  products: ["YouTube"],
  activityControls: ["YouTube watch history"],
});

test("reads titles and channels, without the words every entry starts with", () => {
  const known = parseWatchHistory([
    entry("Изгледахте Night Drive", "aaaaaaaaaa3", "The Late Ferries", "2026-05-03T12:00:00.000Z"),
    entry("Изгледахте Harbour Lights", "aaaaaaaaaa1", "Mira Vale", "2026-05-02T12:00:00.000Z"),
    entry("Изгледахте Paper Suns", "aaaaaaaaaa2", "Kestrel Avenue", "2026-05-01T12:00:00.000Z"),
    // Removed before it was watched: no link, nothing to learn.
    entry("Изгледахте видеоклип, който е премахнат", null, null, "2026-04-01T12:00:00.000Z"),
  ]);
  expect(known?.get("aaaaaaaaaa3")).toEqual({
    title: "Night Drive",
    channel: "The Late Ferries",
    durationSeconds: null,
    seenAt: "2026-05-03T12:00:00.000Z",
  });
  expect(known?.size).toBe(3);
});

test("takes off words that come after the title too", () => {
  const known = parseWatchHistory([
    entry("Night Drive を視聴しました", "aaaaaaaaaa3", "Ferries", "2026-05-03T12:00:00Z"),
    entry("Harbour を視聴しました", "aaaaaaaaaa1", "Mira", "2026-05-02T12:00:00Z"),
    entry("Paper Suns を視聴しました", "aaaaaaaaaa2", "Kestrel", "2026-05-01T12:00:00Z"),
  ]);
  expect(known?.get("aaaaaaaaaa3")?.title).toBe("Night Drive");
});

test("keeps the latest title of a video watched more than once, and skips bare links", () => {
  const known = parseWatchHistory([
    entry("Watched Night Drive (Remastered)", "aaaaaaaaaa3", "Ferries", "2026-06-01T00:00:00Z"),
    entry("Watched Night Drive", "aaaaaaaaaa3", "Ferries", "2026-01-01T00:00:00Z"),
    entry(
      "Watched https://www.youtube.com/watch?v=aaaaaaaaaa4",
      "aaaaaaaaaa4",
      null,
      "2026-01-01T00:00:00Z",
    ),
  ]);
  expect(known?.get("aaaaaaaaaa3")?.title).toBe("Night Drive (Remastered)");
  expect(known?.has("aaaaaaaaaa4")).toBe(false);
});

test("a recovery file can be an export or a watch history", () => {
  const history = [entry("Watched Night Drive", "aaaaaaaaaa3", "Ferries", "2026-05-03T12:00:00Z")];
  expect(readKnownVideos(JSON.stringify(history)).get("aaaaaaaaaa3")?.title).toBe("Night Drive");
  expect(() => readKnownVideos("{}")).toThrow(/exported by Playlist Transfer/);
  expect(() => readKnownVideos("nope")).toThrow(/watch history/);
});
