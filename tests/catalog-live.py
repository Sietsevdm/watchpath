"""Exercise a data-only release against an already running, generated Portainer stack."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

from playwright.sync_api import sync_playwright


url = 'http://127.0.0.1:18109'
cmd = json.loads(Path('portainer-proxy.yml').read_text().split('command: ')[1].splitlines()[0])
fixture = Path(__file__).with_name('mock.cjs').resolve()
manifest = json.loads(Path('data/manifest.json').read_text())
revision = manifest['revision'] + 1
manifest['revision'] = revision
research = json.loads(Path('data/research.json').read_text(encoding='utf8'))
research['starwars']['summary'] = 'The revised viewing guide is live.'
catalog = json.loads(Path('data/catalog.json').read_text(encoding='utf8'))
star = next(p for p in catalog if p['id'] == 'starwars')
alternate = star['routes']['story-crew']
alternate['name'] = 'Revised New Republic'
with tempfile.TemporaryDirectory() as work:
    root = Path(work)
    (root/'boot.cjs').write_text('process.argv[1]='+json.dumps(''.join(cmd[3:]))+';'+cmd[2])
    published = root/'published'
    published.mkdir()
    for name, obj in [('research', research), ('catalog', catalog)]:
        raw = json.dumps(obj).encode('utf-8')
        manifest['hashes'][name] = hashlib.sha256(raw).hexdigest()
        (published/(name+'.json')).write_bytes(raw)
    (published/'manifest.json').write_text(json.dumps(manifest))
    def start(auto):
        proc = subprocess.Popen(['node', '--require', str(fixture), 'boot.cjs'], cwd=work, env=dict(
            os.environ, CATALOG_AUTO_UPDATE=auto, TMDB_API_KEY='', OMDB_API_KEY='', SESSION_DIR=str(root/'storage'),
            SECURE_COOKIE='false', PORT='18109', HOST='127.0.0.1', PLEX_URL='http://plex.test', SILO_URL=''))
        time.sleep(.8)
        assert proc.poll() is None
        return proc

    proc = start('true')
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            page = browser.new_page(viewport=dict(width=375, height=812), reduced_motion='reduce')
            page.route('https://**', lambda r: r.abort())
            page.set_default_timeout(10000)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            api = page.request
            def post(path, version=''):
                return api.post(url+'/'+path, headers={'X-Watchpath':'1', 'X-Version':version})
            version = post('session').json()['version']
            assert post('catalog-update',version).status == 401
            assert post('start/Plex',version).ok
            assert post('poll/Plex',version).ok
            version = post('session').json()['version']
            assert post('route/starwars/story-crew',version).ok
            # The first scheduled check happens after startup without a viewer requesting it.
            assert api.get(url+'/watch-data').headers['x-watchpath-catalog'] == str(revision-1)
            page.goto(url+'/#watch/starwars')
            page.wait_for_selector('#watchGuide button')
            until = time.monotonic()+18
            while api.get(url+'/health').headers['x-watchpath-catalog'] != str(revision):
                assert time.monotonic() < until, (root/'calls').read_text()
                time.sleep(.25)
            assert proc.poll() is None
            # Existing tabs see the new generation on their next refresh.
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            page.wait_for_selector('#watchGuide :text("Revised New Republic")')
            page.click('#watchGuide button')
            page.wait_for_selector('#orderGuide :text("revised viewing guide")')
            assert page.locator('#orderGuide a').count() >= 2
            assert page.locator('#orderGuide time').count() == 2
            assert page.locator('#orderGuide a').evaluate_all("aa=>aa.every(a=>a.protocol==='https:'&&a.rel.includes('noopener'))")
            for width in [320,375,768,1440]:
                page.set_viewport_size(dict(width=width,height=820))
                assert page.evaluate("""() => ['#orderGuide','#panel','#watchGuide','body'].every(s=>{
                  const el=document.querySelector(s)
                  return el.scrollWidth<=el.clientWidth+1
                })"""),width
                if width < 761:
                    sizes = page.evaluate("""() => [document.querySelector('#panel').getBoundingClientRect().width,
                        document.body.getBoundingClientRect().width, document.documentElement.clientWidth, window.innerWidth]""")
                    print('Sheet, body and viewport widths', sizes)
                    assert abs(sizes[0]-sizes[1]) <= 1,sizes
                if width in (375,1440) and os.environ.get('WATCHPATH_GUIDE_PROOFS'):
                    page.screenshot(path=str(Path(os.environ['WATCHPATH_GUIDE_PROOFS'])/('guide-'+str(width)+'.png')))
            page.click('#orderGuide [data-route=chronological]')
            page.wait_for_selector('#routes [data-route=chronological][aria-pressed=true]')
            # Compare must follow the downloaded route name and its actual ranks.
            page.click('#compare')
            assert page.inner_text('[data-sort=story-crew]') == alternate['name']
            page.click('[data-sort=story-crew]')
            assert page.input_value('#against') == 'release'
            page.select_option('#against', 'chronological')
            page.check('#comparison input')
            default = star['routes']['chronological']['keys']
            changed = [key for i,key in enumerate(alternate['keys']) if default[i] != key]
            assert changed == ['skeleton-crew', 'ahsoka']
            ranks = page.locator('#positions button').evaluate_all(
                "rows=>rows.map(row=>[...row.querySelectorAll('b')].map(cell=>+cell.textContent))")
            assert ranks == [[default.index(k)+1, alternate['keys'].index(k)+1] for k in changed]
            for width in [320,375,768,1440]:
                page.set_viewport_size(dict(width=width,height=820))
                assert page.evaluate('''() => [...document.querySelectorAll(
                    '#panel,#comparison,.compareControls,.compareControls .switch,#positions button'
                )].every(el=>el.scrollWidth<=el.clientWidth+1)'''),width
            assert post('session').json()['routes']['starwars'] == 'chronological'
            page.click('#applyOrder')
            page.wait_for_selector('#routes [data-route=story-crew][aria-pressed=true]')
            page.click('#compare')
            assert page.locator('#applyOrder').is_disabled()
            page.click('[data-sort=chronological]')
            page.click('#applyOrder')
            page.wait_for_selector('#routes [data-route=chronological][aria-pressed=true]')
            page.click('#timelineLink')
            page.click('#timelineGuide button')
            page.click('#orderGuide [data-route=story-crew]')
            page.wait_for_selector('#timelineGuide :text("Revised New Republic")')
            titles = page.locator('#timeRows .storyRow strong').all_text_contents()
            assert next(i for i,t in enumerate(titles) if 'Skeleton Crew' in t) < next(i for i,t in enumerate(titles) if 'Ahsoka' in t)
            page.locator('.storyRow button[data-story]').first.click()
            with page.expect_response(lambda r:'/expand/starwars/title/' in r.url) as saved:
                page.click('.placementGroup summary')
            assert saved.value.ok
            assert 'Step 1' in page.inner_text('.placementGroup .placement')
            page.click('.guideMore')
            assert page.locator('#orderGuide').is_visible()
            page.click('#close')
            page.locator('.storyRow button[data-story]').first.click()
            assert page.locator('.placementGroup[open]').is_visible()
            page.click('#close')
            page.click('#settingsLink')
            page.wait_for_selector('#catalogVersion:text("r'+str(revision)+'")')
            assert 'updated successfully' in page.inner_text('#catalogStatus')
            assert (root/'storage'/'catalog-cache.json').is_file()
            # Restart without automatic networking and verify that the downloaded revision and
            # the signed-in viewer survive, then manually check the very same revision.
            proc.terminate()
            proc.wait()
            proc = start('false')
            page.reload()
            page.wait_for_selector('#catalogStatus:text("Automatic checks are off")')
            page.click('#checkCatalog')
            page.wait_for_selector('#catalogStatus:text("up to date")')
            assert page.inner_text('#catalogVersion') == 'r'+str(revision)
            assert post('session').json()['routes']['starwars'] == 'story-crew'
            assert not errors,errors
            browser.close()
        print('Passed scheduled live adoption, in-page refresh, guide, alternatives, responsive layout, cache restart and manual check')
    finally:
        proc.terminate()
        proc.wait()
