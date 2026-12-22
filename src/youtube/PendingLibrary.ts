import type { PlaylistLibrary } from "../core/ports.ts";

/** Stands in until the way to read and create playlists is chosen (docs/decisions.md). */
export class PendingLibrary implements PlaylistLibrary {
  list = (): Promise<never> => this.#reject();
  get = (): Promise<never> => this.#reject();
  create = (): Promise<never> => this.#reject();

  #reject(): Promise<never> {
    return Promise.reject(new Error("This build can't access your playlists yet."));
  }
}
