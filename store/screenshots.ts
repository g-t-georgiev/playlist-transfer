/**
 * `bun run store:screenshots`: renders the store listing's images into store/screenshots/,
 * at 1280 × 800, the size addons.mozilla.org recommends.
 *
 * Serves the demo page on its own port and shows only its mock browser, so the images show the
 * real popup with made-up playlists. Runs on Node: Playwright can hang under Bun on Windows.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "@playwright/test";

const PORT = 5193;
const DEMO_URL = `http://localhost:${PORT}/demo/`;
const OUT_DIR = fileURLToPath(new URL("./screenshots/", import.meta.url));
/** Rendered 1.25 times larger, which makes 1280 × 800. */
const VIEWPORT = { width: 1024, height: 640 };
const SCALE = 1.25;

const STORE_CSS = `
  .controls { display: none !important; }
  .layout { display: block !important; max-width: none !important; padding: 0 !important; }
  .browser { height: 100vh !important; border: 0 !important; border-radius: 0 !important; }
  .toolbar { padding-block: 4px !important; }
`;

interface Scene {
  file: string;
  theme: "dark" | "light";
  setUp: (page: Page) => Promise<void>;
}

// The demo's controls are hidden by STORE_CSS, hence `dispatchEvent`.
const openFile = (page: Page, file: string) =>
  page.locator(`[data-file="${file}"]`).dispatchEvent("click");

const scenes: Scene[] = [
  {
    file: "1-export.png",
    theme: "dark",
    setUp: async (page) => {
      await page.getByRole("combobox").click();
      await page.getByRole("option", { name: "Road trip 2026" }).click();
      await page.getByRole("button", { name: /^Export \d/ }).waitFor();
    },
  },
  {
    file: "2-import.png",
    theme: "light",
    setUp: async (page) => {
      await openFile(page, "sample");
      await page.getByRole("button", { name: /^Import \d/ }).waitFor();
    },
  },
  {
    file: "3-same-name.png",
    theme: "dark",
    setUp: async (page) => {
      await openFile(page, "sameName");
      await page.getByRole("button", { name: /^Add \d/ }).waitFor();
    },
  },
];

async function render(browser: Browser, { file, theme, setUp }: Scene): Promise<void> {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    colorScheme: theme,
  });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage();
  await page.goto(DEMO_URL);
  await page.addStyleTag({ content: STORE_CSS });
  await setUp(page);
  await page.mouse.move(0, 0);
  await page.screenshot({ path: `${OUT_DIR}${file}`, animations: "disabled" });
  console.log(`  ${file}`);
  await context.close();
}

async function waitForServer(): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      if ((await fetch(DEMO_URL)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`The dev server didn't answer at ${DEMO_URL}.`);
}

// `bun run` puts node_modules/.bin on PATH, so `vp` resolves on every platform.
const server = spawn("vp", ["dev", "--port", String(PORT), "--strictPort", "--bypass-lock"], {
  env: { ...process.env, BROWSER: "none" },
  stdio: ["ignore", "ignore", "inherit"],
});

try {
  await waitForServer();
  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  console.log(`Screenshots in ${OUT_DIR}`);
  for (const scene of scenes) await render(browser, scene);
  await browser.close();
} finally {
  // On Windows `vp.exe` runs the server in a child process, which outlives a plain kill.
  if (process.platform === "win32" && server.pid) {
    spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
  } else {
    server.kill();
  }
}
