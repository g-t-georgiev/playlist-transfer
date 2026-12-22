import { watch } from "node:fs";
import { fileURLToPath } from "node:url";
import { ExtensionBuilder } from "./ExtensionBuilder.ts";
import { createManifest } from "./manifest.ts";
import { targets } from "./targets.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

const builder = new ExtensionBuilder({
  root,
  outDir: "dist",
  targets,
  manifest: createManifest,
  scripts: {
    "background.js": "src/background/main.ts",
    "popup.js": "src/popup/main.ts",
  },
  files: {
    "popup.html": "src/popup/popup.html",
    "popup.css": "src/popup/popup.css",
  },
  icon: "assets/icon.svg",
});

async function run(): Promise<void> {
  const start = performance.now();
  await builder.build();
  console.log(`Built ${targets.join(", ")} in ${Math.round(performance.now() - start)} ms`);
}

await run();

if (process.argv.includes("--watch")) {
  let timer: NodeJS.Timeout | undefined;
  let queue = Promise.resolve();
  watch(fileURLToPath(new URL("../src", import.meta.url)), { recursive: true }, () => {
    clearTimeout(timer);
    // Editors save in bursts, and builds must not overlap.
    timer = setTimeout(() => {
      queue = queue.then(run).catch((error: unknown) => console.error(error));
    }, 100);
  });
  console.log("Watching src/. Reload the extension in the browser after a rebuild.");
}
