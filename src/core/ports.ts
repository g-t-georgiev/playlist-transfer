import type { Playlist, PlaylistDraft, PlaylistSummary, Video } from "./playlist.ts";

/** What the popup needs from the outside world. The extension and the demo each provide their own. */
export interface PopupPorts {
  session: SessionProvider;
  library: PlaylistLibrary;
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

export interface ImportResult {
  url: string;
  added: number;
  /** Videos YouTube refused, e.g. deleted since the export. */
  skipped: Video[];
}

export interface PlaylistLibrary {
  list(): Promise<PlaylistSummary[]>;
  get(id: string): Promise<Playlist>;
  create(draft: PlaylistDraft, onProgress: (done: number) => void): Promise<ImportResult>;
}
