import pkg from "../package.json" with { type: "json" };
import { manifestIcons } from "./icons.ts";
import type { Target } from "./targets.ts";

/** The MV3 manifest for `target`. */
export function createManifest(target: Target): Record<string, unknown> {
  const shared = {
    manifest_version: 3,
    name: "Playlist Transfer for YouTube",
    short_name: "Playlist Transfer",
    version: pkg.version,
    description: pkg.description,
    icons: manifestIcons(),
    // `scripting` sends requests from the YouTube tab. `storage` tracks a running import.
    permissions: ["scripting", "storage"],
    host_permissions: ["https://www.youtube.com/*"],
    // Asked for at the first "Look up online", to find what deleted videos were.
    optional_host_permissions: ["https://web.archive.org/*"],
    action: {
      default_title: "Playlist Transfer",
      default_popup: "popup.html",
      default_icon: manifestIcons(),
    },
  };

  if (target === "firefox") {
    return {
      ...shared,
      // Firefox runs MV3 backgrounds as event pages, not service workers.
      background: { scripts: ["background.js"] },
      browser_specific_settings: {
        gecko: {
          id: "playlist-transfer@g-t-georgiev.github.io",
          // The first version that reads `data_collection_permissions`, which AMO requires.
          strict_min_version: "140.0",
          // Mozilla counts everything sent outside the browser, even only to YouTube itself:
          // playlist details, and requests signed with its cookie.
          data_collection_permissions: { required: ["websiteContent"] },
        },
        // The same key arrived later on Android.
        gecko_android: { strict_min_version: "142.0" },
      },
    };
  }

  return {
    ...shared,
    background: { service_worker: "background.js" },
    // CSS light-dark(), used by the popup.
    minimum_chrome_version: "123",
  };
}
