# Fortunately

A private home page for our friend group: city clocks and weather, food and drink photos, a shared calendar, a film watchlist and a "what should we watch tonight" wheel.

Live at https://rucht.github.io (GitHub Pages, no build step).

## Files

| Path | What it is |
|---|---|
| `index.html` | The page layout |
| `css/style.css` | All styles (light and dark theme, mobile tab bar) |
| `js/app.js` | All page logic |
| `js/config.js` | Firebase config, the member list (names and colours) and the cities |
| `database.rules.json` | Realtime Database security rules (paste these into the Firebase console) |
| `manifest.webmanifest`, `favicon.svg`, `icon-*.png` | Icon and "Add to Home Screen" support |

## One-time Firebase setup

The page needs this setup before it will work, because it now requires login.

1. **Turn on Google login.** Firebase console → Authentication → Sign-in method → Google → Enable.
2. **Allow the site's domain.** Authentication → Settings → Authorized domains → Add `rucht.github.io`.
3. **Set the invite code.** Realtime Database → Data → add a child `config` with a child `inviteCode` set to a code you choose (for example `fortunately2027`). Share this code only in the group chat.
4. **Publish the rules.** Realtime Database → Rules → replace everything with the contents of `database.rules.json` → Publish.

## How login works

- Everyone signs in with Google.
- On their first login, each friend picks their initials (AK, KD, MA…) and enters the invite code. Each name can be claimed only once, so nobody can post as someone else.
- Only members can see anything. People can delete only what they posted themselves.
- To reset someone's claim (for example, a new phone with a different Google account), delete `members/<their uid>` and `names/<their name>` in the Firebase console.

## Adding a person or a city

Edit `js/config.js`: add `{ name: "XY", color: "#hex" }` to `USERS`, or add an entry to `CITIES`.

## Notes

- New photos are stored as a small thumbnail (`foods` / `drinks`) plus a full-size copy (`photos_full`) that loads only when someone opens the photo. The page loads 12 photos per section at first.
- Film details come from Wikidata and Wikipedia for IMDb links and from microlink.io for Letterboxd links, so no API keys are needed.
- The Firebase `apiKey` in `js/config.js` is meant to be public. The login and the database rules are what protect the data.
