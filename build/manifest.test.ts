import { expect, test } from "vite-plus/test";
import { createManifest } from "./manifest.ts";

test("each browser gets the background type it supports", () => {
  expect(createManifest("chromium").background).toEqual({ service_worker: "background.js" });
  expect(createManifest("firefox").background).toEqual({ scripts: ["background.js"] });
});

test("only Firefox gets a Gecko ID", () => {
  expect(createManifest("firefox")).toHaveProperty("browser_specific_settings.gecko.id");
  expect(createManifest("chromium")).not.toHaveProperty("browser_specific_settings");
});

test("tells Firefox users that playlists are sent to YouTube", () => {
  expect(createManifest("firefox")).toHaveProperty(
    "browser_specific_settings.gecko.data_collection_permissions",
    { required: ["websiteContent"] },
  );
});

test("asks for access to YouTube only, and to the Wayback Machine when it's used", () => {
  expect(createManifest("chromium").host_permissions).toEqual(["https://www.youtube.com/*"]);
  expect(createManifest("firefox").optional_host_permissions).toEqual([
    "https://web.archive.org/*",
  ]);
});
