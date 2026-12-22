import type { PlaylistDraft } from "../core/playlist.ts";

/** Sent by the popup to the background. */
export interface StartImport {
  type: "start-import";
  tabId: number;
  draft: PlaylistDraft;
  fileName: string;
}

/** Name of the port an open popup holds: Firefox keeps the background running while it is connected. */
export const KEEP_ALIVE_PORT = "keep-alive";
