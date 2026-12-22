import type { Playlist, PlaylistDraft, PlaylistSummary, Privacy, Video } from "./playlist.ts";

/** What the popup needs from the outside world. The extension and the demo each provide their own. */
export interface PopupPorts {
  session: SessionProvider;
  library: PlaylistLibrary;
  importer: Importer;
  saveFile(name: string, contents: string): void;
  openSignIn(): void;
  openPlaylist(url: string): void;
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

export interface ImportResult {
  url: string;
  added: number;
  /** Videos YouTube left out, e.g. deleted since the export. */
  skipped: Video[];
  /** Set when the import ended early. The playlist exists, without the last `missing` videos. */
  stopped?: { reason: string; missing: number };
}

export type ImportState =
  | { status: "running"; title: string; privacy: Privacy; total: number; done: number }
  | { status: "done"; title: string; privacy: Privacy; result: ImportResult }
  /** Nothing was created, so the draft can be tried again. */
  | { status: "failed"; draft: PlaylistDraft; fileName: string; error: string };

/** Runs one import at a time. It outlives the popup, which browsers close on any click outside it. */
export interface Importer {
  start(draft: PlaylistDraft, fileName: string): Promise<void>;
  /** The import under way, or the last outcome the user hasn't dismissed. */
  current(): Promise<ImportState | null>;
  onChange(listener: (state: ImportState) => void): void;
  dismiss(): Promise<void>;
}
