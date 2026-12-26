import { expect, test, vi } from "vite-plus/test";
import { parseWatchPage, WaybackArchive } from "./WaybackArchive.ts";

// Trimmed copies of watch pages the Wayback Machine had saved, as of December 2026.

const NEW_PAGE = `<!DOCTYPE html><html lang="bg"><head>
<title>Night Drive &amp; Co (Official Video) - YouTube</title>
<meta name="title" content="Night Drive &amp; Co (Official Video)">
<meta property="og:title" content="Night Drive &amp; Co (Official Video)">
</head><body><div itemscope itemtype="http://schema.org/VideoObject">
<meta itemprop="identifier" content="aaaaaaaaaa3"><meta itemprop="duration" content="PT1H3M4S">
<span itemprop="author" itemscope itemtype="http://schema.org/Person"><link itemprop="url" href="http://www.youtube.com/@x"><link itemprop="name" content="The Late Ferries"></span>
</div><script>var ytInitialPlayerResponse = {"videoDetails":{"ownerChannelName":"The Late \\"Ferries\\""}};</script></body></html>`;

const OLD_PAGE = `<html><head><title>Night Drive - YouTube</title>
<meta name="title" content="Night Drive"></head><body>
<meta itemprop="duration" content="PT3M33S"></body></html>`;

/** What YouTube serves once a video is gone, and what a copy saved then holds. */
const GONE_PAGE = `<html><head><title> - YouTube</title><meta name="title" content=""></head></html>`;

test("reads a saved watch page", () => {
  expect(parseWatchPage(NEW_PAGE, "20260503120000")).toEqual({
    title: "Night Drive & Co (Official Video)",
    channel: 'The Late "Ferries"',
    durationSeconds: 3784,
    seenAt: "2026-05-03T12:00:00.000Z",
  });
  expect(parseWatchPage(OLD_PAGE, "20120106080645")).toEqual({
    title: "Night Drive",
    channel: "",
    durationSeconds: 213,
    seenAt: "2012-01-06T08:06:45.000Z",
  });
  expect(parseWatchPage(GONE_PAGE, "20260503120000")).toBeNull();
});

const respond = (body: string, status = 200) => Promise.resolve(new Response(body, { status }));

test("reads the newest copy that still knew the video", async () => {
  const fetchUrl = vi.fn((url: string) => {
    if (url.includes("/cdx/")) {
      return respond(
        JSON.stringify([["timestamp"], ["20250101000000"], ["20261201000000"], ["20260601000000"]]),
      );
    }
    if (url.includes("/web/20261201000000id_/")) return respond(GONE_PAGE);
    if (url.includes("/web/20260601000000id_/")) return respond("", 503);
    return respond(OLD_PAGE);
  });

  const known = await new WaybackArchive(fetchUrl, 0).find("aaaaaaaaaa3");

  expect(known).toMatchObject({ title: "Night Drive", seenAt: "2025-01-01T00:00:00.000Z" });
  const query = new URL(fetchUrl.mock.calls[0]![0]).searchParams;
  expect(query.get("url")).toBe("youtube.com/watch?v=aaaaaaaaaa3");
  expect(fetchUrl.mock.calls.slice(1).map(([url]) => url)).toEqual([
    "https://web.archive.org/web/20261201000000id_/https://www.youtube.com/watch?v=aaaaaaaaaa3",
    "https://web.archive.org/web/20260601000000id_/https://www.youtube.com/watch?v=aaaaaaaaaa3",
    "https://web.archive.org/web/20250101000000id_/https://www.youtube.com/watch?v=aaaaaaaaaa3",
  ]);
});

test("finds nothing for a video never saved, and says when the archive is down", async () => {
  expect(await new WaybackArchive(() => respond("[]"), 0).find("aaaaaaaaaa3")).toBeNull();
  // Turned away while reading copies: that says nothing about the video.
  const limited = (url: string) =>
    url.includes("/cdx/") ? respond('[["timestamp"],["20250101000000"]]') : respond("", 429);
  await expect(new WaybackArchive(limited, 0).find("aaaaaaaaaa3")).rejects.toThrow(/didn't answer/);
  await expect(new WaybackArchive(() => respond("", 429), 0).find("aaaaaaaaaa3")).rejects.toThrow(
    /didn't answer/,
  );
  await expect(
    new WaybackArchive(() => Promise.reject(new TypeError("Failed to fetch")), 0).find(
      "aaaaaaaaaa3",
    ),
  ).rejects.toThrow(/didn't answer/);
});
