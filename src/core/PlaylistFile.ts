import {
  DESCRIPTION_MAX,
  PRIVACY_OPTIONS,
  TITLE_MAX,
  VIDEOS_MAX,
  type KnownVideo,
  type ListedVideo,
  type Playlist,
  type PlaylistDraft,
  type Privacy,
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

const durationOf = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;

/**
 * The export file: versioned, readable JSON. Files come from the user's disk, so `parse` trusts nothing.
 *
 * Deleted and private videos are kept by ID, with `"available": false`, and with `lastKnown`
 * when an earlier export said what they were. Versions that predate this ignore both fields.
 */
export class PlaylistFile {
  readonly draft: Playlist;
  /** When the file was exported, as an ISO date. Null for a file that doesn't say. */
  readonly exportedAt: string | null;

  /** Videos without `available` are taken to be available. */
  constructor(draft: PlaylistDraft | Playlist, exportedAt: string | null = null) {
    this.draft = {
      ...draft,
      videos: draft.videos.map((video): ListedVideo => ({ available: true, ...video })),
    };
    this.exportedAt = exportedAt;
  }

  /** What this file says its videos were: as exported while available, or as recovered before. */
  get knownVideos(): Map<string, KnownVideo> {
    const known = new Map<string, KnownVideo>();
    for (const { id, title, channel, durationSeconds, available, lastKnown } of this.draft.videos) {
      const info = available
        ? { title, channel, durationSeconds, seenAt: this.exportedAt }
        : lastKnown;
      if (info) known.set(id, info);
    }
    return known;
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
      videos: videos.map(({ id, title, channel, durationSeconds, available, lastKnown }) => ({
        id,
        title,
        channel,
        durationSeconds,
        ...(!available && { available: false }),
        ...(lastKnown && { lastKnown }),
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
    const exportedAt =
      typeof json.exportedAt === "string" && !Number.isNaN(Date.parse(json.exportedAt))
        ? json.exportedAt
        : null;
    return new PlaylistFile(
      {
        title: text(title, TITLE_MAX),
        description: text(description, DESCRIPTION_MAX),
        // Private is the safe reading of a missing or unknown value.
        privacy: PRIVACY_OPTIONS.includes(privacy as Privacy) ? (privacy as Privacy) : "private",
        videos: json.videos.map(parseVideo),
      },
      exportedAt,
    );
  }
}

function parseVideo(value: unknown, index: number): ListedVideo {
  if (!isObject(value) || typeof value.id !== "string" || !/^[\w-]{11}$/.test(value.id)) {
    throw new PlaylistFileError(`Video ${index + 1} in this file has no valid YouTube ID.`);
  }
  const available = value.available !== false;
  return {
    id: value.id,
    title: text(value.title, 200) || (available ? "Untitled video" : "Deleted or private video"),
    channel: text(value.channel, 200),
    durationSeconds: durationOf(value.durationSeconds),
    available,
    ...(!available && { lastKnown: parseKnown(value.lastKnown) }),
  };
}

/** A lost video's details from an earlier export. Without a title they say nothing. */
function parseKnown(value: unknown): KnownVideo | undefined {
  if (!isObject(value)) return undefined;
  const title = text(value.title, 200);
  if (!title) return undefined;
  const { seenAt } = value;
  return {
    title,
    channel: text(value.channel, 200),
    durationSeconds: durationOf(value.durationSeconds),
    seenAt: typeof seenAt === "string" && !Number.isNaN(Date.parse(seenAt)) ? seenAt : null,
  };
}
