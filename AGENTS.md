# Agent instructions

A browser extension (Chromium and Firefox, MV3) that exports YouTube playlists to a file and imports them into another account.

## Branches and pull requests

- Permanent branches: `dev` (integration, default) and `main` (releases). Never delete either.
- Start every work branch from `dev` as `<type>/<description>` (`feat/`, `fix/`, `chore/`; `hotfix/` from `main` only).
- Pull requests target `dev`, are titled like a Conventional Commit header, and are squash-merged with a blank body. Delete the work branch afterwards.
- `dev` reaches `main` only through a `chore: merge dev into main` pull request with a merge commit. `sync-dev.yml` then brings `dev` level with `main`.

## Commits

Conventional Commits. Scopes in use: `core`, `youtube`, `popup`, `background`, `build`, `demo`, `deps`.

## Architecture

- `src/core`: playlists, the export file format, and `ports.ts`, the interfaces the popup needs. No browser-extension or YouTube code.
- `src/youtube`: everything that knows YouTube. Implements the ports.
- `src/popup`: `PopupApp`, its views and components. Uses only the ports, so the demo runs the same code.
- `src/background`: enables the toolbar button on YouTube tabs only.
- `build`: `ExtensionBuilder` bundles each entry point with Vite and packs `dist/<target>/` and `dist/<target>.zip`.
- `demo`: a mock browser window around the real popup, with an in-memory account.

Only `main.ts` files create the concrete classes and wire them together.

## Code rules

- Titles, descriptions and files are untrusted: set text with `textContent`, never `innerHTML`.
- The extension never asks for, reads or stores Google credentials.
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
