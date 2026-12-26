# Agent instructions

A browser extension (Chromium and Firefox, MV3) that exports YouTube playlists to a file and imports them into another account.

## Branches and pull requests

- Permanent branches: `dev` (integration, default) and `main` (releases). Never delete either.
- Start every work branch from `dev` as `<type>/<description>` (`feat/`, `fix/`, `chore/`; `hotfix/` from `main` only).
- Pull requests target `dev`, are titled like a Conventional Commit header, and are squash-merged with a blank body. Delete the work branch afterwards.
- `dev` reaches `main` only through a `chore: merge dev into main` pull request with a merge commit. `sync-dev.yml` then brings `dev` level with `main`, using the only thing that may push to `dev` directly: the `sync-dev` deploy key (secret `SYNC_DEV_KEY`).

## Commits

Conventional Commits. Scopes in use: `core`, `youtube`, `popup`, `background`, `build`, `demo`, `deps`.

## Releases

- Never edit the version or `CHANGELOG.md` by hand. After each merge into `main`, release-please opens or updates a `chore(release): vX.Y.Z` pull request against it. Merging that one (with a merge commit) tags the version and creates the GitHub Release.
- `feat` raises the minor version, `fix`, `perf` and `revert` the patch. Until 1.0.0, a breaking change raises the minor version too. Other types release nothing.
- Each new release is built from its tag and submitted for review to Firefox Add-ons (`web-ext sign`) and the Chrome Web Store (`store/publish-chrome.ts`) by `release.yml`. A store whose secrets aren't set is skipped; `release.yml` lists them, and `store/chrome-web-store.md` explains the Chrome setup. To submit an existing release, run the workflow on `main` with its tag.
- The Firefox listing follows `store/firefox-amo.md` and `store/firefox-amo.json`, and each version's release notes are its `CHANGELOG.md` entries: write `feat`, `fix`, `perf` and `revert` pull request titles for users. To update only the listing, run the workflow with `listing-only`.
- Releases have no files attached, and there are no pre-releases. Where a skill says `extension/CHANGELOG.md` or mentions pre-releases, this section wins.

## Architecture

- `src/core`: playlists, the export file format, and `ports.ts`, the interfaces the popup needs. No browser-extension or YouTube code.
- `src/youtube`: everything that knows YouTube. Implements the ports.
- `src/popup`: `PopupApp`, its views and components. Uses only the ports, so the demo runs the same code.
- `src/import`: hands an import from the popup to the background and shares its progress through `chrome.storage.session`.
- `src/background`: enables the toolbar button on YouTube tabs only, and runs imports.
- `build`: `ExtensionBuilder` bundles each entry point with Vite and packs `dist/<target>/` and `dist/<target>.zip`.
- `store`: the store listing's text and screenshots. `bun run store:screenshots` renders them from the demo; redo them after a UI change.
- `demo`: a mock browser window around the real popup, with an in-memory account.

Only `main.ts` files create the concrete classes and wire them together.

## Code rules

- Titles, descriptions and files are untrusted: set text with `textContent`, never `innerHTML`.
- The extension never asks for or stores Google credentials. The one it reads is YouTube's `SAPISID` cookie, and only `sendFromPage` (`src/youtube/page-request.ts`) may: inside the YouTube tab, to sign requests to www.youtube.com. Never return, log or store it.
- YouTube's internal API is undocumented. Read its answers through `src/youtube/json.ts`, and don't depend on texts that change with the user's language.
- Private class members use `#`. TypeScript must stay erasable (no enums or parameter properties).
- Import test APIs from `vite-plus/test`, not from `vitest`.

## Commands

```sh
bun install
bun run dev        # demo page
bun run check      # format, lint and type check (bun run fix to repair)
bun run test       # unit tests
bun run test:e2e   # build, then test the extension in Chromium
bun run build      # dist/chromium, dist/firefox and their zips
```
