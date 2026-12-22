# Decisions

## Open: how to read and create playlists

`PlaylistLibrary` in `src/core/ports.ts` hides the choice from the rest of the code. `PendingLibrary` stands in for now.

|                       | YouTube's internal web API                            | Official YouTube Data API                                                                                                                        |
| --------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sign-in               | The YouTube session the user already has              | A separate Google consent screen                                                                                                                 |
| Playlists from others | Yes, as shown in the user's library                   | No: it lists only playlists the user owns                                                                                                        |
| Limits                | No published quota                                    | 10,000 units a day for all users together, 50 per video added: [about 200 videos](https://developers.google.com/youtube/v3/determine_quota_cost) |
| Stability             | Undocumented: can break without notice                | Documented and stable                                                                                                                            |
| Policy                | Not a supported use, so a store or YouTube may object | Supported, but Google must verify the app before a public launch                                                                                 |

**Recommendation:** the internal web API. The official one can't list saved playlists, and its quota covers one large import a day.

## Export file: one JSON file

`<title>.playlist.json`, versioned. A playlist is only text, so a ZIP would add a step without saving anything that matters. Videos are stored as YouTube IDs, plus title, channel and duration for the preview.

## Sign-in: Google's own page

The popup links to Google's sign-in page, which returns to the same YouTube page. A username and password form in the extension is ruled out: Google [doesn't allow sign-in under an app's control](https://developers.google.com/identity/protocols/oauth2/policies), and it would ask users to trust the extension with their password.

## Import tab: a start screen, not an instant file picker

- Cancelling an instant picker leaves the user where they were, with no explanation.
- A broken file needs a place to show its error.
- Firefox [closes the popup when a file picker opens](https://bugzilla.mozilla.org/show_bug.cgi?id=1292701), so there the import continues in a tab.

The demo page can switch between both. `importEntry` in `PopupApp` holds the setting.

## Privacy: three options, not a checkbox

YouTube playlists are private, unlisted or public.

## Leaving videos out: checkboxes, not remove buttons

Unticking can be undone, and "select all" with the filter handles long playlists. Export and import share the same list.
