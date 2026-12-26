/**
 * Brings the Firefox Add-ons (AMO) listing in line with the repository. The release workflow
 * runs it after `web-ext sign` has uploaded the version.
 *
 * - The add-on: name, summary and description (store/firefox-amo.md), and categories, tags,
 *   homepage, contributions URL, experimental and payment flags (store/firefox-amo.json).
 * - Its privacy policy (store/firefox-amo.md).
 * - The version: license (store/firefox-amo.json), compatibility (the manifest's minimum
 *   versions), release notes (its CHANGELOG.md entries) and notes to reviewer.
 *
 * Needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET, the AMO JWT issuer and secret.
 * VERSION picks another version than package.json's, for a release made before this script.
 */
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pkg from "../package.json" with { type: "json" };
import { createManifest } from "../build/manifest.ts";
import { amoTexts } from "../build/store-text.ts";
import settings from "./firefox-amo.json" with { type: "json" };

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

async function request(method: "GET" | "PATCH", path: string, body?: object): Promise<Response> {
  return fetch(`${API}/${path}`, {
    method,
    headers: { Authorization: authorization(key, secret), "Content-Type": "application/json" },
    ...(body && { body: JSON.stringify(body) }),
  });
}

async function patch(path: string, body: object): Promise<void> {
  const response = await request("PATCH", path, body);
  if (!response.ok) {
    throw new Error(`PATCH ${path} failed (${response.status}): ${await response.text()}`);
  }
  console.log(`Updated ${path}: ${Object.keys(body).join(", ")}`);
}

const manifest = createManifest("firefox") as {
  browser_specific_settings: Record<string, { id?: string; strict_min_version: string }>;
};
const gecko = manifest.browser_specific_settings;
const addon = encodeURIComponent(gecko.gecko!.id!);
const texts = amoTexts(
  await readFile("store/firefox-amo.md", "utf8"),
  await readFile("CHANGELOG.md", "utf8"),
  version,
);
const localized = (text: string) => ({ [LOCALE]: text });

await patch(`${addon}/`, {
  name: localized(texts.name),
  summary: localized(texts.summary),
  description: localized(texts.description),
  homepage: localized(settings.homepage),
  contributions_url: settings.contributionsUrl,
  tags: settings.tags,
  is_experimental: settings.isExperimental,
  requires_payment: settings.requiresPayment,
});

// AMO lists categories flat since 2023, but its docs still describe one list per app: they
// are only written when they changed, in whichever form it accepts.
const current = await request("GET", `${addon}/`);
if (!current.ok) throw new Error(`GET ${addon}/ failed (${current.status})`);
const listed = ((await current.json()) as { categories?: unknown }).categories;
const same = (a: unknown, b: string[]) =>
  Array.isArray(a) && a.length === b.length && b.every((slug) => a.includes(slug));
if (!same(listed, settings.categories)) {
  const flat = await request("PATCH", `${addon}/`, { categories: settings.categories });
  if (flat.ok) console.log(`Updated ${addon}/: categories`);
  else await patch(`${addon}/`, { categories: { firefox: settings.categories } });
}

await patch(`${addon}/eula_policy/`, { privacy_policy: localized(texts.privacyPolicy) });

// The "v" makes AMO read it as a version number, never as an ID.
await patch(`${addon}/versions/v${version}/`, {
  license: settings.license,
  compatibility: {
    firefox: { min: gecko.gecko!.strict_min_version, max: "*" },
    ...(gecko.gecko_android && {
      android: { min: gecko.gecko_android.strict_min_version, max: "*" },
    }),
  },
  release_notes: localized(texts.releaseNotes),
  approval_notes: texts.approvalNotes,
});
