/**
 * Brings the Firefox Add-ons (AMO) listing in line with the repository: name, summary and
 * description, privacy policy, and the release and reviewer notes of this version. The release
 * workflow runs it after `web-ext sign` has uploaded the version.
 *
 * Texts come from store/firefox-amo.md, and release notes from this version's CHANGELOG.md
 * entries. Needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET, the AMO JWT issuer and secret.
 * VERSION picks another version than package.json's, for a release made before this script.
 */
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pkg from "../package.json" with { type: "json" };
import { createManifest } from "../build/manifest.ts";
import { amoTexts } from "../build/store-text.ts";

const API = "https://addons.mozilla.org/api/v5/addons/addon";
const LOCALE = "en-US";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const base64url = (data: string | Buffer): string => Buffer.from(data).toString("base64url");

/** A short-lived token, made fresh for each request as AMO asks. */
function authorization(key: string, secret: string): string {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    base64url(JSON.stringify({ alg: "HS256", typ: "JWT" })),
    base64url(JSON.stringify({ iss: key, jti: randomUUID(), iat: now, exp: now + 60 })),
  ].join(".");
  const signature = createHmac("sha256", secret).update(unsigned).digest();
  return `JWT ${unsigned}.${base64url(signature)}`;
}

const version = process.env.VERSION || pkg.version;
const key = env("WEB_EXT_API_KEY");
const secret = env("WEB_EXT_API_SECRET");

async function patch(path: string, body: object): Promise<void> {
  const response = await fetch(`${API}/${path}`, {
    method: "PATCH",
    headers: { Authorization: authorization(key, secret), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`PATCH ${path} failed (${response.status}): ${await response.text()}`);
  }
  console.log(`Updated ${path}`);
}

const manifest = createManifest("firefox") as {
  browser_specific_settings: { gecko: { id: string } };
};
const addon = encodeURIComponent(manifest.browser_specific_settings.gecko.id);
const texts = amoTexts(
  await readFile("store/firefox-amo.md", "utf8"),
  await readFile("CHANGELOG.md", "utf8"),
  version,
);

await patch(`${addon}/`, {
  name: { [LOCALE]: texts.name },
  summary: { [LOCALE]: texts.summary },
  description: { [LOCALE]: texts.description },
});
await patch(`${addon}/eula_policy/`, { privacy_policy: { [LOCALE]: texts.privacyPolicy } });
await patch(`${addon}/versions/${version}/`, {
  release_notes: { [LOCALE]: texts.releaseNotes },
  approval_notes: texts.approvalNotes,
});
