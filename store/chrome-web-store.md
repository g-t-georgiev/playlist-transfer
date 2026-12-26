# Chrome Web Store setup

How the extension gets to the [Chrome Web Store](https://chromewebstore.google.com/), and the
one-time setup that makes later releases automatic.

## How it works

When a release is created, the `chrome` job in `.github/workflows/release.yml` builds
`dist/chromium.zip` from the release tag and runs `store/publish-chrome.ts`. The script signs in
as a Google service account, uploads the zip through the Chrome Web Store API and submits it for
review. Google publishes it once approved, usually within hours to a few days.

Until the three secrets below exist, the job is skipped with a notice.

Google's API only takes new versions of an item that already exists, and can't change the store
listing. So the first upload and the listing are done by hand, once.

## 1. Developer account

1. Open the [Developer Dashboard](https://chrome.google.com/webstore/devconsole/) with the Google
   account that will own the extension.
2. Accept the developer agreement and pay the one-time US$5 registration fee.
3. Turn on 2-Step Verification for that account, if it isn't on already: the store requires it to
   publish.

## 2. First upload, by hand

1. Build the latest release: `git checkout vX.Y.Z`, then `bun install --frozen-lockfile` and
   `bun run build`.
2. In the dashboard, click **Add new item** and upload `dist/chromium.zip`.
3. Fill in the tabs below, then click **Submit for review**.

**Store listing**

- **Description:** the Description block of [`firefox-amo.md`](firefox-amo.md) fits as is.
- **Summary:** comes from the manifest's `description` (`package.json`), which is within Chrome's
  132-character limit.
- **Category:** Tools.
- **Screenshots:** the files in [`screenshots/`](screenshots/), with the captions listed in
  `firefox-amo.md`. They are 1280×800, the size Chrome asks for.
- **Icon:** 128×128, `dist/chromium/icons/icon-128.png`.

**Privacy practices**

- **Single purpose:** Exports a YouTube playlist to a file and imports it into another YouTube
  account.
- **Permission justifications:**
  - `scripting`: sends the extension's requests to YouTube from the open YouTube tab, as the page
    itself would.
  - `storage`: keeps a running import's progress in session storage, shared between the popup and
    the background script.
  - Host `www.youtube.com`: reads the user's playlists and creates or adds to playlists.
  - Optional host `web.archive.org`: asked for only when the user clicks **Look up online**, to
    read saved copies of deleted videos' pages.
- **Remote code:** No.
- **Data usage:** tick **Website content** only (the playlists sent to YouTube), and confirm the
  three statements: no selling, no unrelated use, no creditworthiness use.
- **Privacy policy URL:**
  <https://github.com/g-t-georgiev/playlist-transfer/blob/main/store/firefox-amo.md#privacy-policy>
  (the same policy as on Firefox).

**Distribution:** Public, all regions.

After this upload, the item's page shows its **Item ID**: 32 letters, needed below.

## 3. Service account

The workflow signs in as a service account, so no personal password or token is stored.

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project (or pick
   one), search for **Chrome Web Store API** and click **Enable**.
2. Go to **IAM & Admin → Service Accounts → Create service account**. Any name; it needs no roles.
3. Open the new account, go to **Keys → Add key → Create new key → JSON**. A `.json` file
   downloads. Keep it out of the repository and delete it after step 4.
4. In the Developer Dashboard, open **Account**, find the service accounts section, and add the
   service account's email (`...@....iam.gserviceaccount.com`). A publisher can have only one.
5. Still in **Account**, copy the **Publisher ID**.

## 4. Repository secrets

From the repository folder. The first command reads the key file; the other two ask for their
value, so it stays out of the shell history:

```sh
gh secret set CHROME_SERVICE_ACCOUNT_KEY < path/to/the-key.json
gh secret set CHROME_PUBLISHER_ID
gh secret set CHROME_EXTENSION_ID
```

In PowerShell, which has no `<`, pipe the file instead:
`Get-Content -Raw path\to\the-key.json | gh secret set CHROME_SERVICE_ACCOUNT_KEY`.

Or add them in **Settings → Secrets and variables → Actions**, pasting the whole JSON file as
`CHROME_SERVICE_ACCOUNT_KEY`. Then delete the downloaded key.

## 5. From then on

Every release goes to the store by itself. The version must be higher than the one in the store,
which release-please guarantees for every release after the hand-made one.

To send an existing release instead, run **Actions → Release → Run workflow** on `main` with its
tag as `publish-tag`.

Changes to the store listing, screenshots or privacy answers are still made in the dashboard.
