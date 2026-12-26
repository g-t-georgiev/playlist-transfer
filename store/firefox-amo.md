# Firefox Add-ons (AMO) listing

The listing on [addons.mozilla.org](https://addons.mozilla.org/developers/). With each release,
`store/sync-firefox.ts` sets it from this repository, so edit it here, not on the site:

- From the text blocks below: name, summary, description, privacy policy and notes to reviewer.
- From [`firefox-amo.json`](firefox-amo.json): categories, tags, homepage, contributions URL
  (GitHub Sponsors), license, and the
  experimental and payment flags.
- From the manifest: the minimum Firefox and Firefox for Android versions.
- From `CHANGELOG.md`: the version's release notes.

The API can't set the support site, so it and the screenshots are set by hand.

## Name

```text
Playlist Transfer for YouTube
```

## Summary

AMO allows up to 250 characters.

```text
Export a YouTube playlist to a file and import it into another account. Choose which videos to keep, edit the title, description and privacy, or add only the missing videos to a playlist you already have.
```

## Description

```text
Moving to another YouTube account, or want a copy of a playlist? Playlist Transfer saves a playlist to a small file on your computer, and creates it again in any account you're signed in to.

Export
• Pick any playlist from your library: your own, or ones you saved from others.
• Untick videos you don't want. A filter helps with long playlists.
• Save the playlist as a file.

Import
• Open the file in the account you want the playlist in.
• Edit the title, description, privacy and videos first.
• Already have a playlist with that name? Only the videos it doesn't have are added, and its description and privacy stay as they are.
• Imports keep running if you close the window. Leave the YouTube tab open.
• Videos that are no longer available are skipped, and you see which ones.

Firefox closes an add-on's window when you choose a file, so importing opens in a new tab.

Privacy
• You sign in on Google's own page. The add-on never asks for your password.
• It talks only to YouTube, through the YouTube tab you have open. Nothing is sent to the developer, and there are no analytics.
• The one exception is "Look up online", which finds what deleted and private videos were. It sends their video IDs to the Internet Archive's Wayback Machine, and Firefox asks you to allow web.archive.org first.
• When you use it, it sends YouTube your request and, for an import, the playlist's title, description, privacy setting and videos. That is the "website content" Firefox mentions when you install.
• To make requests YouTube accepts, it uses your YouTube sign-in cookie (SAPISID) inside the YouTube tab. The cookie is never stored, and is not passed to the rest of the add-on.

Good to know
• YouTube has no public way to do this without extra sign-ins and tight limits, so the add-on uses the same internal requests as youtube.com. If YouTube changes them, it may stop working until it is updated.
• Mixes can't be exported, because YouTube generates them as you listen.

Open source under the MIT License. Not affiliated with YouTube or Google.
```

## Screenshots

Upload these from [`screenshots/`](screenshots/), in this order, with these captions.

| File              | Caption                                                                    |
| ----------------- | -------------------------------------------------------------------------- |
| `1-export.png`    | Pick a playlist, leave out what you don't want, and save it to a file.     |
| `2-import.png`    | Review and edit everything before the playlist is created.                 |
| `3-same-name.png` | Already have a playlist with that name? Only the missing videos are added. |

## Privacy policy

```text
Playlist Transfer has no server. Its developer receives no data, and it contains no analytics, advertising or tracking.

What is sent, and where: when you use the add-on, it sends requests to www.youtube.com from the YouTube tab you have open. They ask for your playlists and their videos and, when you import, contain the title, description, privacy setting and videos of the playlist to create or add to. Video thumbnails are loaded from i.ytimg.com, YouTube's image server. YouTube handles this data under Google's own privacy policy.

Wayback Machine: only if you click "Look up online" and allow access to web.archive.org, the add-on sends the IDs of the playlist's deleted and private videos to the Internet Archive's Wayback Machine, to read saved copies of their YouTube pages. The Internet Archive handles these requests under its own privacy policy.

Sign-in: you sign in on Google's page, never in the add-on. To sign its requests the way youtube.com does, the add-on reads YouTube's SAPISID cookie inside the YouTube tab. Only a hash made from it is sent, and only to www.youtube.com, along with the cookies the browser itself adds to any request to YouTube. The add-on does not store or log the cookie.

What is stored: the progress of a running import, and the playlist being imported if it fails, are kept in the browser's memory until you dismiss them or close the browser. Playlist files are saved on your computer only when you export, and stay there until you delete them.
```

## Form answers

- **Where to list:** On this site.
- **File:** `dist/firefox.zip`, made with `bun run build` at the release tag.
- **Compatibility:** set from the manifest, with each release.
- **Source code:** Yes, because the add-on is bundled. Upload the repository at the same tag, which
  contains only tracked files:
  `git archive --format=zip -o dist/playlist-transfer-source.zip vX.Y.Z`
- **Categories, tags, license, homepage:** set from `firefox-amo.json`, with each release.
- **Support site** (by hand): the
  [Issues page](https://github.com/g-t-georgiev/playlist-transfer/issues).

## Notes to reviewer

```text
BUILD
Requires Bun 1.4.5 (https://bun.sh, open source). Node and npm are not needed. From the root of the source archive:

  bun install --frozen-lockfile
  bun run build

The add-on is dist/firefox.zip, also unpacked in dist/firefox. Vite bundles the TypeScript in src/ into background.js and popup.js, without minification. No third-party library is shipped.

COOKIE AND DATA
src/youtube/page-request.ts is the only code that reads a cookie. It runs in the YouTube tab with scripting.executeScript (world: MAIN), because the page's own configuration (ytcfg) is needed to build a request. It reads SAPISID, makes the same SAPISIDHASH Authorization header that youtube.com makes, sends the request to www.youtube.com, and returns only YouTube's answer. The cookie is not returned, stored or logged.
Everything else sent goes to YouTube and only when the user opens the popup, exports or imports. The exception is "Look up online": with the optional host permission https://web.archive.org/*, requested when the user clicks it, the popup sends the IDs of deleted and private videos to the Wayback Machine's CDX API and reads saved watch pages (src/youtube/WaybackArchive.ts, parsed with DOMParser, nothing executed). data_collection_permissions declares websiteContent for this. The developer receives nothing.

PERMISSIONS
- www.youtube.com: to send those requests from the YouTube tab.
- scripting: to run the function above in that tab.
- storage: storage.session only, to share an import's progress between the background script and the popup.
- web.archive.org (optional, requested on first use): for "Look up online", which reads saved copies of deleted videos' pages.

HOW TO TEST
1. Sign in to youtube.com with an account that has a playlist, and reload the tab.
2. Click the toolbar button (enabled only on YouTube). On Export, pick a playlist and click Export.
3. On Import, click Choose file. A tab opens, because Firefox closes the popup when a file picker opens (bug 1292701). Choose the exported file.
4. The account already has that playlist, so it says "Nothing new to add". Change the title and click Import to create a private copy.
```
