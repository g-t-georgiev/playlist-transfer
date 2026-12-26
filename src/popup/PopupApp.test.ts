import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { PlaylistFile } from "../core/PlaylistFile.ts";
import type { Importer, ImportState, PopupPorts, SessionState } from "../core/ports.ts";
import { PopupApp, type PopupOptions } from "./PopupApp.ts";

const video = (id: string, title: string) => ({ id, title, channel: "Mira", durationSeconds: 60 });

const playlist = {
  title: "Road trip",
  description: "Windows down",
  privacy: "unlisted" as const,
  videos: [
    { ...video("aaaaaaaaaa1", "Harbour"), available: true },
    { ...video("aaaaaaaaaa2", "Lighthouse"), available: true },
    { ...video("aaaaaaaaaa3", "Private video"), available: false },
  ],
};

/** The playlist's videos as a file from before one of them went private. */
const exported = playlist.videos.map(({ id, title, channel, durationSeconds }) => ({
  id,
  title,
  channel,
  durationSeconds,
}));

const file = (contents?: string, name = "Road trip.playlist.json") =>
  new File([contents ?? new PlaylistFile({ ...playlist, videos: exported }).serialize()], name);

function setUp(
  options: PopupOptions = {},
  state: SessionState = "signed-in",
  ongoing: ImportState | null = null,
) {
  let notify: (state: ImportState) => void = () => {};
  const start = vi.fn<Importer["start"]>(() => Promise.resolve());
  const dismiss = vi.fn<Importer["dismiss"]>(() => Promise.resolve());
  const saveFile = vi.fn<PopupPorts["saveFile"]>();
  const openSignIn = vi.fn<PopupPorts["openSignIn"]>();
  const openUrl = vi.fn<PopupPorts["openUrl"]>();
  const list = vi.fn<PopupPorts["library"]["list"]>(() =>
    Promise.resolve([
      { id: "1", title: "Road trip", videoCount: 3, savedFrom: null, canAdd: true },
      { id: "2", title: "Sourdough", videoCount: 5, savedFrom: "Crumb & Crust", canAdd: false },
    ]),
  );
  const get = vi.fn<PopupPorts["library"]["get"]>(() => Promise.resolve(playlist));
  const search = vi.fn<PopupPorts["videoSearch"]["search"]>(() => Promise.resolve([]));
  const archive = {
    allowed: true,
    allow: vi.fn<PopupPorts["videoArchive"]["allow"]>(() => Promise.resolve(true)),
    find: vi.fn<PopupPorts["videoArchive"]["find"]>(() => Promise.resolve(null)),
  };
  const app = new PopupApp(
    {
      session: { getState: () => Promise.resolve(state) },
      library: { list, get },
      importer: {
        start,
        dismiss,
        current: () => Promise.resolve(ongoing),
        onChange: (listener) => {
          notify = listener;
        },
      },
      videoSearch: { search },
      videoArchive: archive,
      saveFile,
      openSignIn,
      openUrl,
      thumbnailUrl: () => null,
    },
    options,
  );
  document.body.replaceChildren(app.element);
  return {
    app,
    list,
    get,
    start,
    dismiss,
    saveFile,
    openSignIn,
    openUrl,
    search,
    archive,
    notify: (next: ImportState) => notify(next),
  };
}

const find = <E extends HTMLElement>(selector: string): E => {
  const element = document.querySelector<E>(selector);
  if (!element) throw new Error(`Not found: ${selector}`);
  return element;
};
const button = (text: string): HTMLButtonElement => {
  const match = [...document.querySelectorAll("button")].find((b) => b.textContent === text);
  if (!match) throw new Error(`No button "${text}"`);
  return match;
};
const visiblePanel = () => find('[role="tabpanel"]:not([hidden])');
const selectedTab = () => find('[role="tab"][aria-selected="true"]').textContent;
const pick = async (title: string) => {
  find('[role="combobox"]').click();
  [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    .find((option) => option.textContent?.includes(title))
    ?.click();
  await vi.waitFor(() => find(".pt-videos"));
};

const titleField = () => find<HTMLInputElement>(".pt-form input[required]");
const setTitle = (title: string) => {
  titleField().value = title;
  titleField().dispatchEvent(new Event("input"));
};
const notice = () => find(".pt-warning");

beforeEach(() => document.body.replaceChildren());

test("signed out: offers Google's sign-in instead of the tabs", async () => {
  const { app, openSignIn } = setUp({}, "signed-out");
  await app.start();
  expect(document.querySelector('[role="tab"]')).toBeNull();
  expect(document.querySelector('input[type="password"]')).toBeNull();
  button("Continue to sign in").click();
  expect(openSignIn).toHaveBeenCalledOnce();
});

describe("export", () => {
  test("the button waits for a playlist, then exports ticked videos and keeps lost ones by ID", async () => {
    const { app, saveFile } = setUp();
    await app.start();
    expect(find<HTMLButtonElement>(".pt-footer button").disabled).toBe(true);

    await pick("Road trip");
    expect(button("Export 2 videos").disabled).toBe(false);
    find(".pt-video input").click();
    button("Export 1 video").click();

    const [name, contents] = saveFile.mock.calls[0]!;
    expect(name).toBe("Road trip.playlist.json");
    const { draft } = PlaylistFile.parse(contents);
    expect(draft).toMatchObject({ title: "Road trip", privacy: "unlisted" });
    expect(draft.videos.map(({ title, available }) => [title, available])).toEqual([
      ["Lighthouse", true],
      ["Private video", false],
    ]);
    expect(find(".pt-notice").textContent).toContain("1 video deleted or private kept by ID");
  });

  test("an earlier export recovers what a lost video was, and the next export keeps it", async () => {
    const { app, saveFile } = setUp();
    await app.start();
    await pick("Road trip");
    const older = new PlaylistFile({
      ...playlist,
      videos: [{ ...video("aaaaaaaaaa3", "Night Drive"), available: true }],
    }).serialize(new Date("2026-05-03T12:00:00Z"));

    await app.recoverFrom(file(older, "old.playlist.json"));
    expect(find(".pt-notice").textContent).toBe("Recovered 1 of 1 from old.playlist.json");
    const row = find(".pt-video.is-unavailable");
    expect(row.querySelector(".pt-video-title")?.textContent).toBe("Night Drive");
    expect(row.textContent).toContain("ID aaaaaaaaaa3 · seen May 3, 2026");
    expect(document.querySelector<HTMLElement>("button:not([hidden])")?.textContent).not.toBe(
      "Recover titles",
    );

    button("Export 2 videos").click();
    const { draft } = PlaylistFile.parse(saveFile.mock.calls[0]![1]);
    expect(draft.videos[2]).toMatchObject({
      id: "aaaaaaaaaa3",
      available: false,
      lastKnown: { title: "Night Drive", seenAt: "2026-05-03T12:00:00.000Z" },
    });
  });

  /** Opens Road trip and recovers its private video's title from an older export. */
  async function recovered(app: PopupApp): Promise<void> {
    await app.start();
    await pick("Road trip");
    const older = new PlaylistFile({
      ...playlist,
      videos: [{ ...video("aaaaaaaaaa3", "Night Drive"), available: true }],
    }).serialize(new Date("2026-05-03T12:00:00Z"));
    await app.recoverFrom(file(older, "old.playlist.json"));
  }

  test("a recovered video can be swapped for another upload, and the swap undone", async () => {
    const { app, search, saveFile } = setUp();
    search.mockResolvedValue([
      video("aaaaaaaaaa1", "Harbour"),
      video("cccccccccc1", "Night Drive (Remastered)"),
      video("cccccccccc2", "Night Drive, live"),
    ]);
    await recovered(app);

    button("Find replacement").click();
    await vi.waitFor(() =>
      expect(document.querySelector('[aria-label="Use Night Drive (Remastered)"]')).not.toBeNull(),
    );
    expect(search).toHaveBeenCalledWith("Night Drive Mira");
    // Videos already in the playlist aren't offered.
    expect(document.querySelector('[aria-label="Use Harbour"]')).toBeNull();

    find('[aria-label="Use Night Drive (Remastered)"]').click();
    expect(document.querySelector(".is-unavailable")).toBeNull();
    expect(find(".pt-videos-unavailable").hidden).toBe(true);
    expect(find(".is-replacement").textContent).toContain("Replaces Night Drive");

    button("Export 3 videos").click();
    const { draft } = PlaylistFile.parse(saveFile.mock.calls[0]![1]);
    expect(draft.videos.map(({ id }) => id)).toEqual(["aaaaaaaaaa1", "aaaaaaaaaa2", "cccccccccc1"]);

    find('[aria-label="Undo replacing Night Drive"]').click();
    expect(find(".pt-video.is-unavailable .pt-video-title").textContent).toBe("Night Drive");
    expect(find(".pt-videos-unavailable").hidden).toBe(false);
  });

  test("a search that fails or finds nothing says so", async () => {
    const { app, search, openUrl } = setUp();
    search.mockRejectedValueOnce(new Error("YouTube is busy right now."));
    await recovered(app);

    button("Find replacement").click();
    await vi.waitFor(() =>
      expect(find(".pt-replacements").textContent).toContain("YouTube is busy"),
    );
    button("Find replacement").click();
    expect(document.querySelector(".pt-replacements")).toBeNull();

    button("Find replacement").click();
    await vi.waitFor(() =>
      expect(find(".pt-replacements").textContent).toContain("Nothing new found."),
    );
    button("More on YouTube").click();
    expect(openUrl).toHaveBeenCalledWith(
      "https://www.youtube.com/results?search_query=Night%20Drive%20Mira",
    );
  });

  test("a file that doesn't know the lost videos says so", async () => {
    const { app } = setUp();
    await app.start();
    await pick("Road trip");
    const other = new PlaylistFile({ ...playlist, videos: [video("bbbbbbbbbb1", "Other")] });
    await app.recoverFrom(file(other.serialize()));
    expect(find(".pt-notice").textContent).toMatch(/doesn't say what the missing videos were/);
    expect(button("Recover titles").hidden).toBe(false);
  });

  test("where the popup can't survive a file picker, recovering opens a tab on the playlist", async () => {
    const openRecoverTab = vi.fn();
    const { app } = setUp({ openRecoverTab });
    await app.start();
    await pick("Road trip");
    button("Recover titles").click();
    expect(openRecoverTab).toHaveBeenCalledWith("1");
  });

  test("a watch history from Google Takeout recovers titles too", async () => {
    const { app } = setUp();
    await app.start();
    await pick("Road trip");
    const history = ["aaaaaaaaaa3", "aaaaaaaaaa1", "aaaaaaaaaa2"].map((id, index) => ({
      header: "YouTube",
      title: `Watched ${["Night Drive", "Harbour", "Lighthouse"][index]}`,
      titleUrl: `https://www.youtube.com/watch?v=${id}`,
      subtitles: [{ name: "Mira" }],
      time: "2026-05-03T12:00:00.000Z",
    }));
    await app.recoverFrom(file(JSON.stringify(history), "watch-history.json"));
    expect(find(".pt-notice").textContent).toBe("Recovered 1 of 1 from watch-history.json");
    expect(find(".pt-video.is-unavailable .pt-video-title").textContent).toBe("Night Drive");
  });

  test("Look up online fills in what the Wayback Machine knows", async () => {
    const { app, archive } = setUp();
    archive.find.mockResolvedValue({
      title: "Night Drive",
      channel: "Mira",
      durationSeconds: 60,
      seenAt: "2025-01-01T00:00:00.000Z",
    });
    await app.start();
    await pick("Road trip");

    button("Look up online").click();
    await vi.waitFor(() =>
      expect(find(".pt-notice").textContent).toBe("Found 1 of 1 in the Wayback Machine"),
    );
    expect(archive.find).toHaveBeenCalledWith("aaaaaaaaaa3");
    expect(find(".pt-video.is-unavailable .pt-video-title").textContent).toBe("Night Drive");
    expect(button("Look up online").hidden).toBe(true);
  });

  test("Look up online says when it finds nothing, or can't ask", async () => {
    const { app, archive } = setUp();
    await app.start();
    await pick("Road trip");

    button("Look up online").click();
    await vi.waitFor(() => expect(find(".pt-notice").textContent).toMatch(/no copy/));

    archive.find.mockRejectedValueOnce(new Error("The Wayback Machine didn't answer."));
    button("Look up online").click();
    await vi.waitFor(() => expect(find(".pt-notice").textContent).toMatch(/didn't answer/));

    archive.allow.mockResolvedValueOnce(false);
    button("Look up online").click();
    await vi.waitFor(() => expect(find(".pt-notice").textContent).toMatch(/without access/));
  });

  test("where the popup can't ask for access, looking up opens a tab on the playlist", async () => {
    const openRecoverTab = vi.fn();
    const { app, archive } = setUp({ openRecoverTab });
    archive.allowed = false;
    await app.start();
    await pick("Road trip");
    button("Look up online").click();
    expect(openRecoverTab).toHaveBeenCalledWith("1");
    expect(archive.allow).not.toHaveBeenCalled();
  });

  test("a tab opened to recover titles starts on that playlist", async () => {
    const { app, get } = setUp({ initialPlaylist: "1" });
    await app.start();
    await vi.waitFor(() => find(".pt-video.is-unavailable"));
    expect(get).toHaveBeenCalledWith("1", expect.any(Function));
  });

  test("select all only touches the videos a filter shows", async () => {
    const { app } = setUp();
    await app.start();
    await pick("Road trip");
    const search = find<HTMLInputElement>(".pt-videos-search");
    search.value = "light";
    search.dispatchEvent(new Event("input"));
    find(".pt-select-all input").click();
    expect(button("Export 1 video").disabled).toBe(false);
  });

  test("a deleted or private video shows its ID and where to look it up", async () => {
    const { app, openUrl } = setUp();
    await app.start();
    await pick("Road trip");
    const row = find(".pt-video.is-unavailable");
    expect(row.querySelector("input")).toBeNull();
    expect(find(".pt-video-id").textContent).toBe("aaaaaaaaaa3");

    button("Wayback Machine").click();
    expect(openUrl).toHaveBeenCalledWith(
      "https://web.archive.org/web/*/https://www.youtube.com/watch?v=aaaaaaaaaa3",
    );
    button("Google").click();
    expect(openUrl).toHaveBeenLastCalledWith("https://www.google.com/search?q=%22aaaaaaaaaa3%22");

    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    button("Copy ID").click();
    expect(writeText).toHaveBeenCalledWith("aaaaaaaaaa3");
    await vi.waitFor(() => button("Copied"));
  });

  test("where the clipboard is refused, Copy ID leaves the ID selected", async () => {
    const { app } = setUp();
    await app.start();
    await pick("Road trip");
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("Not allowed"));
    document.execCommand = vi.fn(() => false);
    button("Copy ID").click();
    await vi.waitFor(() => button("ID selected"));
    expect(getSelection()?.toString()).toBe("aaaaaaaaaa3");
  });

  test("the list can show only the deleted and private videos", async () => {
    const { app } = setUp();
    await app.start();
    await pick("Road trip");
    const shown = () =>
      [...document.querySelectorAll<HTMLElement>(".pt-videos-list li")].filter((row) => !row.hidden)
        .length;
    expect(find(".pt-videos-unavailable").textContent).toContain("1 video deleted or private");
    expect(shown()).toBe(3);

    button("Show only these").click();
    expect(shown()).toBe(1);
    expect(button("Export 2 videos").disabled).toBe(false);
    button("Show all").click();
    expect(shown()).toBe(3);
  });
});

describe("import", () => {
  test("a file's deleted and private videos show their IDs but aren't imported", async () => {
    const { app } = setUp();
    await app.start();
    await app.openFile(file(new PlaylistFile(playlist).serialize()));
    expect(find(".pt-video-id").textContent).toBe("aaaaaaaaaa3");
    setTitle("Coast");
    await vi.waitFor(() => button("Import 2 videos"));
  });

  test("starts with the playlist as edited, then shows how it went", async () => {
    const { app, start, notify, dismiss } = setUp();
    await app.start();
    await app.openFile(file());
    expect(selectedTab()).toBe("Import");

    expect(titleField().value).toBe("Road trip");
    setTitle("Coast");
    await vi.waitFor(() => button("Import 3 videos"));
    find<HTMLInputElement>('.pt-form [value="private"]').click();
    find(".pt-form .pt-video input").click();
    button("Import 2 videos").click();
    expect(start.mock.calls[0]![0]).toMatchObject({
      draft: {
        title: "Coast",
        description: "Windows down",
        privacy: "private",
        videos: [{ title: "Lighthouse" }, { title: "Private video" }],
      },
      addTo: null,
    });

    const subject = { title: "Coast", privacy: "private", isExisting: false } as const;
    notify({ ...subject, status: "running", total: 2, done: 1 });
    expect(visiblePanel().textContent).toContain("1 of 2 videos");
    const skipped = [video("aaaaaaaaaa3", "Private video")];
    notify({ ...subject, status: "done", result: { url: "https://x", added: 1, skipped } });
    expect(visiblePanel().textContent).toContain("1 video added, private playlist");
    expect(visiblePanel().textContent).toContain("1 video skipped");
    button("Import another").click();
    expect(dismiss).toHaveBeenCalledOnce();
  });

  test("an import that can't start keeps the edits", async () => {
    const { app, start } = setUp();
    start.mockRejectedValueOnce(new Error("Another import is still running"));
    await app.start();
    await app.openFile(file());
    setTitle("Coast");
    await vi.waitFor(() => button("Import 3 videos"));
    button("Import 3 videos").click();
    await vi.waitFor(() =>
      expect(visiblePanel().textContent).toContain("Another import is still running"),
    );
    expect(titleField().value).toBe("Coast");
  });

  test("reopening the popup picks up an import that stopped early", async () => {
    const { app } = setUp({}, "signed-in", {
      status: "done",
      title: "Coast",
      privacy: "private",
      isExisting: false,
      result: {
        url: "https://x",
        added: 50,
        skipped: [],
        stopped: { reason: "YouTube is busy.", missing: 70 },
      },
    });
    await app.start();
    expect(selectedTab()).toBe("Import");
    expect(visiblePanel().textContent).toContain(
      "50 videos added, 70 still missing. YouTube is busy.",
    );
  });

  test("a broken file explains itself", async () => {
    const { app } = setUp();
    await app.start();
    await app.openFile(file("nope"));
    expect(visiblePanel().textContent).toContain("isn't a playlist export");
  });

  test("the tab shows a start screen by default", async () => {
    const { app } = setUp();
    await app.start();
    button("Import").click();
    expect(selectedTab()).toBe("Import");
  });

  test("in picker mode the tab opens the file picker and stays on Export", async () => {
    const { app } = setUp({ importEntry: "picker" });
    await app.start();
    const click = vi.spyOn(find<HTMLInputElement>('input[aria-label="Playlist file"]'), "click");
    button("Import").click();
    expect(click).toHaveBeenCalledOnce();
    expect(selectedTab()).toBe("Export");
  });

  test("where the popup can't survive a file picker, choosing a file opens a tab", async () => {
    const openImportTab = vi.fn<() => void>();
    const { app } = setUp({ openImportTab });
    await app.start();
    button("Import").click();
    button("Choose file").click();
    expect(openImportTab).toHaveBeenCalledOnce();
  });
});

describe("import with the name of an existing playlist", () => {
  const extended = () =>
    file(
      new PlaylistFile({
        ...playlist,
        description: "From the file",
        privacy: "private",
        videos: [...exported, video("aaaaaaaaaa4", "New one")],
      }).serialize(),
    );
  const description = () => find<HTMLTextAreaElement>(".pt-form textarea");

  test("adds only the videos it doesn't have, and keeps its details", async () => {
    const { app, start } = setUp();
    await app.start();
    await app.openFile(extended());
    await vi.waitFor(() => button("Add 1 new video"));

    expect(notice().textContent).toContain("You already have a playlist called “Road trip”");
    expect(find(".pt-repeated").textContent).toContain("3 videos already in this playlist");
    expect(description().value).toBe("Windows down");
    expect(description().disabled).toBe(true);
    expect(find<HTMLFieldSetElement>(".pt-form fieldset").disabled).toBe(true);

    button("Add 1 new video").click();
    expect(start.mock.calls[0]![0]).toMatchObject({
      // The file's details, in case this fails and the user renames it.
      draft: { description: "From the file", privacy: "private", videos: [{ title: "New one" }] },
      addTo: "1",
    });
  });

  test("another title turns it back into a new playlist", async () => {
    const { app } = setUp();
    await app.start();
    await app.openFile(extended());
    await vi.waitFor(() => button("Add 1 new video"));
    setTitle("Road trip 2");
    expect(button("Import 4 videos").disabled).toBe(false);
    expect(notice().hidden).toBe(true);
    expect(find(".pt-repeated").hidden).toBe(true);
    expect(description().value).toBe("From the file");
    expect(description().disabled).toBe(false);
  });

  test("has nothing to do when every video is there already", async () => {
    const { app } = setUp();
    await app.start();
    await app.openFile(file());
    await vi.waitFor(() => button("Nothing new to add"));
    expect(button("Nothing new to add").disabled).toBe(true);
  });

  test("ignores playlists the user can't add to", async () => {
    const { app } = setUp();
    await app.start();
    await app.openFile(file());
    setTitle("Sourdough");
    await vi.waitFor(() => button("Import 3 videos"));
    expect(notice().hidden).toBe(true);
  });

  test("lets the user choose between playlists that share the name", async () => {
    const { app, list, get, start } = setUp();
    const summary = { title: "Road trip", videoCount: 1, savedFrom: null, canAdd: true };
    list.mockResolvedValue([
      { ...summary, id: "1" },
      { ...summary, id: "9" },
    ]);
    get.mockImplementation((id) =>
      Promise.resolve(id === "9" ? { ...playlist, videos: [] } : playlist),
    );
    await app.start();
    await app.openFile(file());
    await vi.waitFor(() => button("Nothing new to add"));
    const select = find<HTMLSelectElement>(".pt-warning select");
    select.selectedIndex = 1;
    select.dispatchEvent(new Event("change"));
    await vi.waitFor(() => button("Add 3 new videos"));
    button("Add 3 new videos").click();
    expect(start.mock.calls[0]![0].addTo).toBe("9");
  });

  test("waits when the playlists can't be checked, until a retry works", async () => {
    const { app, list } = setUp();
    await app.start();
    list.mockRejectedValueOnce(new Error("Offline"));
    await app.openFile(extended());
    await vi.waitFor(() => expect(notice().textContent).toContain("Offline"));
    expect(button("Import 4 videos").disabled).toBe(true);
    button("Try again").click();
    await vi.waitFor(() => button("Add 1 new video"));
  });
});
