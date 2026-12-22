import { fileURLToPath } from "node:url";
import {
  chromium,
  expect,
  test as base,
  type BrowserContext,
  type Page,
  type Worker,
} from "@playwright/test";

const EXTENSION = fileURLToPath(new URL("../dist/chromium", import.meta.url));

/** The built extension in a real Chromium. YouTube is a stub, so tests need no network or account. */
const test = base.extend<{ context: BrowserContext; worker: Worker }>({
  // oxlint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    await context.route(/^https?:/, (route) => {
      const loggedIn = route.request().url().includes("signed-in");
      return route.fulfill({
        contentType: "text/html",
        body: `<script>ytcfg = { get: (key) => ({ LOGGED_IN: ${loggedIn} })[key] }</script>`,
      });
    });
    await use(context);
    await context.close();
  },
  worker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker")));
  },
});

const tabOf = (worker: Worker, page: Page) =>
  worker.evaluate(async (url) => {
    const tab = (await chrome.tabs.query({})).find((candidate) => candidate.url === url);
    return tab && { id: tab.id!, enabled: await chrome.action.isEnabled(tab.id) };
  }, page.url());

async function openPopup(context: BrowserContext, worker: Worker, youTube: Page): Promise<Page> {
  const tab = await tabOf(worker, youTube);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html?tab=${tab?.id}`);
  return popup;
}

test("the toolbar button is only enabled on YouTube", async ({ context, worker }) => {
  const page = await context.newPage();
  await page.goto("https://www.youtube.com/");
  await expect.poll(async () => (await tabOf(worker, page))?.enabled).toBe(true);

  await page.goto("https://example.com/");
  const isEnabled = () =>
    worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      return chrome.action.isEnabled(tab?.id);
    });
  await expect.poll(isEnabled).toBe(false);
});

test("signed out: signing in goes to Google and returns to the same page", async ({
  context,
  worker,
}) => {
  const page = await context.newPage();
  await page.goto("https://www.youtube.com/playlist?list=PL1");
  const popup = await openPopup(context, worker, page);
  await popup.getByRole("button", { name: "Continue to sign in" }).click();

  await page.waitForURL("https://accounts.google.com/**");
  const back = new URL(new URL(page.url()).searchParams.get("continue")!);
  expect(back.searchParams.get("next")).toBe("https://www.youtube.com/playlist?list=PL1");
});

test("signed in: shows the tabs", async ({ context, worker }) => {
  const page = await context.newPage();
  await page.goto("https://www.youtube.com/?signed-in");
  const popup = await openPopup(context, worker, page);
  await expect(popup.getByRole("tab", { name: "Export" })).toBeVisible();
});
