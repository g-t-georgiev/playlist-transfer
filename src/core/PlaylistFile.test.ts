import { describe, expect, test } from "vite-plus/test";
import { PlaylistFile, PlaylistFileError } from "./PlaylistFile.ts";
import type { PlaylistDraft } from "./playlist.ts";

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
  expect(PlaylistFile.parse(new PlaylistFile(draft).serialize()).draft).toEqual(draft);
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
