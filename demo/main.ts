import { PlaylistFile } from "../src/core/PlaylistFile.ts";
import { saveTextFile } from "../src/core/save-file.ts";
import type { SessionState } from "../src/core/ports.ts";
import { PopupApp, type PopupOptions } from "../src/popup/PopupApp.ts";
import { createButton, createElement } from "../src/popup/components/dom.ts";
import { DemoLibrary, type ImportOutcome } from "./DemoLibrary.ts";
import { DemoArchive } from "./DemoArchive.ts";
import { DemoSearch } from "./DemoSearch.ts";

const $ = <E extends HTMLElement>(selector: string): E => {
  const element = document.querySelector<E>(selector);
  if (!element) throw new Error(`Demo markup is missing ${selector}`);
  return element;
};

const YOUTUBE_PAGE = "youtube.com/playlist?list=road-trip";

const controls = $<HTMLFormElement>("#controls");
const icon = $<HTMLButtonElement>("#extension-icon");
const popup = $("#popup");
const page = $("#page");
const address = $("[data-testid=address]");
const library = new DemoLibrary();

const setting = (name: string): string => new FormData(controls).get(name) as string;
const session = () => setting("session") as SessionState;

// --- Popup -----------------------------------------------------------------

function closePopup(): void {
  popup.hidden = true;
  popup.replaceChildren();
  icon.setAttribute("aria-expanded", "false");
}

/** Like in a browser, every opening starts afresh. */
async function openPopup(extra: Partial<PopupOptions> = {}): Promise<PopupApp> {
  const app = new PopupApp(
    {
      session: { getState: () => Promise.resolve(session()) },
      library,
      importer: library,
      videoSearch: new DemoSearch(),
      videoArchive: new DemoArchive(),
      saveFile: saveTextFile,
      openSignIn: () => {
        closePopup();
        showSignInPage();
      },
      openUrl: (url) => {
        // Look-up sites are real, so they open for real.
        if (!url.startsWith("https://www.youtube.com/")) {
          window.open(url, "_blank", "noopener");
          return;
        }
        closePopup();
        showYouTubePage(url.replace("https://www.", ""));
      },
      // The demo's videos don't exist, so it shows placeholders.
      thumbnailUrl: () => null,
    },
    { importEntry: setting("importEntry") as PopupOptions["importEntry"] & string, ...extra },
  );
  popup.replaceChildren(app.element);
  popup.hidden = false;
  icon.setAttribute("aria-expanded", "true");
  await app.start();
  return app;
}

icon.addEventListener("click", () => {
  if (popup.hidden) void openPopup();
  else closePopup();
});

// --- Mock pages --------------------------------------------------------------

function showYouTubePage(url = YOUTUBE_PAGE): void {
  address.textContent = url;
  page.replaceChildren(
    createElement("div", { className: "skeleton-cover" }),
    createElement(
      "div",
      { className: "skeleton-rows" },
      Array.from({ length: 6 }, () => createElement("div", { className: "skeleton-row" })),
    ),
  );
}

function showSignInPage(): void {
  address.textContent = "accounts.google.com/ServiceLogin?service=youtube&continue=…";
  page.replaceChildren(
    createElement("div", { className: "page-message" }, [
      createElement("h2", { text: "Google's sign-in page opens here" }),
      createElement("p", { text: `Afterwards, Google returns you to ${YOUTUBE_PAGE}` }),
      createButton("Pretend to sign in", "secondary", () => {
        $<HTMLInputElement>('[name="session"][value="signed-in"]').checked = true;
        applySession();
        void openPopup();
      }),
    ]),
  );
}

function applySession(): void {
  closePopup();
  const elsewhere = session() === "elsewhere";
  icon.disabled = elsewhere;
  icon.title = elsewhere ? "Only active on YouTube" : "Playlist Transfer";
  if (!elsewhere) {
    showYouTubePage();
    return;
  }
  address.textContent = "example.com";
  page.replaceChildren(
    createElement("div", { className: "page-message" }, [
      createElement("h2", { text: "Any other website" }),
      createElement("p", { text: "The extension icon is greyed out and does nothing." }),
    ]),
  );
}

// --- Controls ----------------------------------------------------------------

controls.addEventListener("submit", (event) => event.preventDefault());
controls.addEventListener("change", (event) => {
  switch ((event.target as HTMLInputElement).name) {
    case "session":
      applySession();
      if (session() !== "elsewhere") void openPopup();
      break;
    case "importEntry":
      void openPopup();
      break;
    case "outcome":
      library.outcome = setting("outcome") as ImportOutcome;
      break;
    case "theme":
      document.documentElement.style.colorScheme = setting("theme");
  }
});

const SAMPLE = new PlaylistFile({
  title: "Rainy Sunday",
  description: "From my old account.",
  privacy: "private",
  videos: [
    ["Kettle Song", "Hollis Grey", 201],
    ["Umbrella Weather", "Mira Vale", 243],
    ["Slippers", "Low Tide Radio", 176],
    ["The Long Way to the Bakery", "Ana Petrova Trio", 318],
    ["Window Seat", "Kestrel Avenue", 229],
    ["Soup", "Tomas Orr", 164],
  ].map(([title, channel, seconds], index) => ({
    id: `sample0000${index}`,
    title: String(title),
    channel: String(channel),
    durationSeconds: Number(seconds),
  })),
});

/** Named like a playlist in the demo account, which already has its first three videos. */
const SAME_NAME = new PlaylistFile({
  ...SAMPLE.draft,
  title: "Road trip 2026",
  videos: [
    ["demo0000001", "Harbour Lights", "Mira Vale", 224],
    ["demo0000002", "Six Lanes to the Sea", "The Late Ferries", 251],
    ["demo0000003", "Paper Suns", "Kestrel Avenue", 198],
  ]
    .map(([id, title, channel, seconds]) => ({
      id: String(id),
      title: String(title),
      channel: String(channel),
      durationSeconds: Number(seconds),
    }))
    .concat(SAMPLE.draft.videos.slice(0, 4).map((video) => ({ ...video, durationSeconds: 200 }))),
});

const FILES: Record<string, () => File> = {
  sameName: () => new File([SAME_NAME.serialize()], SAME_NAME.fileName),
  sample: () => new File([SAMPLE.serialize()], SAMPLE.fileName),
  broken: () => new File(["not a playlist"], "holiday-photos.json"),
};

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-file]")) {
  button.addEventListener("click", () => {
    const createFile = FILES[button.dataset.file ?? ""];
    if (!createFile) return;
    $<HTMLInputElement>('[name="session"][value="signed-in"]').checked = true;
    applySession();
    void openPopup().then((app) => app.openFile(createFile()));
  });
}

/** What Road trip's lost videos were, as an export from before they went missing would say. */
const DEMO_PLAYLIST_DETAILS = {
  title: "Road trip 2026",
  description: "Sofia to the coast, windows down.",
  privacy: "unlisted" as const,
};

const LOST_TITLES: [string, string, number][] = [
  ["Night Drive", "The Late Ferries", 242],
  ["Salt in the Vents", "Low Tide Radio", 198],
];

/** Opens Road trip and recovers its lost videos from the file `createFile` makes of them. */
async function recover(createFile: (lost: string[]) => File): Promise<void> {
  const roadTrip = await library.get("road-trip");
  const lost = roadTrip.videos.filter(({ available }) => !available).map(({ id }) => id);
  $<HTMLInputElement>('[name="session"][value="signed-in"]').checked = true;
  applySession();
  const app = await openPopup({ initialPlaylist: "road-trip" });
  // The popup loads the playlist on its own: wait for it, like a user would.
  while (!popup.querySelector(".is-unavailable")) await new Promise((r) => setTimeout(r, 50));
  await app.recoverFrom(createFile(lost));
}

$("#recover").addEventListener("click", () => {
  void recover((lost) => {
    const older = new PlaylistFile({
      ...DEMO_PLAYLIST_DETAILS,
      videos: lost.map((id, index) => {
        const [title, channel, durationSeconds] = LOST_TITLES[index % LOST_TITLES.length]!;
        return { id, title, channel, durationSeconds };
      }),
    });
    return new File([older.serialize(new Date("2026-05-03T12:00:00Z"))], older.fileName);
  });
});

/** A Google Takeout watch history, in Bulgarian: the popup reads it whatever the language. */
$("#recover-history").addEventListener("click", () => {
  void recover((lost) => {
    const history = lost.map((id, index) => {
      const [title, channel] = LOST_TITLES[index % LOST_TITLES.length]!;
      return {
        header: "YouTube",
        title: `Изгледахте ${title}`,
        titleUrl: `https://www.youtube.com/watch?v=${id}`,
        subtitles: [{ name: channel }],
        time: `2026-0${index + 3}-11T19:20:00.000Z`,
      };
    });
    history.push({
      header: "YouTube",
      title: "Изгледахте Harbour Lights",
      titleUrl: "https://www.youtube.com/watch?v=demo0000001",
      subtitles: [{ name: "Mira Vale" }],
      time: "2026-02-01T08:00:00.000Z",
    });
    return new File([JSON.stringify(history)], "watch-history.json");
  });
});

applySession();
if (session() !== "elsewhere") void openPopup();
