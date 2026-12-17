# Watchpath

Read-only Plex and Silo watch orders for 68 franchises, 173 routes and 739 catalog entries. Use either service or connect both in one browser. No Watchpath account or manual checkmarks.

## Find a franchise

Use **Home**, **Franchises**, **Timeline** and **Settings** in the permanent navigation bar. On phones the bar sits at the bottom of the screen.

- **Franchises** replaces the dropdown. Search by franchise, movie or show, including spin-offs. Both *Harry Potter* and *Fantastic Beasts* find **Wizarding World**. For example, searching for *Better Call Saul* finds Breaking Bad. Filter by progress or open **Hidden** to restore a franchise.
- Select the star on a card or watchlist banner to add a **Favourite**. Pinned franchises appear first on Home and in the **Favourites** filter. Select the star again to unpin one. Hidden and completed filters still apply. Restoring a hidden franchise preserves its star. Each viewer has their own favourites.
- Home and Franchises use the same backdrops and centered logo artwork. Arrowverse pairs the Arrow and The Flash logos. Alien & Predator uses the AVP logo. If no logo loads, the franchise name appears in its place.
- Hover briefly over a card or use the **…** button to preview the next movie or episode. The preview shows time remaining and direct playback links when available. Press Escape or use the close button to dismiss it. The progress line under each card combines the watched count and remaining time.
- The logo in the top bar opens the franchise list or timeline picker. A checkmark beside it means the entire franchise is complete. The same logo heads the story timeline and completed watchlists. Up Next keeps the artwork for the next movie or series.
- Select the crossed-out eye on a Home card, a Franchises card or a watchlist to hide that franchise for your viewer. On desktop, hover over the card or focus it to reveal the controls. The franchise disappears from Home, search and browsing. Use **Undo** immediately, or restore it later in **Franchises → Hidden** or **Settings → Franchises**. Your progress and favourite status stay saved. Direct links still work.
- **Settings → Franchises → Hide completed franchises** hides completed entries from the franchise browser and Home. Turn it off to see them again.
- **Settings → Playback → Default watch order** sets Release or Chronological for this viewer. Changing the default resets individual order choices. Choosing another order on a franchise saves that override for the viewer. Earlier browser-only order choices are superseded by these viewer settings.

Back and Forward restore your position, search, filters and map zoom while the tab stays open. Reloading or switching viewers clears this navigation history.

## Title details and page controls

Select a poster or title in Map or Grid to open its details. The panel combines artwork, playback links, story dates, available credit indicators and a selection of cast members. Select the expand icon for a larger panel. Series cast lists cover the show as a whole and can include actors from other seasons. Portraits use initials when a photo is unavailable. Opening an episode from Next 5 or the timeline highlights the selected row. On phones, pull down on the handle to dismiss the details sheet.

Use the sticky toolbar to change watch order, switch between Map and Grid, or filter titles. **Chapters** jumps to a chapter in the current filter and shows progress for the full chapter. Completed chapters have a checkmark. The progress bar is visible even when the chapter is collapsed.

On phones, tap the current order in the toolbar to open **Watchlist options**. Choose an order, filter, layout or **Focus mode**. Focus highlights Up Next and the next five unwatched entries in either layout. Scroll away from Up Next and a floating button will take you back.

In Map view, the minimap tracks your position in the filtered order. White marks your location, colour marks watched titles and a taller coloured bar marks Up Next. Click or drag along the strip, use the arrow keys, or open **Map overview** to jump to a specific title. The overview marks completed chapters. Hovering over a poster or focusing it highlights the connecting paths.

A play badge marks Up Next. A pause badge identifies other titles in progress, and a checkmark marks watched titles. Hover over a service logo or focus it with the keyboard for its action and status. A grey logo with a dashed border means there is no direct link. A small check on a logo means that service reports the title as watched.

Select **Next 5**, **Story paths** or a chapter name to collapse or reopen that section. **Collapse all** and **Expand all** apply to the chapters in the current filter. The compact map still shows every title matching your filter.

Watchpath saves these choices for each viewer on the existing `progress` volume. They return after a refresh, a restart or signing back in with the same viewer. Map and Grid share your choices. Next 5 and Story paths are saved per franchise, chapters per watch order, and Cast, Episodes and Character debuts per title. Jumping to a title or opening a specific episode temporarily reveals it without changing your saved choices.

While Watchpath retrieves your progress, the loading screen shows the selected franchise logo. Saved progress stays visible during refreshes. The glow around each poster uses the displayed artwork. The device’s reduced motion setting turns off the shimmer, transitions and animations.

## Story paths and credits

Open **Timeline** from a watchlist to explore that franchise, or from Home to choose one. Search by story year, title or episode code such as `S02E09`. Expand an episode timeline to see where each episode fits. Library matches link to details and streaming services. Entries from the public guide alone have no streaming link.

The numbered points always follow **Chronological**, even on a release-order map. Select a point to open its title, a track name to focus on one story, or an event below the map to locate a crossover. Scroll horizontally or use the arrows. Dashed connectors show selected crossovers and branches. Separate tracks can represent alternate continuities. Dates can be approximate or cover a whole season. See [timeline sources](TIMELINES.md).

Credit labels indicate bonuses during the credits, after them, both or audio only. They can include clips, photos and other extras. Only confirmed extras receive a badge. Episode coverage is selective. A missing label does not guarantee that you can skip the credits. Editions may vary. [Credit research and sources](CREDITS.md) may contain spoilers.

## Home

After sign-in the homepage shows your combined Plex and Silo progress. **Continue watching** prioritizes partially watched movies and episodes in your saved watch order. When there is no saved playback position, it looks for the next unwatched entry. Use the arrows to switch titles, open a service directly, or select the featured title to see the full order. The Watchpath logo returns home.

**Your franchises** includes partially watched seasons. **Explore** lists franchises you haven’t started, and **Completed** requires all catalog entries. Empty sections stay hidden. The progress bars count finished titles, so a partially watched first season can show zero finished titles. Search on Home finds franchises. Search within a franchise finds titles.

### Playback and time remaining

- A progress bar and **Resume in Plex** or **Resume in Silo** show where a player stopped. Select the service with the saved position to open that movie or episode. The player controls resuming and may ask you to press Play. Watchpath never copies positions between services.
- When both players report a position, the summary uses the furthest one. Completion on either service takes precedence. Partial playback reduces the time left without adding a checkmark.
- Home shows time left for the full franchise after its first sync. Inside a franchise the total follows the chosen order. It counts each movie or episode once, even when a season is split into several steps. **≈** means some runtimes come from the catalog. **At least** means some runtimes are missing. **Time unavailable** means there is no usable total.
- Season covers and backgrounds use season artwork or episode stills where available. Open a series to see thumbnails and service links. Missing images fall back to title artwork. Map paths light up with completion. Home and franchise banners use still images. Use the arrows or dots to change the featured title on Home. Gradients adapt to bright artwork where the image host allows it. A fixed gradient protects readability elsewhere.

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

### 5. Install Watchpath on a phone or desktop

Open your HTTPS Watchpath address in a browser. The same Portainer stack serves the app, icons and manifest. There are no additional environment variables or proxy rules.

1. Open **Settings → Data → Install Watchpath**. Choose **Install on this device** if shown, or use the browser’s **Install app** command. On iPhone or iPad, use **Share → Add to Home Screen** in Safari.
2. Launch Watchpath from the new icon. Sign in if your device keeps installed apps in a separate browser session.
3. If installation is missing, verify the certificate and HTTPS address. An ordinary HTTP LAN address does not support installation. See [browser installation requirements](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).

Watchpath needs a connection to your server. Its service worker caches only a self-contained offline notice. It leaves accounts, artwork and progress out of the offline cache.

### Update and troubleshoot

- **Check for updates** in **Settings → Data** compares the installed version with [version.json on the main branch](https://raw.githubusercontent.com/Sietsevdm/watchpath/main/version.json). The server contacts GitHub only when asked and sends no provider credentials or watch history. It caches successful checks for five minutes. Checking never deploys an update.
- **Updates** — Open **Stacks → watchpath → Pull and redeploy** to fetch the latest main commit. Alternatively enable **GitOps updates → Polling** where available, for example every 15 minutes. Leave forced redeployment off. Keep the same stack name and its progress volume when redeploying. The first upgrade from memory-only sessions requires signing in again once. Keep the stack Git-connected for future updates.
- **Repository not found or authentication failed** — Check the repository URL, disable Git authentication and verify Portainer can reach github.com. Test the source again. A missing Compose file usually means the branch or root-relative filename is wrong.
- **External network not found or 502** — Compare the exact network name and both container memberships in Portainer. Recheck the upstream scheme and port. In the NPM container, localhost refers to NPM itself.
- **Sign-in loop** — Use the HTTPS URL when secure cookies are enabled. Disable proxy caching. Check that the provider is reachable from Watchpath and that the browser can reach the approval link.
- **504 during a large library scan** — Check provider connectivity first. If only long scans time out, add `proxy_read_timeout 300s;` in the proxy host's **Advanced** tab and save.

See [Portainer Git sources](https://docs.portainer.io/user/app-delivery/sources/git), [stack creation](https://docs.portainer.io/user/docker/stacks/add), [stack updates](https://docs.portainer.io/user/docker/stacks/edit), [NPM shared networking](https://nginxproxymanager.com/advanced-config/), [certificate challenges](https://letsencrypt.org/docs/challenge-types/).

## Connect and switch viewers

Choose Sign in, open the approval link and approve in Plex or Silo. Return to Watchpath. If prompted, select the existing Silo household viewer and enter its PIN if required. To add the other service, click the connected service name in the header. Connect only accounts belonging to the same person. Plex uses the authenticated account, without a separate Plex Home managed-user switcher.

### Settings and Up Next

Use **Appearance** to choose Map or Grid and **Playback** to choose your preferred service and default order. **Franchises** manages visibility. **Connections** shows Plex and Silo status, last successful sync and visible library names. Some servers do not expose library names. **Data** shows the installed version, update check and app installation options. Preferences save automatically. No new Portainer variables are required.

The four totals at the top of Settings use the viewer’s synced franchises, including hidden ones. Estimated watch time uses runtimes for completed movies and episodes and saved positions for unfinished ones. Each movie or episode counts once across providers and orders. Replays do not add hours. Episodes remaining counts unwatched episodes available in linked libraries. The sync count indicates how much of the catalog is included.

**Map** is the default. Switch to **Grid** for a compact poster view. Both use the same dark theme, accent colour and background artwork for each franchise. Use **Jump to next** to find the first unwatched title in the current order.

**Up Next** shows the first unwatched movie or series in the selected order. For a series, Watchpath checks the episodes available for that entry in season and episode order. It skips any episode watched on either service. The episode code and title appear beneath the series logo, and the buttons open that exact episode. If there are no episode records, a series link can still be available.

**Next 5** shows the next five unwatched movies or episodes after Up Next, in your selected watch order. It follows episode crossovers and skips anything completed on either service. A season or series occupies one place if there are no episode records. Open a card for details or use its service buttons to go straight to playback. The row shortens as you reach the end of the order.

**Compare** shows release and story position side by side. Switch between the two without changing your watchlist, filter to **Moved only**, or select a title to follow it between orders. Arrows indicate how many places earlier or later it appears in the story. A split season ranks at its first appearance. Expand it to see each step. Use the button at the bottom to apply a different order.

**Map zoom** changes the size of the poster path from 60% to 140%. Select the percentage to reset. **Full map** fits the current selection into a compact poster overview. Follow the numbered rows back and forth and select a poster to jump to that title. The Grid view and your browser zoom are unaffected.

**Preferred streaming service** puts your choice first and highlights it in Up Next. When both services are connected, the initial choice is Plex. If the preferred service lacks the movie or episode, or its latest refresh failed, a matching link from the other service takes priority. This leaves your saved choice intact. A player sign-in or playback error after opening a link cannot trigger a fallback.

Watchpath saves viewer preferences on the existing `progress` volume and keeps your previous layout when upgrading. With Silo connected, the selected household viewer owns the preferences. With Plex alone, they follow the Plex account. Older Plex sessions and sign-ins where Plex did not return an account ID remember the choice for that session only. Sign in to Plex again to link a new choice to your account.

- Each movie or series has a button for every connected service. A dimmed button means Watchpath has no matching link in that service. A tick on a button shows that the service reported watch history.
- Select a poster, title or episode count to open details. Series show all matched episodes in season order, with separate Plex and Silo links when both are available. Older saved progress gains episode links after the first successful refresh.
- Links open Plex Web or your configured Silo site in a new tab. Each player may prompt for its own sign-in. Watchpath never includes credentials in these links or starts playback.

### Refresh watch progress

Under **Settings → Connections**, **Sync now** reads the latest watch history from all connected services immediately, bypassing the five-minute cache. It never writes to Plex or Silo. The time beside each service is its last successful full library sync for this session, shown in your device’s local time. You can leave Settings while a sync runs.

If one service fails, Watchpath keeps its previous progress and timestamp, updates any service that responded, and shows a warning. Check the connection and select **Sync now** again to retry. The account button also shows the timestamps on hover or keyboard focus.

### Sessions and progress

**Stay signed in.** Each browser stays connected for up to 90 days from the last successful connection. Watchpath stores encrypted provider credentials and the last successful progress for each loaded franchise under `/home/node/sessions` on the existing `progress` volume. Local development uses `.watchpath-sessions` or `SESSION_DIR`. The random decryption key is held in an HttpOnly cookie. Keep the cookie, hostname and volume. Clearing cookies, private browsing, a different browser or changing a provider base URL can require signing in again. Service revocation or Silo PIN expiry can also require reconnecting.

Watchpath displays saved progress while refreshing. An unavailable provider keeps its last successful results with a timestamp. Successful reads replace saved progress, including titles marked unwatched in a provider. Sign out before sharing your device. Disconnect clears that service's local credentials and progress for this browser. Sign out clears both services. To revoke provider access, use the provider's authorized devices or sessions settings. Run one instance and keep the app private. Use HTTPS especially for PINs and session cookies. Provider tokens may grant broader permissions than Watchpath uses.

## Franchise orders

**Release order** is the default. **Chronological** follows the story timeline. **Series by series**, where available, keeps each show together. The franchise browser is alphabetical.

Ten timelines split seasons around key events or story periods. These are Star Wars, The Walking Dead Universe, Power Universe, Breaking Bad, The Vampire Diaries, Arrowverse, NCIS, Stargate, American Horror Story and Tremors. Consecutive episodes appear as one step. Select its episode count to see the individual episodes from your libraries. Home counts whole catalog entries, while the watchlist counts the steps in the selected order.

The catalog covers primarily English-language, live-action franchises. Animated films, shows and episodes are excluded. Live-action productions using visual effects or puppets remain. Newly added franchises require a documented difference between story and release order. Some existing franchises now have the same order in both views. See [timeline notes and sources](TIMELINES.md) for the placement decisions, approximate overlaps and separate continuities.

## Progress rules

- A ✓ beside a franchise in the franchise browser means every catalog entry is watched across the connected services. Finishing a shorter route alone does not qualify. Saved marks appear on load while Watchpath checks other franchises in the background.

- The large check on a poster reflects combined completion. Both service buttons can show ticks on a partially watched season if each service reports at least one watched episode. Synced history can appear on both services even if you only played the title once.

- A movie counts once if either service marks it played. Matching uses modern Plex GUIDs and Silo catalog IDs (IMDb, TMDB or TVDB). Unmatched titles stay unchecked. Playback positions alone do not count.
- For TV, merge visible episode numbers within each season. A check requires every returned episode to be played and every explicitly listed season to be represented. Watchpath skips specials unless the guide lists them, such as the Endeavour pilot. It recognizes Spartacus: Gods of the Arena as a standalone show or as Spartacus specials 1–6. Short Treks supports both single-season and two-season numbering. Twin Peaks: The Return and Wet Hot American Summer: Ten Years Later can match standalone series or seasons 3 and 2 of their respective originals. Missing episodes on both servers, different edition numbering or incomplete libraries can affect completion. Counts refer to available episodes, not an external episode guide.
- Refresh runs every five minutes in visible tabs. Each connection caches its library for five minutes. Initial sync scans accessible movie and series metadata and reads episodes for matching shows in the selected franchise. Large libraries can take time. If a provider fails before its first successful load, the partial progress warning means only the responding provider contributes. Disconnect and reconnect if access expires.
- All provider media reads use GET. POST is used with providers only for sign-in, device polling, PIN verification and access-token renewal. No progress, playlist, request or playback writes. Public artwork loads from images.metahub.space and static.tvmaze.com. Provider artwork is fetched through Watchpath for the connected session. Provider credentials and signed image URLs stay on the server.

## Development

Use Node 24 or newer. Set the environment variables and run `node server.mjs`. HOST and PORT override the default 0.0.0.0 and 8098. For a release, update the numeric major.minor.patch in `version.json`. Run `node bundle.mjs` after source changes and commit both generated stacks. Both generated stacks embed Brotli/base64 source and expand it into temporary storage on startup.

Run `node test.mjs` to validate cast coverage, route coverage, episode ranges, order comparison, the queue, merged playback and remaining time. Run `node settings.test.mjs` to check viewer statistics, deduplication and update checks. Run `python smoke.py` with Python Playwright and Edge installed. It exercises the bundle on loopback port 18099 using mock.cjs instead of provider network access. The test covers loading placeholders, title panels, reduced motion, collapsible chapters, favourites, map zoom, order comparison, episode links in Next 5, the PWA assets and offline cache, artwork isolation, playback positions, matching themes in both views, saved layout and service choices across sign-ins, exact Up Next episode links, automatic fallback, account isolation, split episodes, duplicate movies, read-only calls, disconnection, restart and outage handling, and mobile layouts for all orders. Live server compatibility still requires testing with actual accounts.

References include [Plex authentication](https://forums.plex.tv/t/authenticating-with-plex/609370), [Silo authentication](https://github.com/Silo-Server/silo-server/blob/e03023e/docs/auth-api.md) and [Silo v2 API](https://github.com/Silo-Server/silo-server/blob/e03023e/contracts/api/v2/openapi.json).

## Credits and license

GPL-3.0. Catalog adapted from [tjklint and contributors](https://github.com/tjklint/jellyfin-doomsday/tree/96e32cebf741208ebebbbd85f7dde1af11eee328/packs). Posters and backgrounds belong to their owners and are loaded remotely. The bundled sign-in marks identify Plex and Silo. The [Silo icon](https://github.com/Silo-Server/silo-server/blob/e03023ed2a479f2cf79477cf8dec9e41bd491c75/web/public/silo-icon-128.webp) comes from Silo Server.

Franchise logos identify their respective titles and belong to their owners. Most load from MetaHub. Watchpath bundles five marks from Wikimedia Commons for [Marvel](https://commons.wikimedia.org/wiki/File:Marvel_logo_%28version_2%29.svg), [DC](https://commons.wikimedia.org/wiki/File:DC_Comics_logo.svg), [MonsterVerse](https://commons.wikimedia.org/wiki/File:MonsterVerse_logo.svg), [The Lord of the Rings](https://commons.wikimedia.org/wiki/File:The_Lord_of_the_Rings_logo.svg) and [Wizarding World](https://commons.wikimedia.org/wiki/File:Wizarding_World_logo.svg). The MonsterVerse file contains the PNG extracted from the source SVG. Some marks use CSS colour adjustments for contrast on dark backgrounds.

[TVmaze](https://www.tvmaze.com/) supplies series cast and character names, portraits, season artwork and episode metadata. Watchpath selects and reformats these records for `cast.json`, `portraits.json`, `episodes.json` and the corresponding catalog fields. These adapted data remain under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) per [TVmaze’s terms](https://www.tvmaze.com/api#licensing). Movie cast lists, supplemental series credits, movie runtime estimates and additional movie identifiers use [Cinemeta](https://v3-cinemeta.strem.io/).

The display fonts are bundled locally under the SIL Open Font License. See the licenses for [Big Shoulders Display](OFL.txt), [Cinzel](cinzel-OFL.txt), [Orbitron](orbitron-OFL.txt) and [Barlow Condensed](barlowcondensed-OFL.txt).
