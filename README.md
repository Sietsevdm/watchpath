# Watchpath

Standalone multi-profile franchise tracker with 20 franchises, 49 watch orders and 324 catalog entries. Pick a franchise and an order, then check off titles or use Mark watched. Up next follows the first unchecked entry in the order, even while filtering. Click a check again to undo it. Character debuts can contain spoilers.

## Portainer on Docker Standalone

1. Download the raw [portainer.yml](portainer.yml) file. In Portainer open Stacks → Add stack → Upload, name the stack watchpath and select the file.
2. Optionally set WATCHPATH_PORT to change the default host port of 8098. Deploy the stack. Docker pulls node:24-alpine. No GitHub credentials or local build are needed.
3. Open http://YOUR-SERVER:8098 on your trusted network. For updates replace the stack contents with the new YAML and retain the same stack name and volume.

Choose or create a named profile on first use. Click your name in the header to switch. Select the same name on another device to share your own checkmarks. Each profile has separate watched titles, progress and Up Next. The browser remembers the last profile and each person's order preferences locally.

When upgrading, keep the same stack and volume. The original checklist appears under Shared. New profiles start empty. Back up progress.json before upgrading, as older versions cannot read the new format.

Profiles have no password. Anyone with access can select and edit any profile. Keep the port private and use an authenticated reverse proxy for remote access. Active tabs refresh every ten seconds. Browser storage remembers the selected franchise and order. The stack stores progress.json on the progress named volume mounted at /home/node. Back up this file and keep the volume when redeploying. Run one instance.

Posters and backgrounds load from images.metahub.space using IMDb IDs. That service receives browser requests for artwork. Tracking works without images. No media server or API keys required.

## Development

Run `node server.mjs` with Node 24 or newer. Local progress defaults to the current directory. HOST, PORT and DATA_DIR can override the defaults. Use an existing writable directory.

After changes run `node bundle.mjs` to regenerate the stack. It embeds the five runtime files as gzip/base64 in the startup command and unpacks them into temporary storage. Review the source and regenerate locally if preferred. Run `python smoke.py` with Python Playwright and Microsoft Edge installed to test the bundle on localhost port 18099 with temporary storage and artwork blocked.

## Credits and license

GPL-3.0. The catalog adapts the [franchise packs by tjklint and contributors](https://github.com/tjklint/jellyfin-doomsday/tree/96e32cebf741208ebebbbd85f7dde1af11eee328/packs), retaining franchise names, IDs, entries and routes. The standalone frontend and server are new. Artwork belongs to its respective owners and is not included in the repository.
