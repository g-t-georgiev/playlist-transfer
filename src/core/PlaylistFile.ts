import {
  DESCRIPTION_MAX,
  PRIVACY_OPTIONS,
  TITLE_MAX,
  VIDEOS_MAX,
  type PlaylistDraft,
  type Privacy,
  type Video,
} from "./playlist.ts";

const FORMAT = "playlist-transfer";
const VERSION = 1;
export const FILE_EXTENSION = ".playlist.json";

/** Why a file can't be imported, worded for the user. */
export class PlaylistFileError extends Error {
  override readonly name = "PlaylistFileError";
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown, max: number): string =>
  typeof value === "string" ? value.slice(0, max) : "";

/** The export file: versioned, readable JSON. Files come from the user's disk, so `parse` trusts nothing. */
export class PlaylistFile {
  readonly draft: PlaylistDraft;

  constructor(draft: PlaylistDraft) {
    this.draft = draft;
  }

  /** The playlist's title without the characters Windows, macOS or Linux reject in file names. */
  get fileName(): string {
    const base = this.draft.title
      // oxlint-disable-next-line no-control-regex
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80)
      .replace(/^\.+|[. ]+$/g, "");
    return `${base || "playlist"}${FILE_EXTENSION}`;
  }

  serialize(exportedAt = new Date()): string {
    const { title, description, privacy, videos } = this.draft;
    const contents = {
      format: FORMAT,
      version: VERSION,
      exportedAt: exportedAt.toISOString(),
      playlist: { title, description, privacy },
      videos: videos.map(({ id, title, channel, durationSeconds }) => ({
        id,
        title,
        channel,
        durationSeconds,
      })),
    };
    return `${JSON.stringify(contents, null, 2)}\n`;
  }

  static parse(contents: string): PlaylistFile {
    let json: unknown;
    try {
      json = JSON.parse(contents);
    } catch {
      throw new PlaylistFileError("This file isn't a playlist export, or it's damaged.");
    }
    if (!isObject(json) || json.format !== FORMAT) {
      throw new PlaylistFileError("This file wasn't exported by Playlist Transfer.");
    }
    if (typeof json.version !== "number" || json.version > VERSION) {
      throw new PlaylistFileError(
        "This file comes from a newer version. Update the extension, then try again.",
      );
    }
    if (!isObject(json.playlist) || !Array.isArray(json.videos)) {
      throw new PlaylistFileError("This playlist file is incomplete. Export it again.");
    }
    if (json.videos.length > VIDEOS_MAX) {
      throw new PlaylistFileError(`YouTube playlists hold up to ${VIDEOS_MAX} videos.`);
    }

    const { title, description, privacy } = json.playlist;
    return new PlaylistFile({
      title: text(title, TITLE_MAX),
      description: text(description, DESCRIPTION_MAX),
      // Private is the safe reading of a missing or unknown value.
      privacy: PRIVACY_OPTIONS.includes(privacy as Privacy) ? (privacy as Privacy) : "private",
      videos: json.videos.map(parseVideo),
    });
  }
}

function parseVideo(value: unknown, index: number): Video {
  if (!isObject(value) || typeof value.id !== "string" || !/^[\w-]{11}$/.test(value.id)) {
    throw new PlaylistFileError(`Video ${index + 1} in this file has no valid YouTube ID.`);
  }
  const { id, durationSeconds } = value;
  return {
    id,
    title: text(value.title, 200) || "Untitled video",
    channel: text(value.channel, 200),
    durationSeconds:
      typeof durationSeconds === "number" &&
      Number.isFinite(durationSeconds) &&
      durationSeconds >= 0
        ? durationSeconds
        : null,
  };
}
