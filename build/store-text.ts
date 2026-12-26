/** Reads the store texts kept in `store/` and `CHANGELOG.md`, for the publishing scripts. */

/** The ```text block under the `## heading` of a store listing file. */
export function textBlock(markdown: string, heading: string): string {
  const start = markdown.search(new RegExp(`^## ${heading}\\s*$`, "m"));
  if (start === -1) throw new Error(`No "## ${heading}" section`);
  const block = /^```text\r?\n([\s\S]*?)\r?\n```/m.exec(markdown.slice(start));
  const next = markdown.slice(start + 1).search(/^## /m);
  if (!block || (next !== -1 && block.index > next + 1)) {
    throw new Error(`No text block under "## ${heading}"`);
  }
  return block[1]!.trim();
}

const SECTIONS: Record<string, string> = {
  Features: "New",
  "Bug Fixes": "Fixed",
  Performance: "Faster",
  Reverts: "Undone",
};

/**
 * The release notes for `version`, made from its changelog entries: their headers
 * are written for users, so only scopes, links and Markdown are taken off.
 */
export function releaseNotes(changelog: string, version: string): string {
  const escaped = version.replaceAll(".", "\\.");
  const start = changelog.search(new RegExp(`^##+ \\[?${escaped}\\b`, "m"));
  if (start === -1) throw new Error(`CHANGELOG.md has no entry for ${version}`);
  const end = changelog.slice(start + 1).search(/^## /m);
  const entry = end === -1 ? changelog.slice(start) : changelog.slice(start, start + 1 + end);

  const groups: string[] = [];
  for (const [, title = "", body = ""] of entry.matchAll(
    /^### (.+)\r?\n([\s\S]*?)(?=^### |(?![\s\S]))/gm,
  )) {
    const items = [...body.matchAll(/^\* (.+)$/gm)].map(([, line = ""]) => {
      const text = line
        .replace(/^\*\*[^*]+:\*\* /, "")
        .replace(/ \(\[[^\]]*\]\([^)]*\)\)/g, "")
        .trim();
      return `• ${text.charAt(0).toUpperCase()}${text.slice(1)}`;
    });
    if (items.length > 0)
      groups.push([SECTIONS[title.trim()] ?? title.trim(), ...items].join("\n"));
  }
  if (groups.length === 0) throw new Error(`CHANGELOG.md says nothing about ${version}`);
  return groups.join("\n\n");
}

/** Everything the AMO listing and a version of it say, from the store texts. */
export function amoTexts(listing: string, changelog: string, version: string) {
  const summary = textBlock(listing, "Summary");
  if (summary.length > 250)
    throw new Error(`The AMO summary is ${summary.length} characters, over 250`);
  return {
    name: textBlock(listing, "Name"),
    summary,
    description: textBlock(listing, "Description"),
    privacyPolicy: textBlock(listing, "Privacy policy"),
    approvalNotes: textBlock(listing, "Notes to reviewer"),
    releaseNotes: releaseNotes(changelog, version),
  };
}
