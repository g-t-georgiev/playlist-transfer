# Playlist Transfer

A browser extension for Chrome, Edge, Brave and Firefox that exports a YouTube playlist to a file and imports it into another account.

> **Status:** early. The popup, file format, sign-in check and builds work. Reading and creating real playlists doesn't yet: see [open decisions](docs/decisions.md).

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

## Develop

Architecture, branching and commands are in [AGENTS.md](AGENTS.md). [Vite+](https://viteplus.dev) formats and checks staged files on commit, and runs all checks and unit tests on push.
