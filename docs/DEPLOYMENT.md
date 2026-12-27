# Deploy Watchpath with Portainer

[Watchpath](../README.md) · [Environment variables](#environment-variables) · [Nginx Proxy Manager](#4-configure-nginx-proxy-manager) · [Updates](#update-watchpath) · [Troubleshooting](#troubleshooting)

Use **Docker Standalone** and a Git repository stack. Portainer pulls the Compose file from public GitHub. Both variants run the bundled app on `node:24-alpine` without a local build, YAML upload, image registry login or relative path volumes.

## Choose a Compose file

| Where is Nginx Proxy Manager (NPM)? | Compose path | NPM forwards to |
| --- | --- | --- |
| Same Docker host as Watchpath (recommended) | [portainer-proxy.yml](../portainer-proxy.yml) | `http://watchpath:8098` over a shared network |
| Different host, or direct LAN access | [portainer.yml](../portainer.yml) | Docker host LAN IP and published port, e.g. `http://192.168.1.50:8098` |

Deploy **one** variant. The walkthrough uses the same-host option and the example domain `watch.example.com`. Replace all example addresses with your own.

> [!IMPORTANT]
> Keep Watchpath behind your LAN, VPN or an appropriate NPM access list. Use HTTPS for sign-in, PINs and session cookies. Run a single instance and keep the NPM management port and Watchpath backend port private.

### Moving from an uploaded stack

Record the existing environment variables and back up the old volume first. You can stage the new Git stack under a different stack name such as `watchpath-git`. Stop the old instance before switching traffic if the ports or network aliases conflict. Test the Git deployment before retiring the old one. A new stack name creates a separate volume. Watchpath ignores old manual checkmarks and never sends them to Plex or Silo.

## 1. Prepare the proxy network

**Same Docker host only.** If NPM already uses a Docker network named `proxy`, [continue to the Git source](#2-add-the-public-github-source) and leave `PROXY_NETWORK` unset. If an older stack overrides it, remove that variable or set its value to `proxy`. For a published LAN port, skip this step entirely.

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

## 2. Add the public GitHub source

Portainer can clone Watchpath without a GitHub account or access token. Leave **Authentication** off. If an existing source uses a saved credential, create a new public source or disable authentication on the Watchpath source.

In Portainer versions with **Sources**, open **Sources → Add new → Git repository**, or choose **Create new source** from the stack form. Enter the values below, save and use **Test Connection**. If your version shows repository fields directly in the stack form, enter the same values there in step 3.

| Git source field | Value |
| --- | --- |
| Source name | `watchpath-github` |
| Repository URL | `https://github.com/Sietsevdm/watchpath.git` |
| Authentication | Disabled |
| Skip TLS verification | Disabled |

## 3. Create the Git stack

1. Open your Docker environment, select **Stacks → Add stack**, name it `watchpath` and choose **Repository** or **Git repository**.
2. Select the saved source `watchpath-github` or fill in the Git fields above. Set **Repository reference** to `refs/heads/main` (select `main` if shown in a branch picker). Set **Compose path** to `portainer-proxy.yml` for the shared network, or `portainer.yml` for a published LAN port. Enter the filename alone. Leave additional paths empty.
3. Under **Environment variables**, click **Add an environment variable** for each applicable row. Enter the name and value separately without quotes. Configure at least one provider, or both for combined progress.

### Environment variables

Use server addresses **reachable from the Watchpath container**. Localhost points back to Watchpath. Enter the final URL with a valid HTTPS certificate where available. Watchpath rejects redirects. Viewers sign in through the app, so keep Plex and Silo tokens out of the stack.

| Name | Example value | When to set it |
| --- | --- | --- |
| `PLEX_URL` | `http://192.168.1.100:32400` | For Plex, use a claimed server accessible by the viewer’s Plex account. Omit `/web`. Watchpath also needs outbound access to plex.tv. |
| `SILO_URL` | `https://silo.example.com` | For Silo, omit `/api/v2`. Configure Silo’s public URL so the browser can open the activation link. |
| `SILO_WEB_URL` | `https://silo.example.com` | Optional browser address for Silo title links. Defaults to `SILO_URL`. Set this if Watchpath uses an internal hostname to reach Silo. |
| `TMDB_API_KEY` | Leave blank by default | Optional [TMDB API key or API Read Access Token](https://developer.themoviedb.org/docs/authentication-application) for missing TMDB scores. Enter the value without a Bearer prefix. |
| `OMDB_API_KEY` | Leave blank by default | Optional [OMDb key](https://www.omdbapi.com/apikey.aspx) for missing IMDb scores. |
| `PROXY_NETWORK` | `proxy` | Proxy stack only. Defaults to `proxy`. Set this if the external network has a different name. |
| `CATALOG_AUTO_UPDATE` | `true` | Optional. Automatically check the public Watchpath catalog on startup and every six hours. Set to `false` for manual checks only. |
| `SECURE_COOKIE` | `true` | Set to `true` for HTTPS, including HTTPS terminated by NPM. Defaults to `true` in the proxy stack and `false` in the published stack. Use `false` only for direct trusted LAN HTTP. |
| `WATCHPATH_PORT` | `8098` | Published stack only. Change the host port if occupied. The internal port stays `8098`. |
| `WATCHPATH_SYNC_SECRET` | Leave blank by default | Optional secret shared with your Re-View server. Use at least 32 random characters. |

### Optional Re-View progress

Watchpath 2.4.0 lets viewers share their latest synced progress with [Re-View](https://github.com/Sietsevdm/Re-View). Use one trusted pair of installations connected to the same Plex and Silo servers. Different Silo installations can assign the same IDs to unrelated viewers.

1. Generate a fresh secret for this pair only, for example with `openssl rand -hex 32`. Keep it out of Git, logs and browser code. Anyone with this secret and a viewer’s IDs can request that viewer’s shared progress.
2. Set `WATCHPATH_SYNC_SECRET` to that same value in both stacks. Leaving it blank or providing fewer than 32 characters after trimming disables the endpoint and hides the sharing controls.
3. In Re-View, set `WATCHPATH_URL` to the Watchpath address reachable from the Re-View container. Use HTTPS or a trusted private container network. If using an internal address, set `WATCHPATH_PUBLIC_URL` to the HTTPS address viewers open.
4. Redeploy both stacks. Each viewer can now [choose which services to share](VIEWER.md#share-progress-with-re-view) and run **Sync now** in Watchpath.

Re-View requests saved progress directly from Watchpath with an authenticated `POST /integrations/re-view/progress`. The request uses keyed identifiers for the signed-in viewer. Watchpath reads only the shared copies for those identifiers. This request never starts a library scan or opens a browser session.

Watchpath stores encrypted `.review` files on the `progress` volume, scoped to the secret, service address and verified viewer. Protect the volume and its backups. To rotate the secret, set a new value in both stacks and redeploy. Changing the secret or service address isolates old copies without deleting them. Viewers need to opt in again under the new configuration.

### Optional Up Next ratings

Watchpath reads ratings supplied by Plex and Silo during normal sync. No extra credentials are needed for those scores. After updating, use **Settings → Connections → Sync now** to refresh older saved data.

If a score is missing, add either or both keys above in Portainer and redeploy. Keep the keys out of Git. Only configured services receive lookups for missing scores on the displayed movie or episode. The server sends public title identifiers and, for an episode, its season and number. It keeps viewer accounts and playback positions private. Successful lookups are cached in memory for a day. Missing results and errors are retried on demand after five minutes. Leave both variables empty to disable all external ratings lookups.

### Deploy and check health

1. Leave **GitOps updates** off for the first deployment. Choose who can manage the stack, then click **Deploy the stack**.
2. In **Containers**, locate the Watchpath container and wait for **healthy**. For the proxy stack, confirm it shares the network from step 1 with NPM.
3. For direct LAN access, visit `http://192.168.1.50:8098/health` using your Docker host IP and port. Expect `ok`. Open the site root and [connect a service](VIEWER.md#connect-your-accounts).

## 4. Configure Nginx Proxy Manager

Skip this section for direct LAN access. To use NPM with a published port on another host, set `SECURE_COOKIE=true` in Watchpath and forward requests over the private network.

1. Create a DNS record for your Watchpath hostname pointing to **NPM**. For private access, use local DNS pointing to NPM’s LAN address and a DNS-validated certificate for a domain you own.
2. In NPM open **Hosts → Proxy Hosts → Add Proxy Host**. On **Details**, use the following values.

| Field | Same Docker host | Separate hosts |
| --- | --- | --- |
| Domain Names | `watch.example.com` | `watch.example.com` |
| Scheme | `http` | `http` |
| Forward Hostname / IP | `watchpath` | Docker host LAN IP, e.g. `192.168.1.50` |
| Forward Port | `8098` | `WATCHPATH_PORT`, normally `8098` |
| Cache Assets | Off | Off |
| Websockets Support | Off | Off |

### Enable HTTPS

1. Under **SSL**, select a certificate covering the hostname or request a Let’s Encrypt certificate. For a private hostname under a domain you control, use **DNS Challenge** and configure your DNS provider. HTTP validation requires public reachability on port 80.
2. Enable **Force SSL**, optionally enable **HTTP/2**, accept the certificate terms if prompted and save. No custom location or path rewrite is needed.
3. Open `https://watch.example.com/health` and check for `ok`. This endpoint verifies the web server only.
4. Open the site root, [connect a service](VIEWER.md#connect-your-accounts) and check a movie you know is watched. Add the other service from the header if you use both.

## 5. Install Watchpath on a phone or desktop

Open your HTTPS Watchpath address in a browser. The same Portainer stack serves the app, icons and manifest. There are no additional environment variables or proxy rules.

1. Open **Settings → Data → Install Watchpath**. Choose **Install on this device** if shown, or use the browser’s **Install app** command. On iPhone or iPad, use **Share → Add to Home Screen** in Safari.
2. Launch Watchpath from the new icon. Sign in if your device keeps installed apps in a separate browser session.
3. If installation is missing, verify the certificate and HTTPS address. An ordinary HTTP LAN address does not support installation. See [browser installation requirements](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).

Watchpath needs a connection to your server. Its service worker caches only a self-contained offline notice. It leaves accounts, artwork and progress out of the offline cache.

## Update Watchpath

Upgrading from 2.1.x or earlier requires one **Pull and redeploy** to install the updater. Keep the same stack name, Compose path and `progress` volume. No new environment variable or GitHub token is required.

### Catalog updates

Starting with 2.2.0, Watchpath checks [the public catalog manifest](https://github.com/Sietsevdm/watchpath/blob/main/data/manifest.json) about ten seconds after startup and every six hours. Leave Portainer GitOps polling off if you only want catalog updates. Allow outbound HTTPS to `raw.githubusercontent.com` from the Watchpath container.

- **Settings → Data → Catalog** shows the installed revision, last check and result. **Check catalog** checks immediately, including when automatic checks are disabled. Repeated requests within 30 seconds share a result. The catalog is shared by all viewers. **Sync now** separately refreshes personal playback history.
- A new revision can update franchises, orders, episode data, dates, source notes, cast and portraits. It downloads changed JSON files from this repository and verifies their checksums and relationships before activating them together. No code, environment variables or account data are exchanged with the catalog feed.
- The server uses a compatible revision immediately. An open page refreshes on its next progress or dashboard request after any open details panel closes. Refresh your browser to see changes sooner. No stack redeployment or sign-in is required.
- The last valid download lives in `/home/node/sessions/catalog-cache.json` on the existing `progress` volume. If GitHub is unreachable or a download is invalid, Watchpath keeps serving the active catalog. Automatic checks retry download or storage failures after 15 minutes. A missing or unreadable cache falls back to the bundled catalog on restart.
- To disable scheduled checks, set `CATALOG_AUTO_UPDATE=false` and redeploy for that configuration change. This keeps the saved revision. Future incompatible catalog formats require an app upgrade.

### App updates

**Check for updates** in **Settings → Data** compares the installed version with [version.json on the main branch](https://raw.githubusercontent.com/Sietsevdm/watchpath/main/version.json). The app version check runs on request and sends no provider credentials or watch history. It caches successful checks for five minutes. Checking never deploys an update.

1. Open **Stacks → watchpath → Pull and redeploy** to fetch the latest main commit. Keep the same stack name and its `progress` volume to preserve saved sessions and preferences.
2. Wait for the container to become healthy and refresh Watchpath. The first upgrade from memory-only sessions requires signing in again once.
3. Verify the installed version under **Settings → Data**.

Keep the stack connected to Git for future updates. For automatic stack redeployments you can enable **GitOps updates → Polling** where available, for example every 15 minutes. Leave forced redeployment off.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Repository missing or authentication failed | Check the URL, disable Git authentication, verify that Portainer can reach github.com and test the source again. |
| Compose file missing | Check the branch and use the exact filename at the repository root. |
| External network not found | Compare the network name under **Networks** with `PROXY_NETWORK`. Remove an old `watchpath_proxy` override if your network is `proxy`. |
| 502 from NPM | Check both containers’ network memberships, the upstream scheme and the forward port. Localhost in the NPM container refers to NPM itself. |
| Sign-in loop | Use HTTPS when secure cookies are enabled. Disable proxy caching. Check that Watchpath can reach the provider and your browser can reach the approval link. |
| 504 during a large scan | Check provider connectivity first. If only long scans time out, add `proxy_read_timeout 300s;` in the proxy host’s **Advanced** tab and save. |

See [Portainer Git sources](https://docs.portainer.io/user/app-delivery/sources/git), [stack creation](https://docs.portainer.io/user/docker/stacks/add), [stack updates](https://docs.portainer.io/user/docker/stacks/edit), [NPM shared networking](https://nginxproxymanager.com/advanced-config/), [certificate challenges](https://letsencrypt.org/docs/challenge-types/).
