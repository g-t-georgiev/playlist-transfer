import type { SessionProvider, SessionState } from "../core/ports.ts";
import { isYouTubeUrl, signInUrl } from "./urls.ts";

/** Runs in the page, so it can't use anything from this module. */
function readLoggedIn(): boolean | null {
  const { ytcfg } = globalThis as { ytcfg?: { get?: (key: string) => unknown } };
  const value = ytcfg?.get?.("LOGGED_IN");
  return typeof value === "boolean" ? value : null;
}

/** The session of the YouTube tab the popup was opened on. */
export class TabSession implements SessionProvider {
  readonly #findTab: () => Promise<chrome.tabs.Tab | undefined>;

  constructor(findTab: () => Promise<chrome.tabs.Tab | undefined>) {
    this.#findTab = findTab;
  }

  async getState(): Promise<SessionState> {
    const tab = await this.#findTab();
    if (tab?.id === undefined || !isYouTubeUrl(tab.url)) return "elsewhere";

    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      // YouTube's settings only exist in the page's own JS world.
      world: "MAIN",
      func: readLoggedIn,
    });
    if (typeof injection?.result !== "boolean") {
      throw new Error("YouTube is still loading. Try again in a moment, or reload the tab.");
    }
    return injection.result ? "signed-in" : "signed-out";
  }

  async openSignIn(): Promise<void> {
    const tab = await this.#findTab();
    if (tab?.id === undefined || tab.url === undefined) return;
    await chrome.tabs.update(tab.id, { url: signInUrl(tab.url), active: true });
  }
}
