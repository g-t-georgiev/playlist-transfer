import { expect, test, vi } from "vite-plus/test";
import type { YouTubeClient } from "./YouTubeClient.ts";
import { YouTubeSearch } from "./YouTubeSearch.ts";

// A trimmed copy of what YouTube answered a search in December 2026.

const runs = (text: string) => ({ runs: [{ text }] });

const videoRenderer = (videoId: string, title: string, channel: string, length: string) => ({
  videoRenderer: {
    videoId,
    title: {
      ...runs(title),
      accessibility: { accessibilityData: { label: `${title} 3 minutes` } },
    },
    longBylineText: runs(channel),
    ownerText: runs(channel),
    lengthText: {
      accessibility: { accessibilityData: { label: "3 minutes" } },
      simpleText: length,
    },
    viewCountText: { simpleText: "100,371 views" },
    // Menus repeat the ID: they mustn't become results of their own.
    menu: { menuRenderer: { items: [{ addToPlaylistCommand: { videoId } }] } },
  },
});

const response = {
  contents: {
    twoColumnSearchResultsRenderer: {
      primaryContents: {
        sectionListRenderer: {
          contents: [
            {
              itemSectionRenderer: {
                contents: [
                  {
                    officialCardViewModel: {
                      contents: [
                        {
                          horizontalShelfViewModel: {
                            items: [
                              {
                                lockupViewModel: {
                                  contentId: "KF2cC54C6Qg",
                                  contentType: "LOCKUP_CONTENT_TYPE_VIDEO",
                                },
                              },
                            ],
                          },
                        },
                      ],
                    },
                  },
                  videoRenderer(
                    "vYYiMJWQcVk",
                    "DEAD VENUS - Redemptionless (OFFICIAL MUSIC VIDEO)",
                    "Dead Venus",
                    "3:29",
                  ),
                  videoRenderer(
                    "3aByPpjmato",
                    "Redemptionless (Single Cut)",
                    "Dead Venus - Topic",
                    "3:10",
                  ),
                  {
                    channelRenderer: {
                      channelId: "UCj1CPUSdPKKJVeIXo5_KVhQ",
                      title: { simpleText: "Dead Venus" },
                    },
                  },
                  {
                    gridShelfViewModel: {
                      contents: [
                        { shortsLockupViewModel: { entityId: "shorts-shelf-item-QZ0sxKNDY54" } },
                      ],
                    },
                  },
                  videoRenderer(
                    "qUySdqav6lE",
                    "5 Questions With Seraina Telli",
                    "Rockers Den Magazine",
                    "1:05:21",
                  ),
                ],
              },
            },
            {
              continuationItemRenderer: {
                continuationEndpoint: { continuationCommand: { token: "next" } },
              },
            },
          ],
        },
      },
    },
  },
};

test("finds the plain video results of a search, in order", async () => {
  const request = vi.fn<YouTubeClient["request"]>().mockResolvedValue(response);

  const videos = await new YouTubeSearch({ request }).search("dead venus");

  expect(request).toHaveBeenCalledWith("search", { query: "dead venus" });
  expect(videos).toEqual([
    {
      id: "vYYiMJWQcVk",
      title: "DEAD VENUS - Redemptionless (OFFICIAL MUSIC VIDEO)",
      channel: "Dead Venus",
      durationSeconds: 209,
    },
    {
      id: "3aByPpjmato",
      title: "Redemptionless (Single Cut)",
      channel: "Dead Venus - Topic",
      durationSeconds: 190,
    },
    {
      id: "qUySdqav6lE",
      title: "5 Questions With Seraina Telli",
      channel: "Rockers Den Magazine",
      durationSeconds: 3921,
    },
  ]);
});

test("finds nothing in an answer it doesn't understand", async () => {
  const request = vi.fn<YouTubeClient["request"]>().mockResolvedValue({ contents: {} });
  expect(await new YouTubeSearch({ request }).search("anything")).toEqual([]);
});
