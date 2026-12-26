import type {
  KnownVideo,
  Playlist,
  PlaylistDraft,
  PlaylistSummary,
  Privacy,
  Video,
} from "./playlist.ts";

/** What the popup needs from the outside world. The extension and the demo each provide their own. */
export interface PopupPorts {
  session: SessionProvider;
  library: PlaylistLibrary;
  importer: Importer;
  videoSearch: VideoSearch;
  videoArchive: VideoArchive;
  saveFile(name: string, contents: string): void;
  openSignIn(): void;
  /** Opens a page in a new tab: a playlist, or a site to look up a lost video on. */
  openUrl: (url: string) => void;
  /** Null shows a placeholder. */
  thumbnailUrl: (video: Video) => string | null;
}

export type SessionState = "elsewhere" | "signed-out" | "signed-in";

export interface SessionProvider {
  getState(): Promise<SessionState>;
}

export interface PlaylistLibrary {
  list(): Promise<PlaylistSummary[]>;
  get(id: string, onProgress?: (loaded: number) => void): Promise<Playlist>;
}

/** Finds videos, e.g. another upload of one that was deleted. */
export interface VideoSearch {
  /** The first videos found, best match first. */
  search(query: string): Promise<Video[]>;
}

/** Copies of video pages saved by others, which may still say what a deleted video was. */
export interface VideoArchive {
  /** Whether the browser already lets the extension reach the archive. */
  readonly allowed: boolean;
  /** Asks the browser for access, where it's needed. Call it straight from a click. */
  allow(): Promise<boolean>;
  /** What the newest copy that knew the video says, or null if none does. */
  find(id: string): Promise<KnownVideo | null>;
}

export interface ImportRequest {
  draft: PlaylistDraft;
  fileName: string;
  /** The user's playlist to add the videos to. Null creates a new one. */
  addTo: string | null;
}

export interface ImportResult {
  url: string;
  added: number;
  /** Videos YouTube left out, e.g. deleted since the export. */
  skipped: Video[];
  /** Set when the import ended early: the playlist has the added videos, without the last `missing` videos. */
  stopped?: { reason: string; missing: number };
}

/** What an import is about, without its videos. */
export interface ImportSubject {
  title: string;
  privacy: Privacy;
  /** Whether it adds to a playlist the user already had. */
  isExisting: boolean;
}

export type ImportState =
  | (ImportSubject & { status: "running"; total: number; done: number })
  | (ImportSubject & { status: "done"; result: ImportResult })
  /** Nothing was saved, so the same request can be tried again. */
  | { status: "failed"; request: ImportRequest; error: string };

export const subjectOf = ({ draft, addTo }: ImportRequest): ImportSubject => ({
  title: draft.title,
  privacy: draft.privacy,
  isExisting: addTo !== null,
});

/** Runs one import at a time. It outlives the popup, which browsers close on any click outside it. */
export interface Importer {
  start(request: ImportRequest): Promise<void>;
  /** The import under way, or the last outcome the user hasn't dismissed. */
  current(): Promise<ImportState | null>;
  onChange(listener: (state: ImportState) => void): void;
  dismiss(): Promise<void>;
}
