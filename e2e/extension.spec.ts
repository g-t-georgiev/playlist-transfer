import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  chromium,
  expect,
  test as base,
  type BrowserContext,
  type Page,
  type Request,
  type Worker,
} from "@playwright/test";

const EXTENSION = fileURLToPath(new URL("../dist/chromium", import.meta.url));

const MISSING = "missing0000";

/** A tiny YouTube: one playlist to read, and imports that lose the video `MISSING`. */
function answer(request: Request): object {
  const body = request.postDataJSON() as {
    browseId?: string;
    actions?: { addedVideoId: string }[];
  };
  // Every request must be signed the way YouTube expects.
  if (!/^SAPISIDHASH \d+_[0-9a-f]{40}$/.test(request.headers().authorization ?? "")) return {};
  if (request.url().includes("playlist/create")) return { playlistId: "PLnew" };
  if (request.url().includes("edit_playlist")) {
    return {
      status: "STATUS_SUCCEEDED",
      playlistEditResults: (body.actions ?? [])
        .map((action) => action.addedVideoId)
        .filter((videoId) => videoId !== MISSING)
        .map((videoId) => ({ playlistEditVideoAddedResultData: { videoId } })),
    };
  }
  if (body.browseId === "FEplaylist_aggregation") {
    const title = { content: "Road trip" };
    const card = { contentId: "PL1", metadata: { lockupMetadataViewModel: { title } } };
    return { contents: { itemSectionRenderer: { contents: [{ lockupViewModel: card }] } } };
  }
  return {
    metadata: { playlistMetadataRenderer: { title: "Road trip" } },
    contents: {
      playlistVideoListRenderer: {
        contents: ["present0000", MISSING].map((videoId) => ({
          playlistVideoRenderer: {
            videoId,
            isPlayable: true,
            title: { simpleText: `Video ${videoId}` },
          },
        })),
      },
    },
  };
}

/** The built extension in a real Chromium. YouTube is a stub, so tests need no network or account. */
const test = base.extend<{ context: BrowserContext; worker: Worker }>({
  // oxlint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    await context.route(/^https?:/, (route) => {
      const request = route.request();
      if (request.url().includes("/youtubei/v1/")) return route.fulfill({ json: answer(request) });
      const loggedIn = request.url().includes("signed-in");
      const config = { LOGGED_IN: loggedIn, INNERTUBE_CONTEXT: { client: {} } };
      return route.fulfill({
        contentType: "text/html",
        body: `<script>
          document.cookie = "SAPISID=stub; path=/";
          ytcfg = { get: (key) => (${JSON.stringify(config)})[key] };
        </script>`,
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

test("exports a playlist, then imports the file while the popup is closed", async ({
  context,
  worker,
}) => {
  const page = await context.newPage();
  await page.goto("https://www.youtube.com/?signed-in");
  let popup = await openPopup(context, worker, page);

  await popup.getByRole("tab", { name: "Export" }).click();
  await popup.getByRole("combobox").click();
  await popup.getByRole("option", { name: "Road trip" }).click();
  const download = popup.waitForEvent("download");
  await popup.getByRole("button", { name: "Export 2 videos" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Road trip.playlist.json");

  await popup.getByRole("tab", { name: "Import" }).click();
  await popup.locator("input[type=file]").setInputFiles(await file.path());
  // The account still has the exported playlist, so the import needs another name.
  await expect(popup.getByRole("button", { name: "Nothing new to add" })).toBeDisabled();
  await popup.getByLabel("Title").fill("Coast");
  await popup.getByRole("button", { name: "Import 2 videos" }).click();
  await expect(popup.getByRole("heading", { name: /Coast/ })).toBeVisible();
  await popup.close();

  popup = await openPopup(context, worker, page);
  await expect(popup.getByText("1 video added, private playlist.")).toBeVisible();
  await expect(popup.getByText("1 video skipped")).toBeVisible();

  // Under the old name, only a video the playlist doesn't have is added to it.
  await popup.getByRole("button", { name: "Import another" }).click();
  const contents = JSON.parse(await readFile(await file.path(), "utf8"));
  const { videos } = contents;
  videos.push({ ...videos[0], id: "brandnew000", title: "Brand new" });
  await popup.locator("input[type=file]").setInputFiles({
    name: "Road trip.playlist.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(contents)),
  });
  await expect(popup.getByText("2 videos already in this playlist")).toBeVisible();
  const edit = page.waitForRequest(/edit_playlist/);
  await popup.getByRole("button", { name: "Add 1 new video" }).click();
  expect((await edit).postDataJSON()).toMatchObject({
    playlistId: "PL1",
    actions: [{ addedVideoId: "brandnew000" }],
  });
  await expect(popup.getByText("Added to “Road trip”")).toBeVisible();
});
