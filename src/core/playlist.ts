export const PRIVACY_OPTIONS = ["private", "unlisted", "public"] as const;
export type Privacy = (typeof PRIVACY_OPTIONS)[number];

/** YouTube's own limits. */
export const TITLE_MAX = 150;
export const DESCRIPTION_MAX = 5000;
export const VIDEOS_MAX = 5000;

export interface Video {
  id: string;
  title: string;
  channel: string;
  /** Null when YouTube shows none, e.g. for a live stream. */
  durationSeconds: number | null;
}

/** What a video was, as an export recorded it while YouTube still said. */
export interface KnownVideo {
  title: string;
  channel: string;
  durationSeconds: number | null;
  /** When that export was made, as an ISO date. Null when the file doesn't say. */
  seenAt: string | null;
}

/** A video as listed on YouTube: deleted and private ones stay in a playlist but can't be copied. */
export interface ListedVideo extends Video {
  available: boolean;
  /** For a deleted or private video, what it was, when an export recorded it. */
  lastKnown?: KnownVideo | undefined;
}

export interface PlaylistDetails {
  title: string;
  description: string;
  privacy: Privacy;
}

/** A playlist without an account: what an export file holds and an import creates. */
export interface PlaylistDraft extends PlaylistDetails {
  videos: Video[];
}

export interface PlaylistSummary {
  id: string;
  title: string;
  videoCount: number;
  /** The channel a saved playlist belongs to. Null for the user's own. */
  savedFrom: string | null;
  /** Whether the user created it, so videos can be added. Not true of YouTube's built-in lists. */
  canAdd: boolean;
}

export interface Playlist extends PlaylistDetails {
  videos: ListedVideo[];
}
