import { describe, expect, test, vi } from "vite-plus/test";
import type { YouTubeClient } from "./YouTubeClient.ts";
import { YouTubeLibrary } from "./YouTubeLibrary.ts";

// Trimmed copies of what YouTube answered in December 2026.

const text = (content: string) => ({ text: { content } });
const badge = (label: string) => ({
  thumbnailViewModel: { overlays: [{ thumbnailBadgeViewModel: { text: label } }] },
});
const channelLink = { commandRuns: [{ webPageType: "WEB_PAGE_TYPE_CHANNEL" }] };

const lockup = (contentType: string, id: string, title: string, label: string, part: object) => ({
  lockupViewModel: {
    contentId: id,
    contentType: `LOCKUP_CONTENT_TYPE_${contentType}`,
    contentImage: badge(label),
    metadata: {
      lockupMetadataViewModel: {
        ...(title && { title: { content: title } }),
        metadata: {
          contentMetadataViewModel: { metadataRows: [{ metadataParts: [part, text("Playlist")] }] },
        },
      },
    },
  },
});

const continuation = (token: string) => ({
  continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token } } },
});
const more = (continuationItems: object[]) => ({
  onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems } }],
});

const ownVideo = (videoId: string, isPlayable = true) => ({
  playlistVideoRenderer: {
    videoId,
    isPlayable,
    title: { runs: [{ text: `Title ${videoId}` }] },
    shortBylineText: { runs: [{ text: "Mira" }] },
    lengthSeconds: "61",
  },
});

const page = (list: object, rest: object) => ({
  contents: { tabs: [{ itemSectionRenderer: { contents: list } }] },
  metadata: { playlistMetadataRenderer: { title: "Road trip", description: "Windows down" } },
  ...rest,
});

const libraryAnswering = (...answers: object[]) => {
  const request = vi.fn<YouTubeClient["request"]>();
  for (const answer of answers) request.mockResolvedValueOnce(answer);
  return { library: new YouTubeLibrary({ request }), request };
};

test("lists the user's playlists and saved ones, without mixes", async () => {
  const { library } = libraryAnswering({
    contents: {
      richGridRenderer: {
        contents: [
          { a: lockup("PLAYLIST", "PLown", "Mine", "1,234 videos", text("Private")) },
          { a: lockup("PLAYLIST", "WL", "Watch later", "No videos", text("Private")) },
          { a: lockup("PLAYLIST", "RDmix", "Mix", "Mix", text("Some artists")) },
          {
            a: lockup("PLAYLIST", "PLsaved", "Bread", "5 videos", {
              text: { content: "Crumb & Crust", ...channelLink },
            }),
          },
        ],
      },
    },
  });
  expect(await library.list()).toEqual([
    { id: "PLown", title: "Mine", videoCount: 1234, savedFrom: null, canAdd: true },
    { id: "WL", title: "Watch later", videoCount: 0, savedFrom: null, canAdd: false },
    { id: "PLsaved", title: "Bread", videoCount: 5, savedFrom: "Crumb & Crust", canAdd: false },
  ]);
});

describe("reads a playlist", () => {
  test("of the user's own, across pages and without YouTube's suggestions", async () => {
    const { library, request } = libraryAnswering(
      page(
        [
          {
            playlistVideoListRenderer: {
              contents: [
                ownVideo("aaaaaaaaaa1"),
                ownVideo("aaaaaaaaaa2", false),
                continuation("p2"),
              ],
            },
          },
          ownVideo("suggestion1"),
        ],
        {
          sidebar: {
            entries: [
              { privacyDropdownItemRenderer: { icon: { iconType: "PRIVACY_PUBLIC" } } },
              {
                privacyDropdownItemRenderer: {
                  icon: { iconType: "PRIVACY_UNLISTED" },
                  isSelected: true,
                },
              },
            ],
          },
        },
      ),
      more([ownVideo("aaaaaaaaaa3")]),
    );
    const onProgress = vi.fn<(loaded: number) => void>();
    const playlist = await library.get("PL1", onProgress);

    expect(playlist).toMatchObject({
      title: "Road trip",
      description: "Windows down",
      privacy: "unlisted",
    });
    expect(playlist.videos.map(({ id, available }) => [id, available])).toEqual([
      ["aaaaaaaaaa1", true],
      ["aaaaaaaaaa2", false],
      ["aaaaaaaaaa3", true],
    ]);
    expect(playlist.videos[0]).toMatchObject({ channel: "Mira", durationSeconds: 61 });
    expect(request).toHaveBeenLastCalledWith("browse", { continuation: "p2" });
    expect(onProgress.mock.calls).toEqual([[2], [3]]);
  });

  test("of someone else, in YouTube's newer format", async () => {
    const { library } = libraryAnswering(
      page(
        [
          lockup("VIDEO", "aaaaaaaaaa1", "Long talk", "2:33:49", text("Lex")),
          lockup("VIDEO", "aaaaaaaaaa2", "", "", text("")),
        ],
        { microformat: { microformatDataRenderer: { unlisted: false } } },
      ),
    );
    const { privacy, videos } = await library.get("PL2");
    expect(privacy).toBe("public");
    expect(videos).toEqual([
      {
        id: "aaaaaaaaaa1",
        title: "Long talk",
        channel: "Lex",
        durationSeconds: 9229,
        available: true,
      },
      expect.objectContaining({ id: "aaaaaaaaaa2", available: false }),
    ]);
  });

  test("and says so when it can't", async () => {
    const { library } = libraryAnswering({ contents: {} });
    await expect(library.get("PL3")).rejects.toThrow("Couldn't read this playlist");
  });
});
