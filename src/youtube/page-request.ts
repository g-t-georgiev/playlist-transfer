export type PageResponse =
  | { ok: true; json: unknown }
  | { ok: false; status: number; reason: "not-ready" | "offline" | "rejected" };

/**
 * Sends one request to YouTube's internal API, as the page itself would. Runs in the
 * page's JS world, injected on its own, so it can't use anything from this module.
 *
 * YouTube only accepts signed-in requests signed with its SAPISID cookie. The cookie
 * is read here, in the YouTube tab, and never leaves it: only YouTube's answer is returned.
 */
export async function sendFromPage(endpoint: string, body: object): Promise<PageResponse> {
  const { ytcfg } = globalThis as { ytcfg?: { get?: (key: string) => unknown } };
  const context = ytcfg?.get?.("INNERTUBE_CONTEXT");
  if (!context || location.origin !== "https://www.youtube.com") {
    return { ok: false, status: 0, reason: "not-ready" };
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Origin": location.origin,
  };
  const cookie = /(?:^|; )(?:SAPISID|__Secure-3PAPISID)=([^;]+)/.exec(document.cookie)?.[1];
  if (cookie) {
    const time = Math.floor(Date.now() / 1000);
    const digest = await crypto.subtle.digest(
      "SHA-1",
      new TextEncoder().encode(`${time} ${cookie} ${location.origin}`),
    );
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0"));
    headers.Authorization = `SAPISIDHASH ${time}_${hash.join("")}`;
    // Which of the signed-in Google accounts, and which of its channels, this tab uses.
    headers["X-Goog-AuthUser"] = String(Number(ytcfg?.get?.("SESSION_INDEX") ?? 0));
    const channel = ytcfg?.get?.("DELEGATED_SESSION_ID");
    if (typeof channel === "string" && channel) headers["X-Goog-PageId"] = channel;
  }

  try {
    const response = await fetch(`/youtubei/v1/${endpoint}?prettyPrint=false`, {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({ context, ...body }),
    });
    if (!response.ok) return { ok: false, status: response.status, reason: "rejected" };
    return { ok: true, json: (await response.json()) as unknown };
  } catch {
    return { ok: false, status: 0, reason: "offline" };
  }
}
