import type {
  ListedVideo,
  PlaylistDetails,
  PlaylistSummary,
  Privacy,
  Video,
} from "../core/playlist.ts";
import { asArray, asText, at, findAll, runsText } from "./json.ts";
import { YouTubeError } from "./YouTubeClient.ts";

/** One page of a list, and the token that fetches the next one. */
export interface Page<T> {
  items: T[];
  next: string | null;
}

const metadataText = (part: unknown): string => asText(at(part, "text", "content"));

const lockupTitle = (lockup: unknown): string =>
  asText(at(lockup, "metadata", "lockupMetadataViewModel", "title", "content"));

const firstMetadataPart = (lockup: unknown): unknown =>
  at(findAll(at(lockup, "metadata"), "metadataParts")[0], 0);

const badgeTexts = (lockup: unknown): string[] =>
  findAll(at(lockup, "contentImage"), "thumbnailBadgeViewModel").map((badge) =>
    asText(at(badge, "text")),
  );

/** The list's own entries. Pages also hold menus and suggestions, which must not be mistaken for them. */
function listEntries(response: unknown): unknown[] {
  const added = findAll(at(response, "onResponseReceivedActions"), "continuationItems")[0];
  const old = at(findAll(at(response, "contents"), "playlistVideoListRenderer")[0], "contents");
  const section = at(findAll(at(response, "contents"), "itemSectionRenderer")[0], "contents");
  const grid = at(findAll(at(response, "contents"), "richGridRenderer")[0], "contents");
  return asArray(added ?? old ?? grid ?? section);
}

function nextToken(entries: unknown[]): string | null {
  const last = entries.at(-1);
  const item = at(last, "continuationItemRenderer") ?? at(last, "continuationItemViewModel");
  return asText(findAll(item, "token")[0]) || null;
}

/** Liked videos, Watch later and YouTube Music's liked songs. */
const BUILT_IN = new Set(["LL", "WL", "LM"]);

/** The Playlists page of the signed-in account. */
export function parsePlaylists(response: unknown): Page<PlaylistSummary> {
  const entries = listEntries(response);
  const items = findAll(entries, "lockupViewModel").flatMap((lockup): PlaylistSummary[] => {
    const id = asText(at(lockup, "contentId"));
    const isVideo = at(lockup, "contentType") === "LOCKUP_CONTENT_TYPE_VIDEO";
    // Mixes ("RD…") are endless and made up on the fly, so there's nothing to export.
    if (!id || isVideo || id.startsWith("RD")) return [];

    const owner = firstMetadataPart(lockup);
    const linksToChannel = findAll(owner, "webPageType").includes("WEB_PAGE_TYPE_CHANNEL");
    const savedFrom = linksToChannel ? metadataText(owner) : null;
    return [
      {
        id,
        title: lockupTitle(lockup),
        // "1,234 videos" or "No videos", in the user's language.
        videoCount: Number((badgeTexts(lockup)[0] ?? "").replace(/\D/g, "")),
        // Saved playlists name their channel here. The user's own show their privacy instead.
        savedFrom,
        canAdd: savedFrom === null && !BUILT_IN.has(id),
      },
    ];
  });
  return { items, next: nextToken(entries) };
}

/** A page of a playlist's videos: YouTube uses one format for the user's own playlists and another for the rest. */
export function parseVideos(response: unknown): Page<ListedVideo> {
  const entries = listEntries(response);
  const items = entries.flatMap((entry): ListedVideo[] => {
    const own = at(entry, "playlistVideoRenderer");
    if (own) return [parseOwnVideo(own)];
    const lockup = at(entry, "lockupViewModel");
    return at(lockup, "contentType") === "LOCKUP_CONTENT_TYPE_VIDEO"
      ? [parseLockupVideo(lockup)]
      : [];
  });
  return { items, next: nextToken(entries) };
}

const UNAVAILABLE_TITLE = "Deleted or private video";

function parseOwnVideo(video: unknown): ListedVideo {
  const seconds = Number(at(video, "lengthSeconds"));
  return {
    id: asText(at(video, "videoId")),
    title: runsText(at(video, "title")) || UNAVAILABLE_TITLE,
    channel: runsText(at(video, "shortBylineText")),
    durationSeconds: seconds > 0 ? seconds : null,
    available: at(video, "isPlayable") === true,
  };
}

/** Seconds in a clock time like "1:02:03", or null if the text isn't one. */
const clockSeconds = (text: string): number | null =>
  /^\d+(:\d\d)+$/.test(text)
    ? text.split(":").reduce((total, part) => total * 60 + Number(part), 0)
    : null;

function parseLockupVideo(lockup: unknown): ListedVideo {
  const title = lockupTitle(lockup);
  const duration = badgeTexts(lockup).find((text) => clockSeconds(text) !== null);
  return {
    id: asText(at(lockup, "contentId")),
    title: title || UNAVAILABLE_TITLE,
    channel: title ? metadataText(firstMetadataPart(lockup)) : "",
    durationSeconds: duration ? clockSeconds(duration) : null,
    // Deleted and private videos come without a title.
    available: title !== "",
  };
}

export function parseDetails(response: unknown): PlaylistDetails {
  const metadata = at(response, "metadata", "playlistMetadataRenderer");
  const title = asText(at(metadata, "title"));
  if (!title) {
    throw new YouTubeError(
      "Couldn't read this playlist. It may be gone, or YouTube may have changed: check for an extension update.",
    );
  }
  return {
    title,
    description: asText(at(metadata, "description")),
    privacy: parsePrivacy(response),
  };
}

function parsePrivacy(response: unknown): Privacy {
  // The edit form of the user's own playlists.
  const selected = findAll(at(response, "sidebar"), "privacyDropdownItemRenderer").find(
    (option) => at(option, "isSelected") === true,
  );
  const names = [
    asText(at(selected, "icon", "iconType")),
    // Liked videos and Watch later.
    asText(at(response, "header", "playlistHeaderRenderer", "privacy")),
  ].join(" ");
  if (names.includes("PRIVATE")) return "private";
  if (names.includes("UNLISTED")) return "unlisted";
  if (names.includes("PUBLIC")) return "public";

  // Someone else's playlist, so it can't be private.
  const unlisted = at(response, "microformat", "microformatDataRenderer", "unlisted");
  if (unlisted === true) return "unlisted";
  return unlisted === false ? "public" : "private";
}

/**
 * The videos a search found, in order. Only plain results count: shelves of an
 * artist's songs, mixes, channels and Shorts are left out.
 */
export function parseSearch(response: unknown): Video[] {
  return findAll(at(response, "contents"), "itemSectionRenderer")
    .flatMap((section) => asArray(at(section, "contents")))
    .flatMap((item): Video[] => {
      const video = at(item, "videoRenderer");
      const id = asText(at(video, "videoId"));
      const title = runsText(at(video, "title"));
      if (!id || !title) return [];
      return [
        {
          id,
          title,
          channel: runsText(at(video, "longBylineText")) || runsText(at(video, "ownerText")),
          durationSeconds: clockSeconds(runsText(at(video, "lengthText"))),
        },
      ];
    });
}
