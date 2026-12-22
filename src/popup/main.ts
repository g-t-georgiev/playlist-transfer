import { saveTextFile } from "../core/save-file.ts";
import { BackgroundImporter } from "../import/BackgroundImporter.ts";
import { ImportStore } from "../import/ImportStore.ts";
import { TabSession } from "../youtube/TabSession.ts";
import { TabClient } from "../youtube/YouTubeClient.ts";
import { YouTubeLibrary } from "../youtube/YouTubeLibrary.ts";
import { PopupApp } from "./PopupApp.ts";

/**
 * Firefox closes the popup as soon as a file picker opens (bugzil.la/1292701), so
 * there the import runs in a tab: this same page, given the YouTube tab's ID.
 */
const params = new URLSearchParams(location.search);
const youTubeTabId = params.has("tab") ? Number(params.get("tab")) : null;
const isFirefox = location.protocol === "moz-extension:";

const findTab = async (): Promise<chrome.tabs.Tab | undefined> =>
  youTubeTabId === null
    ? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
    : chrome.tabs.get(youTubeTabId).catch(() => undefined);

async function openImportTab(): Promise<void> {
  const tab = await findTab();
  await chrome.tabs.create({ url: chrome.runtime.getURL(`popup.html?tab=${tab?.id}`) });
  close();
}

const findTabId = async () => (await findTab())?.id;

const session = new TabSession(findTab);

const app = new PopupApp(
  {
    session,
    library: new YouTubeLibrary(new TabClient(findTabId)),
    importer: new BackgroundImporter(new ImportStore(), findTabId),
    saveFile: saveTextFile,
    openSignIn: () => void session.openSignIn().then(() => close()),
    openPlaylist: (url) => void chrome.tabs.create({ url }),
    thumbnailUrl: ({ id }) => `https://i.ytimg.com/vi/${id}/default.jpg`,
  },
  {
    initialTab: youTubeTabId === null ? "export" : "import",
    ...(isFirefox && youTubeTabId === null && { openImportTab: () => void openImportTab() }),
  },
);

if (youTubeTabId !== null) document.body.classList.add("popup-page-tab");
document.body.append(app.element);
void app.start();
