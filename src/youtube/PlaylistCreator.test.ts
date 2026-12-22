import { expect, test, vi } from "vite-plus/test";
import type { PlaylistDraft } from "../core/playlist.ts";
import { PlaylistCreator } from "./PlaylistCreator.ts";
import { YouTubeError, type YouTubeClient } from "./YouTubeClient.ts";

const draftOf = (...ids: string[]): PlaylistDraft => ({
  title: "Coast",
  description: "",
  privacy: "unlisted",
  videos: ids.map((id) => ({ id, title: id, channel: "", durationSeconds: null })),
});
const manyIds = Array.from({ length: 120 }, (_, index) => `video${index}`);

interface EditBody {
  actions: { addedVideoId: string }[];
}

/** A YouTube that adds everything but `deleted`. */
function setUp(deleted: string[] = []) {
  const request = vi.fn<YouTubeClient["request"]>((endpoint, body) => {
    if (endpoint === "playlist/create") return Promise.resolve({ playlistId: "PL1" });
    const ids = (body as EditBody).actions.map(({ addedVideoId }) => addedVideoId);
    return Promise.resolve({
      status: "STATUS_SUCCEEDED",
      playlistEditResults: ids
        .filter((id) => !deleted.includes(id))
        .map((videoId) => ({ playlistEditVideoAddedResultData: { videoId } })),
    });
  });
  const creator = new PlaylistCreator({ request }, () => Promise.resolve());
  const onProgress = vi.fn(() => Promise.resolve());
  return {
    request,
    onProgress,
    create: (draft: PlaylistDraft) => creator.create(draft, onProgress),
  };
}

test("creates the playlist, then adds the videos in order and in batches", async () => {
  const { request, onProgress, create } = setUp();
  const url = "https://www.youtube.com/playlist?list=PL1";
  expect(await create(draftOf(...manyIds))).toEqual({ url, added: 120, skipped: [] });

  const [first, ...edits] = request.mock.calls;
  expect(first![1]).toMatchObject({ title: "Coast", privacyStatus: "UNLISTED" });
  const sent = edits.map(([, body]) =>
    (body as EditBody).actions.map(({ addedVideoId }) => addedVideoId),
  );
  expect(sent.map((ids) => ids.length)).toEqual([50, 50, 20]);
  expect(sent.flat()).toEqual(manyIds);
  expect(onProgress).toHaveBeenLastCalledWith({ url, done: 120 });
});

test("reports videos YouTube left out, counting repeated ones separately", async () => {
  const { create } = setUp(["gone"]);
  const result = await create(draftOf("a", "gone", "a"));
  expect(result.added).toBe(2);
  expect(result.skipped.map(({ id }) => id)).toEqual(["gone"]);
});

test("retries while YouTube is busy", async () => {
  const { request, create } = setUp();
  request.mockResolvedValueOnce({ playlistId: "PL1" });
  request.mockRejectedValueOnce(new YouTubeError("Busy", { temporary: true }));
  expect((await create(draftOf("a"))).added).toBe(1);
});

test("stops at a lasting error, and says what is missing", async () => {
  const { request, create } = setUp();
  const answer = request.getMockImplementation()!;
  request.mockResolvedValueOnce({ playlistId: "PL1" });
  request.mockImplementationOnce(answer);
  request.mockRejectedValueOnce(new YouTubeError("The YouTube tab was closed."));
  expect(await create(draftOf(...manyIds))).toMatchObject({
    added: 50,
    stopped: { reason: "The YouTube tab was closed.", missing: 70 },
  });
});

test("fails outright when there is no playlist", async () => {
  const { request, create } = setUp();
  request.mockRejectedValueOnce(new YouTubeError("Signed out"));
  await expect(create(draftOf("a"))).rejects.toThrow("Signed out");
});
