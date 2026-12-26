/**
 * Uploads dist/chromium.zip to the Chrome Web Store and submits it for review, through the
 * Chrome Web Store API v2 and a service account. Run by the release workflow after a release.
 *
 * Environment:
 * - CHROME_SERVICE_ACCOUNT_KEY: the service account's JSON key.
 * - CHROME_PUBLISHER_ID: the publisher's ID (Developer Dashboard > Account > Publisher).
 * - CHROME_EXTENSION_ID: the item's 32-letter ID. The store only accepts updates through the
 *   API: the first version has to be uploaded in the Developer Dashboard.
 */
import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";

const API = "https://chromewebstore.googleapis.com";
const SCOPE = "https://www.googleapis.com/auth/chromewebstore";
const PACKAGE = "dist/chromium.zip";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const base64url = (data: string | Buffer): string => Buffer.from(data).toString("base64url");

/** Trades the service account's key for an access token (OAuth 2.0 JWT bearer flow). */
async function accessToken(keyJson: string): Promise<string> {
  const key = JSON.parse(keyJson) as {
    client_email: string;
    private_key: string;
    token_uri?: string;
  };
  const tokenUri = key.token_uri ?? "https://oauth2.googleapis.com/token";
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    base64url(JSON.stringify({ alg: "RS256", typ: "JWT" })),
    base64url(
      JSON.stringify({
        iss: key.client_email,
        scope: SCOPE,
        aud: tokenUri,
        iat: now,
        exp: now + 600,
      }),
    ),
  ].join(".");
  const signature = createSign("RSA-SHA256").update(unsigned).sign(key.private_key);
  const response = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${base64url(signature)}`,
    }),
  });
  const body = (await response.json()) as { access_token?: string };
  if (!response.ok || !body.access_token) {
    throw new Error(`Google refused the service account: ${JSON.stringify(body)}`);
  }
  return body.access_token;
}

async function call(token: string, method: string, url: string, body?: BodyInit, type?: string) {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(type && { "Content-Type": type }) },
    ...(body !== undefined && { body }),
  });
  const json = (await response.json()) as Record<string, unknown>;
  if (!response.ok)
    throw new Error(`${method} ${url} failed (${response.status}): ${JSON.stringify(json)}`);
  return json;
}

const token = await accessToken(env("CHROME_SERVICE_ACCOUNT_KEY"));
const item = `publishers/${env("CHROME_PUBLISHER_ID")}/items/${env("CHROME_EXTENSION_ID")}`;

const upload = await call(
  token,
  "POST",
  `${API}/upload/v2/${item}:upload`,
  await readFile(PACKAGE),
);
let state = String(upload.uploadState);
console.log(`Upload: ${state}`);
// Large packages are processed after the request returns.
for (let tries = 0; state.includes("IN_PROGRESS") && tries < 30; tries++) {
  await new Promise((resolve) => setTimeout(resolve, 5000));
  state = String((await call(token, "GET", `${API}/v2/${item}:fetchStatus`)).lastAsyncUploadState);
  console.log(`Upload: ${state}`);
}
if (state !== "SUCCEEDED") throw new Error(`The upload ended as ${state}`);

const published = await call(
  token,
  "POST",
  `${API}/v2/${item}:publish`,
  JSON.stringify({ publishType: "DEFAULT_PUBLISH", skipReview: false, blockOnWarnings: false }),
  "application/json",
);
console.log(`Submitted: ${String(published.state)}`);
const warnings = (published.warningInfo as { warnings?: unknown[] } | undefined)?.warnings ?? [];
for (const warning of warnings) console.warn(`Warning: ${JSON.stringify(warning)}`);
