import type { KnownVideo } from "./playlist.ts";
import { PlaylistFile, PlaylistFileError } from "./PlaylistFile.ts";
import { parseWatchHistory } from "./watch-history.ts";

/** What a file says videos were: an earlier export, or a Google Takeout watch history. */
export function readKnownVideos(contents: string): Map<string, KnownVideo> {
  let json: unknown;
  try {
    json = JSON.parse(contents);
  } catch {
    throw new PlaylistFileError(
      "This file isn't a playlist export or a watch history, or it's damaged.",
    );
  }
  return parseWatchHistory(json) ?? PlaylistFile.parse(contents).knownVideos;
}
