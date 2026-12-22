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

test("asks for access to YouTube only", () => {
  expect(createManifest("chromium").host_permissions).toEqual(["https://www.youtube.com/*"]);
});
