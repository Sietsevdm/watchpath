# Watchpath

Read-only Plex and Silo watch orders for 20 franchises, 49 routes and 324 catalog entries. Use either service or connect both in one browser. No Watchpath account or manual checkmarks.

## Deploy on Portainer with Docker Standalone

1. Download the raw [portainer.yml](portainer.yml). In Stacks → Add stack → Upload, select the file and name the stack watchpath. For an existing installation, replace the stack YAML and keep the same stack name and volume. The old progress.json remains unused. Manual checkmarks are never imported or sent to either service.
2. Set at least one of the environment variables below in Portainer. Use addresses reachable by the container. Avoid localhost unless the service actually shares the container. Use HTTPS with valid certificates where available. Redirects are rejected.
3. Deploy or update the stack. Open http://YOUR-SERVER:8098 on your trusted network or your HTTPS reverse proxy. Docker pulls node:24-alpine. The stack includes the app and needs no GitHub credentials.

| Variable | Example | Purpose |
| --- | --- | --- |
| PLEX_URL | http://192.168.1.100:32400 | Plex Media Server base URL, without /web. Requires a claimed server accessible by the viewer's Plex account and outbound access to plex.tv. |
| SILO_URL | https://silo.example.com | Silo base URL without /api/v2. Configure Silo's public URL so the browser can open its activation link. |
| WATCHPATH_PORT | 8098 | Optional host port |
| SECURE_COOKIE | true | Set true when serving Watchpath over HTTPS. Defaults to false for local HTTP. |

## Connect and switch viewers

Choose Sign in, open the approval link and approve in Plex or Silo. Return to Watchpath. If prompted, select the existing Silo household viewer and enter its PIN if required. To add the other service, click the connected service name in the header. Connect only accounts belonging to the same person. Plex uses the authenticated account, without a separate Plex Home managed-user switcher.

An HttpOnly cookie identifies this browser session across tabs. Sign out of Watchpath before handing a device to someone else. Repeat sign-in on other devices. Tokens and cached results stay in server memory for up to 24 hours or until sign-out or restart. Disconnect removes the local connection. To revoke provider access, use the provider's authorized devices or sessions settings. Run one instance and keep the app private. Use HTTPS especially for PINs and session cookies. Provider tokens may grant broader permissions than Watchpath uses.

## Progress rules

- A movie counts once if either service marks it played. Matching uses modern Plex GUIDs and Silo catalog IDs (IMDb, TMDB or TVDB). Unmatched titles stay unchecked. Playback positions alone do not count.
- For TV, merge visible episode numbers within each season. A check requires every returned episode to be played and every explicitly listed season to be represented. For unrestricted shows, skip specials. Missing episodes on both servers, different edition numbering or incomplete libraries can affect completion. Counts refer to available episodes, not an external episode guide.
- Refresh runs every five minutes in visible tabs. Each connection caches its library for five minutes. Initial sync scans accessible movie and series metadata and reads episodes for matching shows in the selected franchise. Large libraries can take time. If one provider fails, the partial progress warning means only the responding provider contributes. Disconnect and reconnect if access expires.
- All provider media reads use GET. POST is used with providers only for sign-in, device polling, PIN verification and access-token renewal. No progress, playlist, request or playback writes. Artwork loads separately from images.metahub.space by IMDb ID.

## Development

Use Node 24 or newer. Set the environment variables and run `node server.mjs`. HOST and PORT override the default 0.0.0.0 and 8098. Run `node bundle.mjs` after source changes. The stack embeds gzip/base64 source and expands it into temporary storage on startup.

Run `python smoke.py` with Python Playwright and Edge installed. It exercises the bundle on loopback port 18099 using mock.cjs instead of provider network access. The test covers account isolation, split episodes, duplicate movies, read-only calls, disconnection, outage handling and mobile layouts for all orders. Live server compatibility still requires testing with actual accounts.

References include [Plex authentication](https://forums.plex.tv/t/authenticating-with-plex/609370), [Silo authentication](https://github.com/Silo-Server/silo-server/blob/e03023e/docs/auth-api.md) and [Silo v2 API](https://github.com/Silo-Server/silo-server/blob/e03023e/contracts/api/v2/openapi.json).

## Credits and license

GPL-3.0. Catalog adapted from [tjklint and contributors](https://github.com/tjklint/jellyfin-doomsday/tree/96e32cebf741208ebebbbd85f7dde1af11eee328/packs). Artwork belongs to its respective owners and is not included.
