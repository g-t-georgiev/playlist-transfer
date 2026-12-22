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

const file = (contents?: string) =>
  new File(
    [contents ?? new PlaylistFile({ ...playlist, videos: playlist.videos }).serialize()],
    "Road trip.playlist.json",
  );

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
  const app = new PopupApp(
    {
      session: { getState: () => Promise.resolve(state) },
      library: {
        list: () =>
          Promise.resolve([
            { id: "1", title: "Road trip", videoCount: 3, savedFrom: null },
            { id: "2", title: "Sourdough", videoCount: 5, savedFrom: "Crumb & Crust" },
          ]),
        get: () => Promise.resolve(playlist),
      },
      importer: {
        start,
        dismiss,
        current: () => Promise.resolve(ongoing),
        onChange: (listener) => {
          notify = listener;
        },
      },
      saveFile,
      openSignIn,
      openPlaylist: () => {},
      thumbnailUrl: () => null,
    },
    options,
  );
  document.body.replaceChildren(app.element);
  return {
    app,
    start,
    dismiss,
    saveFile,
    openSignIn,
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
  test("the button waits for a playlist, then exports only ticked, available videos", async () => {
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
    expect(draft.videos.map(({ title }) => title)).toEqual(["Lighthouse"]);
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
});

describe("import", () => {
  test("starts with the playlist as edited, then shows how it went", async () => {
    const { app, start, notify, dismiss } = setUp();
    await app.start();
    await app.openFile(file());
    expect(selectedTab()).toBe("Import");

    const title = find<HTMLInputElement>(".pt-form input[required]");
    expect(title.value).toBe("Road trip");
    title.value = "Coast";
    find<HTMLInputElement>('.pt-form [value="private"]').click();
    find(".pt-form .pt-video input").click();
    button("Import 2 videos").click();
    expect(start.mock.calls[0]![0]).toMatchObject({
      title: "Coast",
      description: "Windows down",
      privacy: "private",
      videos: [{ title: "Lighthouse" }, { title: "Private video" }],
    });

    notify({ status: "running", title: "Coast", privacy: "private", total: 2, done: 1 });
    expect(visiblePanel().textContent).toContain("1 of 2 videos");
    const skipped = [video("aaaaaaaaaa3", "Private video")];
    notify({
      status: "done",
      title: "Coast",
      privacy: "private",
      result: { url: "https://x", added: 1, skipped },
    });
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
    find<HTMLInputElement>(".pt-form input[required]").value = "Coast";
    button("Import 3 videos").click();
    await vi.waitFor(() =>
      expect(visiblePanel().textContent).toContain("Another import is still running"),
    );
    expect(find<HTMLInputElement>(".pt-form input[required]").value).toBe("Coast");
  });

  test("reopening the popup picks up an import that stopped early", async () => {
    const { app } = setUp({}, "signed-in", {
      status: "done",
      title: "Coast",
      privacy: "private",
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
    const click = vi.spyOn(find<HTMLInputElement>('input[type="file"]'), "click");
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
