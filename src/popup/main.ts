import { saveTextFile } from "../core/save-file.ts";
import { BackgroundImporter } from "../import/BackgroundImporter.ts";
import { ImportStore } from "../import/ImportStore.ts";
import { TabSession } from "../youtube/TabSession.ts";
import { WAYBACK_ORIGIN, WaybackArchive } from "../youtube/WaybackArchive.ts";
import { TabClient } from "../youtube/YouTubeClient.ts";
import { YouTubeLibrary } from "../youtube/YouTubeLibrary.ts";
import { YouTubeSearch } from "../youtube/YouTubeSearch.ts";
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

/** Reopens this page in a tab, for the YouTube tab the popup was opened on. */
async function openInTab(query = ""): Promise<void> {
  const tab = await findTab();
  await chrome.tabs.create({ url: chrome.runtime.getURL(`popup.html?tab=${tab?.id}${query}`) });
  close();
}

/** Set when the tab was opened to recover titles for this playlist. */
const recoverPlaylist = params.get("playlist") ?? undefined;

const findTabId = async () => (await findTab())?.id;

const session = new TabSession(findTab);
const client = new TabClient(findTabId);

/** web.archive.org is an optional permission: the browser asks for it at the first lookup. */
const archiveAccess = { origins: [WAYBACK_ORIGIN] };
const wayback = new WaybackArchive((url) => fetch(url));
const videoArchive = {
  allowed: false,
  allow: async (): Promise<boolean> =>
    (videoArchive.allowed ||= await chrome.permissions.request(archiveAccess)),
  find: (id: string) => wayback.find(id),
};
void chrome.permissions.contains(archiveAccess).then((allowed) => {
  videoArchive.allowed = allowed;
});

const app = new PopupApp(
  {
    session,
    library: new YouTubeLibrary(client),
    importer: new BackgroundImporter(new ImportStore(), findTabId),
    videoSearch: new YouTubeSearch(client),
    videoArchive,
    saveFile: saveTextFile,
    openSignIn: () => void session.openSignIn().then(() => close()),
    openUrl: (url) => void chrome.tabs.create({ url }),
    thumbnailUrl: ({ id }) => `https://i.ytimg.com/vi/${id}/default.jpg`,
  },
  {
    initialTab: youTubeTabId === null || recoverPlaylist !== undefined ? "export" : "import",
    ...(recoverPlaylist !== undefined && { initialPlaylist: recoverPlaylist }),
    ...(isFirefox &&
      youTubeTabId === null && {
        openImportTab: () => void openInTab(),
        openRecoverTab: (id: string) => void openInTab(`&playlist=${encodeURIComponent(id)}`),
      }),
  },
);

if (youTubeTabId !== null) document.body.classList.add("popup-page-tab");
document.body.append(app.element);
void app.start();
