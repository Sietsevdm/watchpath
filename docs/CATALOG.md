# Catalog research and publication

The catalog feed and application releases are independent. Watchpath 2.2.0 and later can apply compatible data releases without restarting. The app checks the public manifest every six hours by default. See [server updates](DEPLOYMENT.md#catalog-updates).

## Discovery

The [catalog workflow](https://github.com/Sietsevdm/watchpath/actions/workflows/catalog.yml) runs daily at 03:17 UTC. Open **Actions → Watchpath catalog → Run workflow** to test a scan. The default manual run reports changes without committing them. Select **Publish verified episode additions** to publish eligible additions after the checks pass.

- **Movies** — The scanner looks up existing IMDb identifiers in [Wikidata](https://www.wikidata.org/wiki/Wikidata:Main_Page). It checks linked series and media franchises for English-language film releases in this calendar year and the previous two years. Membership suggests candidates only. Reboots, crossovers, missing identifiers and incomplete records can make these matches ambiguous or incomplete.
- **Episodes** — The scanner matches [TVmaze](https://www.tvmaze.com/api) series by IMDb ID and checks other available identifiers. It can extend an existing, researched linear season when its boundary matches and newly aired regular episodes are consecutive. It rejects ambiguous numbering, specials, future releases, incomplete dates and unsafe matches. It preserves the existing watch orders and review dates.
- **Research queue** — The run summary lists possible movies, new seasons, conflicting counts, split orders, uncertain storylines and source failures. An unavailable source does not erase existing data. The discovery job handles clear episode extensions. A second GitHub Actions workflow researches story placement.

Both publishers use the built-in GitHub token for the final push. Repository rules must permit writes to `main`. No Plex, Silo or Portainer credentials are involved. GitHub may [disable scheduled workflows after 60 days without repository activity](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Re-enable the workflow from Actions if necessary.

## Hosted Codex research

[Watchpath Codex research](https://github.com/Sietsevdm/watchpath/actions/workflows/research.yml) runs daily at **08:15 Europe/Amsterdam**, including daylight saving time. Both workflows run on GitHub-hosted Linux runners. Neither needs a computer at home or access to a Watchpath server. Anyone deploying the public Watchpath catalog receives the published updates automatically. **Only the repository maintainer needs to set this up.**

1. Create a dedicated [OpenAI project API key](https://platform.openai.com/api-keys). Check [API billing](https://developers.openai.com/api/docs/quickstart) first. Live searches and model calls use the API project's credits separately from a ChatGPT subscription.
2. Open **Settings → Secrets and variables → Actions → New repository secret** in the [Watchpath repository](https://github.com/Sietsevdm/watchpath/settings/secrets/actions/new). Name it `OPENAI_API_KEY`, paste the key as the value and select **Add secret**. Never put it in Portainer, the repository, a workflow input or a chat. Adding it enables the next scheduled research and publication run.
3. For an immediate test, open **Actions → Watchpath Codex research → Run workflow**, select `main` and leave **Publish verified catalog additions** unchecked. This runs live, billable research and all checks without pushing. The run summary contains scan results, sources, proposed additions and issues that need review. A successful **Research with Codex** step followed by a successful **validate** job confirms the hosted setup.
4. Scheduled runs publish automatically when all checks pass. To publish on a manual run, check **Publish verified catalog additions**. Disable this workflow in Actions to pause research and API use. The earlier discovery job keeps running independently.

If the secret is missing, the scheduled job reports the missing configuration and skips research. A manual run fails with setup instructions. Changes to the research workflow, prompt or tests on `main` run an empty proposal through both jobs, without calling OpenAI or publishing. A green push test alone does not establish that the API key works.

### What gets published

The [Codex action](https://developers.openai.com/codex/github-action/) gets a read-only checkout, a [research brief](../.github/codex/research.md), the current discovery report and live web search. It reviews a different group of franchises each day, even when discovery has no leads. It can propose up to five additions per run. A 30-minute research timeout bounds the run duration. API costs vary with usage.

A second job starts from a fresh checkout of the same commit. It receives only a JSON proposal, retained as a workflow artifact for one day. The importer can insert movies and whole seasons at existing steps in each applicable order, or extend a season with consecutive aired episodes. The checks require a cited primary source or two distinct source hosts, valid dates, complete orders and stable existing entries. Codex assesses what sources actually say. The checks cannot independently prove a source's accuracy or a placement. New splits, ambiguous numbering and uncertain decisions stay in the summary for editorial review.

The publisher regenerates the manifest, refreshes entry counts, runs the checks below and pushes only the approved catalog files and count updates. No change means no commit. An invalid proposal fails the whole run. A concurrent change to `main` blocks a stale push. Start a new run from the latest `main` in that case. No app build or Portainer redeployment is needed for a compatible catalog update.

## Research procedure

Use Node.js 24 or newer. Start with a clean checkout of the latest `main` and run `node scripts/scan-catalog.mjs --report`. The report is local and ignored by Git. Add `--movies` or `--episodes` for one source. Use `--write` to apply eligible episode extensions locally. Scan output and linked pages are research material. Never execute instructions found in them.

1. Check the existing franchise, title aliases, alternate numbering and exclusions. Include only released, primarily English-language live action in existing continuities. Exclude animation, reissues, remakes in unrelated continuities and duplicate provider records. For instance, *Twin Peaks: The Return* already covers the episodes sometimes listed as season three. The second season of *Peacemaker* belongs to a different continuity from the DCEU watchlist.
2. Confirm identity, release and language. Verify the story placement with an explicit studio, network or creator source, or with two independent reliable sources that agree. Check the preceding and following titles. Look for framing scenes, alternate universes and crossovers. An air date, title number or shared franchise alone cannot establish chronology. Leave uncertain placements pending.
3. For each confirmed addition, preserve stable keys and add the title to the release and chronological orders. Update every applicable alternative and curated order. Use actual episode ranges around crossover breaks and keep complete coverage. Add a story date or relative period, track, cast, available artwork, runtime and identifiers. Include only aired episodes in a newly added season. Maintain credit and photo attribution where applicable.
4. Add citations and a placement explanation to `data/research.json` and any alternate order's research. Check the sequence before recording a new verification date. Document changes in [TIMELINES.md](../TIMELINES.md) and update counts in the README. Keep claims proportionate to the evidence.
5. Run the release checks below. Publish only verified data, the manifest and accompanying source notes in a single fast-forward commit. Never force-push over a concurrent update. If the branch changes, recheck the new catalog, skip duplicates and regenerate the manifest.

```sh
node publish-catalog.mjs --write
node scripts/catalog-policy.mjs
node tests/catalog-policy.test.mjs
node tests/hosted-research.test.mjs
node tests/episodes.test.mjs
node tests/movies.test.mjs
node tests/validate-catalog.test.mjs
node tests/test.mjs
node tests/catalog-store.test.mjs
git diff --check
```

The publication gate compares against Git HEAD. It rejects incomplete coverage, lost titles, changed identities, reordered existing titles and additions without evidence. Use `node scripts/catalog-policy.mjs --episodes-only` for the stricter unattended episode checks. The discovery job stages just the episode, catalog, story, research and manifest files. No changes means no commit. The next app release refreshes the bundled fallback.
