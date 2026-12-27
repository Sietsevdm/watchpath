# Developing Watchpath

[Watchpath](../README.md) · [Deployment guide](DEPLOYMENT.md) · [Tests](#run-the-tests) · [Credits and license](#credits-and-license)

## Run locally

Use Node.js 24 or newer. Run commands from the repository root. The app uses built-in Node modules. Supply at least one [provider URL](DEPLOYMENT.md#environment-variables). For a local test with Plex, replace the example address with the URL of your server.

```sh
HOST=127.0.0.1 PLEX_URL=http://192.168.1.100:32400 node server.mjs
```

In PowerShell, use the same settings in the current terminal.

```powershell
$env:HOST = '127.0.0.1'
$env:PLEX_URL = 'http://192.168.1.100:32400'
node server.mjs
```

Open [the local app](http://127.0.0.1:8098/) or request [the health endpoint](http://127.0.0.1:8098/health) and check for `ok`. `HOST` and `PORT` default to `0.0.0.0` and `8098`. The examples bind only to loopback. Local sessions and preferences live in `.watchpath-sessions` unless you set `SESSION_DIR`. Keep this directory private.

## Repository layout

| Path | Contents |
| --- | --- |
| [server.mjs](../server.mjs) | HTTP entry point, session-aware endpoints and file serving |
| [src/](../src/) | Browser and server modules, including provider access, preferences, playback and timeline logic |
| [public/](../public/) | HTML, CSS, web app manifest, icons, fonts and logos |
| [data/](../data/) | Franchise catalog, story dates, episode guides, cast and portraits |
| [tests/](../tests/) | Node tests, mock service responses and the browser suite |
| [bundle.mjs](../bundle.mjs) | Generator for the two Portainer stacks |
| [version.json](../version.json) | Installed release number and public version check |
| [docs/](./) | Deployment instructions, viewer guide and [screenshots](SHOWCASE.md) |

The [showcase branch](https://github.com/Sietsevdm/watchpath/tree/codex/showcase) holds the high-quality and compact MP4 trailers separately from the app. Neither the videos nor the screenshots are included in the generated Portainer stacks.

New franchises need a documented difference between release and story order. Keep the catalog focused on English-language live action. Record placement decisions in [TIMELINES.md](../TIMELINES.md) and confirmed credits scenes in [CREDITS.md](../CREDITS.md). Both may contain spoilers.

## Publish a catalog revision

See [catalog research and publishing](CATALOG.md) for on-demand discovery, release checks and the evidence requirements for new titles.

1. Edit the six JSON datasets as needed. Keep franchise and node identifiers stable for saved progress. Document the evidence in [TIMELINES.md](../TIMELINES.md) and [data/research.json](../data/research.json). Only change a verification date after checking the sequence against its documented sources. Add any alternative chronology as a `story-*` route with its own `research` object, rationale and complete title coverage.
2. Run `node publish-catalog.mjs --write` once the data is ready. This validates the datasets and increments [data/manifest.json](../data/manifest.json) when their contents change. Checksums cover the UTF-8 bytes with LF line endings. Commit all changed files and the manifest together. Keep the revision monotonically increasing, including for corrections that restore earlier content.
3. Run the tests below. Rebuild the generated stacks for new installations. Existing installations with the compatible updater need only the new data and manifest published on `main`. They never execute remote app code. If a change requires new runtime logic or a different schema, ship an app release and change the schema version before publishing incompatible data.

The fixed HTTPS source is the public Watchpath repository. Checksums catch incomplete or mixed downloads. The manifest and data share a trust boundary, so protect write access to the release branch. The updater does not scrape linked sites or generate new chronologies.

## Re-View integration

After [both servers are configured](DEPLOYMENT.md#optional-re-view-progress), Re-View sends `POST /integrations/re-view/progress` with `Authorization: Bearer <secret>` and `Content-Type: application/json`. The body contains `plex`, `silo` or both, limited to 512 bytes. Each value is the lowercase hexadecimal HMAC-SHA256 of `re-view:v1:` followed by the verified viewer identifier, keyed by the shared secret. Use the decimal Plex account ID or `silo:<accountId>:<profile>` with the Silo profile ID encoded by `encodeURIComponent`.

The version 1 response lists contributing `providers`, latest `syncedAt` in Unix milliseconds and `franchises`. Each franchise contains its catalog `id`, `available` and `watched` node keys, a `started` flag and an `episodes` map of watched `season.episode` numbers for unfinished series. Missing or unshared viewers return empty lists and a zero timestamp. [The integration](../src/review-sync.mjs) uses the same `combine` logic as the viewer and has no access to session cookies.

## Run the tests

```sh
node tests/test.mjs
node tests/settings.test.mjs
node tests/review-sync.test.mjs
node tests/rating-lookup.test.mjs
node tests/episodes.test.mjs
node tests/movies.test.mjs
node tests/catalog-policy.test.mjs
node tests/validate-catalog.test.mjs
node tests/catalog-store.test.mjs
node bundle.mjs
python tests/catalog-live.py
python tests/smoke.py
```

- **Catalog and playback** tests validate the cast, orders, episode ranges, order comparison, queue, merged playback and remaining time.
- **Settings** tests cover viewer statistics, deduplication, version comparisons, caching and update checks when offline.
- **Re-View** tests cover explicit consent, identity and profile isolation, encrypted storage, partial and full refreshes, combined episode checks, revocation and both generated stacks. Rebuild the stacks first with `node bundle.mjs` after changing runtime files.
- **Ratings** tests use simulated responses to check movie and episode matches, attribution, provider failures, credentials and caching. The browser suite uses the Plex and Silo fixtures with external lookups disabled.
- **Catalog updates** test data validation, partial releases, cache recovery and automatic activation on a running generated stack with a simulated GitHub release.
- **Browser** tests require Python, Playwright for Python and Microsoft Edge. Rebuild the stacks first. The suite starts the generated app at `127.0.0.1:18099` using [mock provider responses](../tests/mock.cjs). Live-server compatibility still requires testing with actual accounts.

The browser suite covers loading and motion preferences, artwork, title panels, favourite and hidden franchises, chapter state, zoom, focus, minimap navigation, order comparison, timelines and exact episode links. It checks every order in both layouts, the offline notice, viewer isolation, saved preferences, playback positions, fallback, read-only sync, disconnection, restart and outage handling.

## Build a release

1. Set a numeric `major.minor.patch` in [version.json](../version.json). Settings reads this value and compares it with the version on `main` when asked.
2. Publish any catalog changes as described above, then run `node bundle.mjs` after runtime changes. If you add runtime files, include their paths in the generator. Each stack embeds a Brotli-compressed, base64-encoded copy of the app and extracts it into temporary storage on startup.
3. Run the tests above. Commit both generated files, [portainer.yml](../portainer.yml) and [portainer-proxy.yml](../portainer-proxy.yml), with the corresponding sources. Keep both Compose paths at the repository root for existing deployments.

References include [Plex authentication](https://forums.plex.tv/t/authenticating-with-plex/609370), [Silo authentication](https://github.com/Silo-Server/silo-server/blob/e03023e/docs/auth-api.md) and [Silo v2 API](https://github.com/Silo-Server/silo-server/blob/e03023e/contracts/api/v2/openapi.json).

## Credits and license

Watchpath is available under the [GNU General Public License v3.0](../LICENSE). The catalog adapts work by [tjklint and contributors](https://github.com/tjklint/jellyfin-doomsday/tree/96e32cebf741208ebebbbd85f7dde1af11eee328/packs). Posters and backgrounds belong to their owners and are loaded remotely. The bundled sign-in marks identify Plex and Silo. The [Silo icon](https://github.com/Silo-Server/silo-server/blob/e03023ed2a479f2cf79477cf8dec9e41bd491c75/web/public/silo-icon-128.webp) comes from Silo Server.

Franchise logos identify their respective titles and belong to their owners. Most load from MetaHub. Watchpath bundles seven marks from Wikimedia Commons for [Marvel](https://commons.wikimedia.org/wiki/File:Marvel_logo_%28version_2%29.svg), [DC](https://commons.wikimedia.org/wiki/File:DC_Comics_logo.svg), [MonsterVerse](https://commons.wikimedia.org/wiki/File:MonsterVerse_logo.svg), [The Lord of the Rings](https://commons.wikimedia.org/wiki/File:The_Lord_of_the_Rings_logo.svg), [Indiana Jones](https://commons.wikimedia.org/wiki/File:Indiana_Jones_logo.svg), [Kingsman](https://commons.wikimedia.org/wiki/File:Kingsman._logo.svg) and [Wizarding World](https://commons.wikimedia.org/wiki/File:Wizarding_World_logo.svg). The MonsterVerse file contains the PNG extracted from the source SVG. Some marks use CSS colour adjustments for contrast on dark backgrounds.

[TVmaze](https://www.tvmaze.com/) supplies series cast and character names, portraits, season artwork and episode metadata. Watchpath selects and reformats these records for `data/cast.json`, `data/portraits.json`, `data/episodes.json` and the corresponding catalog fields. These adapted data remain under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) per [TVmaze’s terms](https://www.tvmaze.com/api#licensing). Movie cast lists, supplemental series credits, movie runtime estimates and additional movie identifiers use [Cinemeta](https://v3-cinemeta.strem.io/).

Watchpath reads source-labelled ratings from [Plex](https://developer.plex.tv/pms/) and [Silo](https://github.com/Silo-Server/silo-server/blob/e03023e/contracts/api/v2/openapi.json). Optional [TMDB](https://developer.themoviedb.org/reference/tv-episode-details) and [OMDb](https://www.omdbapi.com/) requests fill gaps for individual movies or episodes. The [TMDB](https://www.themoviedb.org/about/logos-attribution) and [IMDb](https://commons.wikimedia.org/wiki/File:IMDb_Logo_Rectangle.svg) marks identify the rating sources. This product uses the TMDB API but is not endorsed or certified by TMDB.

Character Debuts uses the role photo on each `introduces` credit when available. Performer headshots in `data/portraits.json` are ordered by preference and shared across titles. The catalog matches [TMDB](https://www.themoviedb.org/) cast credits for the same movie or series and [TVmaze](https://www.tvmaze.com/api#show-cast) character photos. Little Brian uses a [still from The Fate of the Furious](https://clip.cafe/the-fate-of-the-furious-2017/i-want-to-introduce-you-to-the-most-important-person-in-my-universe/). The browser loads remote thumbnails on demand. No additional key or server configuration is required.

The display fonts are bundled locally under the SIL Open Font License. See the licenses for [Big Shoulders Display](../public/assets/OFL.txt), [Cinzel](../public/assets/cinzel-OFL.txt), [Orbitron](../public/assets/orbitron-OFL.txt) and [Barlow Condensed](../public/assets/barlowcondensed-OFL.txt).
