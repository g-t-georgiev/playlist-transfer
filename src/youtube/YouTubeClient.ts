import { sendFromPage, type PageResponse } from "./page-request.ts";

/** Sends one request to YouTube's internal API and returns its answer. */
export interface YouTubeClient {
  request(endpoint: string, body: object): Promise<unknown>;
}

/**
 * Worded for the user. `temporary` ones can be sent again safely: YouTube certainly
 * didn't act on the request, so a retry can't add videos twice.
 */
export class YouTubeError extends Error {
  override readonly name = "YouTubeError";
  readonly temporary: boolean;

  constructor(message: string, { temporary = false } = {}) {
    super(message);
    this.temporary = temporary;
  }
}

/** Sends requests from a YouTube tab, so they use the account that tab is signed in to. */
export class TabClient implements YouTubeClient {
  readonly #findTabId: () => Promise<number | undefined>;

  constructor(findTabId: () => Promise<number | undefined>) {
    this.#findTabId = findTabId;
  }

  async request(endpoint: string, body: object): Promise<unknown> {
    const tabId = await this.#findTabId();
    if (tabId === undefined) throw new YouTubeError("The YouTube tab was closed.");

    let response: PageResponse | undefined;
    try {
      const [injection] = await chrome.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        func: sendFromPage,
        args: [endpoint, body],
      });
      response = injection?.result;
    } catch {
      throw new YouTubeError("The YouTube tab was closed or left YouTube.");
    }

    // No result: the page was reloaded while the request was under way.
    if (!response) throw new YouTubeError("The YouTube tab was reloaded.");
    if (response.ok) return response.json;
    throw toError(response);
  }
}

function toError({ reason, status }: PageResponse & { ok: false }): YouTubeError {
  if (reason === "not-ready") {
    return new YouTubeError("YouTube is still loading. Try again in a moment.", {
      temporary: true,
    });
  }
  if (reason === "offline") {
    return new YouTubeError("Couldn't reach YouTube. Check your connection.");
  }
  if (status === 401 || status === 403) {
    return new YouTubeError("YouTube didn't accept your sign-in. Reload the YouTube tab.");
  }
  if (status === 429 || status >= 500) {
    return new YouTubeError("YouTube is busy right now. Try again in a few minutes.", {
      temporary: true,
    });
  }
  return new YouTubeError(`YouTube refused the request (error ${status}).`);
}
