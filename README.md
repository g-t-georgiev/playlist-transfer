# Playlist Transfer

A browser extension for Chrome, Edge, Brave and Firefox that exports a YouTube playlist to a file and imports it into another account.

> **Status:** early. Get it for [Firefox](https://addons.mozilla.org/addon/playlist-transfer-for-youtube/); not in the Chrome Web Store yet. [Releases](https://github.com/g-t-georgiev/playlist-transfer/releases) lists what changed in each version.

## Your account and data

- You sign in on Google's own page. The extension never sees your password.
- It works through your open YouTube tab. To make requests YouTube accepts, it reads YouTube's `SAPISID` sign-in cookie inside that tab. The cookie is never stored and is sent nowhere but YouTube.
- Export files stay on your computer. The extension has no server, and its developer receives nothing.
- **Look up online** (for deleted and private videos) is the only thing that goes anywhere else: it sends those videos' IDs to the Internet Archive's Wayback Machine (web.archive.org), after your browser asks you to allow it.
- Firefox says at install that the extension shares **website content**. That is what it sends to YouTube: your requests, and the playlists you import.
- It uses YouTube's internal web API, which is undocumented, so a change at YouTube can break it until an update. [Why](docs/decisions.md)

## Try the design

Requires [Bun](https://bun.sh).

```sh
bun install
bun run dev
```

This opens the demo page: the real popup in a mock browser, with a made-up account.

## Load the extension

Run `bun run build` first (`bun run build:watch` rebuilds on every change).

- **Chrome, Edge, Brave:** open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and choose `dist/chromium`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and choose `dist/firefox/manifest.json`.

## Build for the stores

The build needs only [Bun](https://bun.sh) 1.4.5, on Linux, macOS or Windows:

```sh
bun install --frozen-lockfile
bun run build
```

It writes `dist/firefox.zip` and `dist/chromium.zip`, bundled by Vite from `src/` and not minified. The store texts and images are in [store/](store/).

## Develop

Architecture, branching and commands are in [AGENTS.md](AGENTS.md). [Vite+](https://viteplus.dev) formats and checks staged files on commit, and runs all checks and unit tests on push.

## License

[MIT](LICENSE). Not affiliated with YouTube or Google.
