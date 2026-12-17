# Watchpath

Read-only Plex and Silo watch orders for 23 franchises, 58 routes and 383 catalog entries. Use either service or connect both in one browser. No Watchpath account or manual checkmarks.

## Home

After sign-in the homepage shows your combined Plex and Silo progress. **Continue watching** follows the saved watch order for each franchise. Use the arrows to switch titles, open a service directly, or select the featured title to see the full order. The Watchpath logo returns home.

**Your franchises** includes partially watched seasons. **Explore** lists franchises you haven’t started, and **Completed** requires all catalog entries. Empty sections stay hidden. The progress bars count finished titles, so a partially watched first season can show zero finished titles. Search on Home finds franchises. Search within a franchise finds titles.

## Deploy directly from GitHub with Portainer

Use a **Docker Standalone** environment. Portainer pulls the Compose file from this public repository. Both variants run the bundled app on `node:24-alpine`. No local build, YAML upload, image registry login or relative path volumes are needed.

| Where is Nginx Proxy Manager (NPM)? | Compose path | NPM forwards to |
| --- | --- | --- |
| Same Docker host as Watchpath (recommended) | [portainer-proxy.yml](portainer-proxy.yml) | `http://watchpath:8098` over a shared network |
| Different host, or direct LAN access | [portainer.yml](portainer.yml) | Docker host LAN IP and published port, e.g. `http://192.168.1.50:8098` |

Deploy **one** variant. The walkthrough uses the same-host option and the example domain `watch.example.com`. Replace all example addresses with your own.

**Moving from an uploaded stack?** Record the existing environment variables and back up the old volume first. You can stage the new Git stack under a different stack name such as `watchpath-git`. Stop the old instance before switching traffic if the ports or network aliases conflict. Test the Git deployment before retiring the old one. A new stack name creates a separate volume. Watchpath ignores old manual checkmarks and never sends them to Plex or Silo.

### 1. Prepare the proxy network (same host only)

**Already using a Docker network named `proxy` for NPM?** Skip to step 2 (GitHub source). Leave `PROXY_NETWORK` unset. If an older stack explicitly sets it, remove that variable or change its value to `proxy` before redeploying.

1. In the NPM Docker environment, open **Networks**. If NPM uses another user-defined bridge, set `PROXY_NETWORK` to its exact name in step 3. If you need a new network, select **Add network**, name it `proxy`, choose **bridge**, leave **Internal** off and create it.
2. If NPM is not yet attached, open **Containers**, select the NPM application container and find **Connected networks**. Select `proxy` and click **Join network**. Keep the existing networks connected.
3. If NPM is stack-managed, a manual network join can disappear when its container is recreated. For a permanent connection, merge the following into the **NPM stack** in its source file. Use the actual NPM service name. Preserve any custom networks already in use. Keep `default` if it currently connects NPM to its database. Redeploy NPM and verify both connections.

```yaml
services:
  app:
    networks:
      - default
      - proxy
networks:
  proxy:
    external: true
```

This is a fragment for NPM. The Watchpath proxy stack already declares the network. Its lack of a published port is intentional.

### 2. Add the public GitHub source

Portainer can clone Watchpath without a GitHub account or access token. Leave **Authentication** off. If an existing source uses a saved credential, create a new public source or disable authentication on the Watchpath source.

In Portainer versions with **Sources**, open **Sources → Add new → Git repository**, or choose **Create new source** from the stack form. Enter the values below, save and use **Test Connection**. If your version shows repository fields directly in the stack form, enter the same values there in step 3.

| Git source field | Value |
| --- | --- |
| Source name | `watchpath-github` |
| Repository URL | `https://github.com/Sietsevdm/watchpath.git` |
| Authentication | Disabled |
| Skip TLS verification | Disabled |

### 3. Create the Git stack

1. Open your Docker environment, select **Stacks → Add stack**, name it `watchpath` and choose **Repository** or **Git repository**.
2. Select the saved source `watchpath-github` or fill in the Git fields above. Set **Repository reference** to `refs/heads/main` (select `main` if shown in a branch picker). Set **Compose path** to `portainer-proxy.yml` for the shared network, or `portainer.yml` for a published LAN port. Enter the filename alone. Leave additional paths empty.
3. Under **Environment variables**, click **Add an environment variable** for each applicable row. Enter the name and value separately without quotes. Configure at least one provider, or both for combined progress.

| Name | Example value | When to set it |
| --- | --- | --- |
| `PLEX_URL` | `http://192.168.1.100:32400` | Plex server base URL without `/web`. Use a claimed server accessible by the viewer's Plex account. Watchpath also needs outbound access to plex.tv. |
| `SILO_URL` | `https://silo.example.com` | Silo base URL without `/api/v2`. Set Silo's public URL so the browser can open the activation link. |
| `SILO_WEB_URL` | `https://silo.example.com` | Optional browser-facing Silo web address for title links. Defaults to `SILO_URL`. Set this if the container uses an internal hostname. |
| `PROXY_NETWORK` | `proxy` | Optional. Defaults to `proxy`. Set only for a differently named external network. |
| `SECURE_COOKIE` | `true` | Use true for HTTPS, including HTTPS terminated by NPM. Defaults to true in the proxy stack. Use false only for direct trusted LAN HTTP. |
| `WATCHPATH_PORT` | `8098` | Published stack only. Change the host port if occupied. The internal port stays 8098. |

Use provider addresses reachable **from the Watchpath container**. Localhost points back to Watchpath. Use valid HTTPS certificates where available and the final provider URL because redirects are rejected. Each viewer signs in later. No Plex or Silo account token belongs in the stack.

4. Leave **GitOps updates** off for the first deployment. Choose who can manage the stack, then click **Deploy the stack**.
5. In **Containers**, locate the Watchpath container and wait for **healthy**. For the proxy stack, confirm it shares the network from step 1 with NPM. For direct LAN access, visit `http://192.168.1.50:8098/health` using your Docker host IP and port. Expect `ok`.

### 4. Configure Nginx Proxy Manager

1. Create a DNS record for your Watchpath hostname pointing to **NPM**. For private access, use local DNS pointing to NPM's LAN address and a DNS-validated certificate for a domain you own. Keep the app behind your LAN, VPN or an appropriate NPM access list. Keep the NPM management port and Watchpath's backend port private.
2. In NPM open **Hosts → Proxy Hosts → Add Proxy Host**. On **Details**, use the following values.

| Field | Same Docker host | Separate hosts |
| --- | --- | --- |
| Domain Names | `watch.example.com` | `watch.example.com` |
| Scheme | `http` | `http` |
| Forward Hostname / IP | `watchpath` | Docker host LAN IP, e.g. `192.168.1.50` |
| Forward Port | `8098` | Published `WATCHPATH_PORT`, normally `8098` |
| Cache Assets | Off | Off |
| Websockets Support | Off | Off |

3. Under **SSL**, select an existing certificate covering the hostname or request a Let's Encrypt certificate. For a private hostname under a domain you control, use **DNS Challenge** and configure your DNS provider. HTTP validation requires public reachability on port 80. Enable **Force SSL**, optionally enable **HTTP/2**, accept the certificate terms if prompted, and save. No custom location or path rewrite is needed.
4. Open `https://watch.example.com/health` and check for `ok`. Open the site root, connect one provider, then add the second from the header. Check a movie you know is watched. The health endpoint verifies the web server only.

### Update and troubleshoot

- **Updates** — Open **Stacks → watchpath → Pull and redeploy** to fetch the latest main commit. Alternatively enable **GitOps updates → Polling** where available, for example every 15 minutes. Leave forced redeployment off. Keep the same stack name and its progress volume when redeploying. The first upgrade from memory-only sessions requires signing in again once. Keep the stack Git-connected for future updates.
- **Repository not found or authentication failed** — Check the repository URL, disable Git authentication and verify Portainer can reach github.com. Test the source again. A missing Compose file usually means the branch or root-relative filename is wrong.
- **External network not found or 502** — Compare the exact network name and both container memberships in Portainer. Recheck the upstream scheme and port. In the NPM container, localhost refers to NPM itself.
- **Sign-in loop** — Use the HTTPS URL when secure cookies are enabled. Disable proxy caching. Check that the provider is reachable from Watchpath and that the browser can reach the approval link.
- **504 during a large library scan** — Check provider connectivity first. If only long scans time out, add `proxy_read_timeout 300s;` in the proxy host's **Advanced** tab and save.

See [Portainer Git sources](https://docs.portainer.io/user/app-delivery/sources/git), [stack creation](https://docs.portainer.io/user/docker/stacks/add), [stack updates](https://docs.portainer.io/user/docker/stacks/edit), [NPM shared networking](https://nginxproxymanager.com/advanced-config/), [certificate challenges](https://letsencrypt.org/docs/challenge-types/).

## Connect and switch viewers

Choose Sign in, open the approval link and approve in Plex or Silo. Return to Watchpath. If prompted, select the existing Silo household viewer and enter its PIN if required. To add the other service, click the connected service name in the header. Connect only accounts belonging to the same person. Plex uses the authenticated account, without a separate Plex Home managed-user switcher.

### Settings and Up Next

Open the **Settings** gear beside your account to choose a preferred streaming service, change the watchlist view or manage your connections. Preferences save automatically. No new Portainer variables are required.

**Map** is the default. Switch to **Grid** for a compact poster view. Both use the same dark theme, accent colour and background artwork for each franchise. Use **Jump to next** to find the first unwatched title in the current order.

**Up Next** shows the first unwatched movie or series in the selected order. For a series, Watchpath checks the episodes available for that entry in season and episode order. It skips any episode watched on either service. The episode code and title appear beneath the series logo, and the buttons open that exact episode. If there are no episode records, a series link can still be available.

**Preferred streaming service** puts your choice first and highlights it in Up Next. When both services are connected, the initial choice is Plex. If the preferred service lacks the movie or episode, or its latest refresh failed, a matching link from the other service takes priority. This leaves your saved choice intact. A player sign-in or playback error after opening a link cannot trigger a fallback.

Watchpath saves both preferences on the existing `progress` volume and keeps your previous layout when upgrading. With Silo connected, the selected household viewer owns the preferences. With Plex alone, they follow the Plex account. Older Plex sessions and sign-ins where Plex did not return an account ID remember the choice for that session only. Sign in to Plex again to link a new choice to your account.

- Each movie or series has a button for every connected service. A dimmed button means Watchpath has no matching link in that service. A tick on a button shows that the service reported watch history.
- Select a poster, title or episode count to open details. Series show all matched episodes in season order, with separate Plex and Silo links when both are available. Older saved progress gains episode links after the first successful refresh.
- Links open Plex Web or your configured Silo site in a new tab. Each player may prompt for its own sign-in. Watchpath never includes credentials in these links or starts playback.

### Sessions and progress

**Stay signed in.** Each browser stays connected for up to 90 days from the last successful connection. Watchpath stores encrypted provider credentials and the last successful progress for each loaded franchise under `/home/node/sessions` on the existing `progress` volume. Local development uses `.watchpath-sessions` or `SESSION_DIR`. The random decryption key is held in an HttpOnly cookie. Keep the cookie, hostname and volume. Clearing cookies, private browsing, a different browser or changing a provider base URL can require signing in again. Service revocation or Silo PIN expiry can also require reconnecting.

Watchpath displays saved progress while refreshing. An unavailable provider keeps its last successful results with a timestamp. Successful reads replace saved progress, including titles marked unwatched in a provider. Sign out before sharing your device. Disconnect clears that service's local credentials and progress for this browser. Sign out clears both services. To revoke provider access, use the provider's authorized devices or sessions settings. Run one instance and keep the app private. Use HTTPS especially for PINs and session cookies. Provider tokens may grant broader permissions than Watchpath uses.

## Franchise orders

The alphabetical picker includes Power Universe, Dexter and The Walking Dead Universe. These three cover released live-action TV seasons through December 2026. Release order uses season premiere dates. The **Chronological** tab covers every entry in each of the 23 franchises. Earlier Story order selections carry over automatically. Whole seasons stay together, so overlapping stories and anthologies have approximate placements. See the [timeline notes and sources](TIMELINES.md) for each franchise. Series by series keeps each show together. The catalog excludes web shorts and unreleased seasons.

## Progress rules

- A ✓ beside a franchise in the dropdown means every catalog entry is watched across the connected services. Finishing a shorter route alone does not qualify. Saved marks appear on load while Watchpath checks other franchises in the background.

- The large check on a poster reflects combined completion. Both service buttons can show ticks on a partially watched season if each service reports at least one watched episode. Synced history can appear on both services even if you only played the title once.

- A movie counts once if either service marks it played. Matching uses modern Plex GUIDs and Silo catalog IDs (IMDb, TMDB or TVDB). Unmatched titles stay unchecked. Playback positions alone do not count.
- For TV, merge visible episode numbers within each season. A check requires every returned episode to be played and every explicitly listed season to be represented. For unrestricted shows, skip specials. Missing episodes on both servers, different edition numbering or incomplete libraries can affect completion. Counts refer to available episodes, not an external episode guide.
- Refresh runs every five minutes in visible tabs. Each connection caches its library for five minutes. Initial sync scans accessible movie and series metadata and reads episodes for matching shows in the selected franchise. Large libraries can take time. If a provider fails before its first successful load, the partial progress warning means only the responding provider contributes. Disconnect and reconnect if access expires.
- All provider media reads use GET. POST is used with providers only for sign-in, device polling, PIN verification and access-token renewal. No progress, playlist, request or playback writes. Posters, logos and backgrounds load from images.metahub.space by IMDb ID. Selected cast photos load from TVmaze.

## Development

Use Node 24 or newer. Set the environment variables and run `node server.mjs`. HOST and PORT override the default 0.0.0.0 and 8098. Run `node bundle.mjs` after source changes. Both generated stacks embed Brotli/base64 source and expand it into temporary storage on startup.

Run `python smoke.py` with Python Playwright and Edge installed. It exercises the bundle on loopback port 18099 using mock.cjs instead of provider network access. The test covers matching themes in both views, saved layout and service choices across sign-ins, exact Up Next episode links, automatic fallback, account isolation, split episodes, duplicate movies, read-only calls, disconnection, restart and outage handling, and mobile layouts for all orders. Live server compatibility still requires testing with actual accounts.

References include [Plex authentication](https://forums.plex.tv/t/authenticating-with-plex/609370), [Silo authentication](https://github.com/Silo-Server/silo-server/blob/e03023e/docs/auth-api.md) and [Silo v2 API](https://github.com/Silo-Server/silo-server/blob/e03023e/contracts/api/v2/openapi.json).

## Credits and license

GPL-3.0. Catalog adapted from [tjklint and contributors](https://github.com/tjklint/jellyfin-doomsday/tree/96e32cebf741208ebebbbd85f7dde1af11eee328/packs). Posters and backgrounds belong to their owners and are loaded remotely. The bundled sign-in marks identify Plex and Silo. The [Silo icon](https://github.com/Silo-Server/silo-server/blob/e03023ed2a479f2cf79477cf8dec9e41bd491c75/web/public/silo-icon-128.webp) comes from Silo Server.

Cast photos come from [TVmaze](https://www.tvmaze.com/). The bundled Big Shoulders Display font is distributed under the [SIL Open Font License](OFL.txt).
