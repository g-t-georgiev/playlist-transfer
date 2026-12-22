import { isYouTubeUrl } from "../youtube/urls.ts";

/** Keeps the toolbar button enabled on YouTube tabs only. */
export class ActionController {
  start(): void {
    // Browsers forget both the default and the per-tab states on restart and update.
    chrome.runtime.onInstalled.addListener(() => void this.#syncAll());
    chrome.runtime.onStartup.addListener(() => void this.#syncAll());
    chrome.tabs.onUpdated.addListener((_tabId, change, tab) => {
      if (change.status !== undefined || change.url !== undefined) void this.#sync(tab);
    });
  }

  async #syncAll(): Promise<void> {
    await chrome.action.disable();
    const tabs = await chrome.tabs.query({});
    await Promise.all(tabs.map((tab) => this.#sync(tab)));
  }

  async #sync(tab: chrome.tabs.Tab): Promise<void> {
    if (tab.id === undefined) return;
    try {
      // Without access to a site its URL is hidden, which also means: not YouTube.
      await (isYouTubeUrl(tab.url) ? chrome.action.enable(tab.id) : chrome.action.disable(tab.id));
    } catch {
      // The tab closed in the meantime.
    }
  }
}
