import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import pkg from "../package.json" with { type: "json" };
import { amoTexts, releaseNotes, textBlock } from "./store-text.ts";

const CHANGELOG = `# Changelog

## [0.3.0](https://github.com/o/r/compare/v0.2.0...v0.3.0) (2027-01-02)


### Features

* **popup:** find replacements for deleted videos ([#16](https://github.com/o/r/issues/16)) ([aef42ab](https://github.com/o/r/commit/aef42ab))
* export liked videos ([#18](https://github.com/o/r/issues/18)) ([b1](https://github.com/o/r/commit/b1))


### Bug Fixes

* **core:** keep the order of imported videos ([#19](https://github.com/o/r/issues/19)) ([c2](https://github.com/o/r/commit/c2))

## [0.2.0](https://github.com/o/r/compare/v0.1.1...v0.2.0) (2026-12-26)


### Features

* older feature ([#1](https://github.com/o/r/issues/1)) ([d3](https://github.com/o/r/commit/d3))
`;

test("release notes are the version's changelog entries, without scopes and links", () => {
  expect(releaseNotes(CHANGELOG, "0.3.0")).toBe(
    [
      "New",
      "• Find replacements for deleted videos",
      "• Export liked videos",
      "",
      "Fixed",
      "• Keep the order of imported videos",
    ].join("\n"),
  );
  expect(releaseNotes(CHANGELOG, "0.2.0")).toBe("New\n• Older feature");
  expect(() => releaseNotes(CHANGELOG, "0.4.0")).toThrow(/no entry/);
});

test("reads only the text block under its own heading", () => {
  const listing =
    "## Name\n\n```text\nPlaylist Transfer\n```\n\n## Empty\n\nNothing.\n\n## Other\n\n```text\nx\n```\n";
  expect(textBlock(listing, "Name")).toBe("Playlist Transfer");
  expect(() => textBlock(listing, "Empty")).toThrow(/No text block/);
  expect(() => textBlock(listing, "Missing")).toThrow(/No "## Missing"/);
});

test("the real listing and changelog give every AMO text", () => {
  const texts = amoTexts(
    readFileSync("store/firefox-amo.md", "utf8"),
    readFileSync("CHANGELOG.md", "utf8"),
    pkg.version,
  );
  expect(texts.name).toBe("Playlist Transfer for YouTube");
  expect(texts.summary.length).toBeLessThanOrEqual(250);
  expect(texts.description).toContain("Privacy");
  expect(texts.privacyPolicy).toContain("Wayback Machine");
  expect(texts.approvalNotes).toMatch(/^BUILD/);
  expect(texts.releaseNotes).toMatch(/^New\n• /);
});
