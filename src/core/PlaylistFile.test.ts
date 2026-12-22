import { describe, expect, test } from "vite-plus/test";
import { PlaylistFile, PlaylistFileError } from "./PlaylistFile.ts";
import type { Playlist, PlaylistDraft } from "./playlist.ts";

const draft: PlaylistDraft = {
  title: "Road trip",
  description: "Windows down",
  privacy: "unlisted",
  videos: [
    { id: "abcdefghij1", title: "One", channel: "A", durationSeconds: 61 },
    { id: "abcdefghij2", title: "Live", channel: "B", durationSeconds: null },
  ],
};

const withChanges = (change: (json: Record<string, unknown>) => void): string => {
  const json = JSON.parse(new PlaylistFile(draft).serialize()) as Record<string, unknown>;
  change(json);
  return JSON.stringify(json);
};

test("an exported playlist imports unchanged", () => {
  expect(PlaylistFile.parse(new PlaylistFile(draft).serialize()).draft).toEqual({
    ...draft,
    videos: draft.videos.map((video) => ({ ...video, available: true })),
  });
});

describe("deleted and private videos", () => {
  const nightDrive = {
    title: "Night Drive",
    channel: "The Late Ferries",
    durationSeconds: 242,
    seenAt: "2026-05-03T10:00:00.000Z",
  };
  const withLost: Playlist = {
    ...draft,
    videos: [
      { ...draft.videos[0]!, available: true },
      {
        id: "abcdefghij3",
        title: "Deleted or private video",
        channel: "",
        durationSeconds: null,
        available: false,
      },
      {
        id: "abcdefghij4",
        title: "Deleted or private video",
        channel: "",
        durationSeconds: null,
        available: false,
        lastKnown: nightDrive,
      },
    ],
  };

  test("are kept by ID, with what they were when that is known", () => {
    const contents = new PlaylistFile(withLost).serialize(new Date("2026-12-22T00:00:00Z"));
    const json = JSON.parse(contents) as { videos: Record<string, unknown>[] };
    expect(json.videos[0]).not.toHaveProperty("available");
    expect(json.videos[1]).toMatchObject({ id: "abcdefghij3", available: false });
    expect(json.videos[1]).not.toHaveProperty("lastKnown");
    expect(json.videos[2]).toMatchObject({ available: false, lastKnown: nightDrive });

    const parsed = PlaylistFile.parse(contents);
    expect(parsed.exportedAt).toBe("2026-12-22T00:00:00.000Z");
    expect(parsed.draft.videos).toEqual(withLost.videos);
  });

  test("a file says what its available videos were when it was exported", () => {
    const older = PlaylistFile.parse(new PlaylistFile(draft).serialize(new Date("2026-01-02")));
    expect(older.knownVideos.get("abcdefghij1")).toEqual({
      title: "One",
      channel: "A",
      durationSeconds: 61,
      seenAt: "2026-01-02T00:00:00.000Z",
    });
  });

  test("a file passes on what an earlier one recovered, but not placeholders", () => {
    const known = new PlaylistFile(withLost).knownVideos;
    expect(known.get("abcdefghij4")).toEqual(nightDrive);
    expect(known.has("abcdefghij3")).toBe(false);
  });

  test("details without a title or with a broken date are read safely", () => {
    const contents = withChanges((json) => {
      json.videos = [
        { id: "abcdefghij3", available: false, lastKnown: { channel: "x" } },
        { id: "abcdefghij4", available: false, lastKnown: { title: "Y", seenAt: "soon" } },
      ];
    });
    const [first, second] = PlaylistFile.parse(contents).draft.videos;
    expect(first).toMatchObject({ title: "Deleted or private video", lastKnown: undefined });
    expect(second?.lastKnown).toEqual({
      title: "Y",
      channel: "",
      durationSeconds: null,
      seenAt: null,
    });
  });
});

test("file names keep the title but drop characters file systems reject", () => {
  const name = (title: string) => new PlaylistFile({ ...draft, title }).fileName;
  expect(name("AC/DC: best?")).toBe("AC DC best.playlist.json");
  expect(name("Чалга 2026")).toBe("Чалга 2026.playlist.json");
  expect(name("???")).toBe("playlist.playlist.json");
});

describe("rejects", () => {
  test.each([
    ["text that isn't JSON", "hello", /damaged/],
    ["other JSON", '{"name":"x"}', /wasn't exported/],
    ["newer versions", withChanges((json) => (json.version = 2)), /newer version/],
    ["missing videos", withChanges((json) => delete json.videos), /incomplete/],
    [
      "malformed video IDs",
      withChanges((json) => (json.videos = [{ id: "../../etc" }])),
      /Video 1 .* no valid YouTube ID/,
    ],
  ])("%s", (_name, contents, message) => {
    expect(() => PlaylistFile.parse(contents)).toThrow(PlaylistFileError);
    expect(() => PlaylistFile.parse(contents)).toThrow(message);
  });
});

test("an unknown privacy becomes private", () => {
  const contents = withChanges((json) => (json.playlist = { title: "x", privacy: "everyone" }));
  expect(PlaylistFile.parse(contents).draft.privacy).toBe("private");
});
