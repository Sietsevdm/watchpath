# <img src="public/assets/watchpath-192.png" width="36" height="36" alt=""> Watchpath

**A self-hosted watch guide for Plex and Silo.** Follow a franchise in release or story order and open the next movie or episode in your preferred player. Watchpath combines your progress across both services with read-only access to your watch history.

**68 franchises** · **179 watch orders** · **742 catalog entries**

[Deploy with Portainer](docs/DEPLOYMENT.md) · [Viewer guide](docs/VIEWER.md) · [Development](docs/DEVELOPMENT.md)

[![Watchpath Home showing playback progress and franchise cards](docs/screenshots/home.jpg)](docs/SHOWCASE.md)

**Watchpath in 32 seconds** · [Mobile trailer · HQ](https://raw.githubusercontent.com/Sietsevdm/watchpath/0c87c740df22baa8bfe019594e39ef717e039988/Watchpath-Mobile-HQ.mp4) · [Desktop trailer · HQ](https://raw.githubusercontent.com/Sietsevdm/watchpath/0c87c740df22baa8bfe019594e39ef717e039988/Watchpath-Desktop-HQ.mp4) · [All screenshots](docs/SHOWCASE.md)

Both silent trailers use demo accounts. [Compact versions for sharing](docs/SHOWCASE.md#showcase-trailers) are 9.5 MB each.

## Find your next watch

| Map | Grid |
| --- | --- |
| [![A chapter map with watched checkmarks and the next movie highlighted](docs/screenshots/map.jpg)](docs/screenshots/map.jpg) | [![The same chapter as a row of posters with playback links](docs/screenshots/grid.jpg)](docs/screenshots/grid.jpg) |

- **See why a title fits.** Open **Sources & notes** to see how a chronology was verified, or **Why here?** inside any title. Explore [six alternative timelines](docs/VIEWER.md#understand-the-story-order) without losing your progress.
- **Compare orders.** Compare release order, the standard timeline and named alternatives side by side. Follow parallel stories and switch shows at the right episode for crossovers.
- **Explore the map.** Jump between chapters with the minimap, highlight Up Next and the five entries that follow or switch to a poster grid.
- **Resume on Plex or Silo.** Preview the next episode and time remaining. Up Next shows [TMDB and IMDb ratings](docs/DEPLOYMENT.md#optional-up-next-ratings) for the movie or episode when available. If your preferred service lacks a title, Watchpath offers the other when available.
- **Make it yours.** Each viewer gets their own progress, favourites, hidden franchises and settings. [Install Watchpath](docs/DEPLOYMENT.md#5-install-watchpath-on-a-phone-or-desktop) on your phone or desktop.

## Deploy directly from GitHub with Portainer

Use **Docker Standalone**. In Portainer, open **Stacks → Add stack**, name it `watchpath` and choose **Repository**. The public repository requires no GitHub token.

| Field | Value |
| --- | --- |
| Repository URL | `https://github.com/Sietsevdm/watchpath.git` |
| Repository reference | `refs/heads/main` |
| Authentication | Off |
| Compose path | `portainer-proxy.yml` for Nginx Proxy Manager on the same host, or `portainer.yml` for a published LAN port |

1. For the proxy stack, [set up the shared `proxy` network with Nginx Proxy Manager](docs/DEPLOYMENT.md#1-prepare-the-proxy-network) or set `PROXY_NETWORK` to your shared network’s name.
2. Add `PLEX_URL`, `SILO_URL` or both under **Environment variables**. Use server addresses the container can reach. [See examples and optional settings](docs/DEPLOYMENT.md#environment-variables).
3. **Deploy the stack** and wait for **healthy**. For the proxy stack, [forward your HTTPS hostname](docs/DEPLOYMENT.md#4-configure-nginx-proxy-manager) to `http://watchpath:8098`. For direct LAN access, open the Docker host’s address on port `8098`.
4. [Sign in with Plex or Silo](docs/VIEWER.md#connect-your-accounts). Keep Watchpath private and use HTTPS for sign-in.

**Already running Watchpath?** Pull and redeploy once to install 2.5.0. After that, [catalog updates](docs/DEPLOYMENT.md#catalog-updates) arrive automatically without a stack restart. Check the revision under **Settings → Data**. Maintainers can [check for new releases and publish catalog updates manually](docs/CATALOG.md).

**Also running Re-View?** [Re-View](https://github.com/Sietsevdm/Re-View#connect-watchpath) uses Watchpath’s public franchise catalog and reads progress directly from Plex and Silo. If you enabled sharing in Watchpath 2.4, see the [upgrade instructions](docs/DEPLOYMENT.md#update-watchpath).

[Full deployment guide](docs/DEPLOYMENT.md) · [Update an existing stack](docs/DEPLOYMENT.md#update-watchpath) · [Troubleshooting](docs/DEPLOYMENT.md#troubleshooting)

## Sources and license

Watchpath is [GPL-3.0](LICENSE). The catalog builds on [Jellyfin Doomsday](https://github.com/tjklint/jellyfin-doomsday) by tjklint and contributors. See [credits and third-party licenses](docs/DEVELOPMENT.md#credits-and-license), [timeline sources](TIMELINES.md) and [post-credit scene research](CREDITS.md). The last two guides may contain spoilers.
