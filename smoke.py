import json, tempfile, subprocess, time, os
from pathlib import Path
from playwright.sync_api import sync_playwright

url='http://127.0.0.1:18099'
cmd=json.loads(Path('portainer.yml').read_text().split('command: ')[1].splitlines()[0])
with tempfile.TemporaryDirectory() as d:
    Path(d,'boot.cjs').write_text("process.argv[1]="+json.dumps(cmd[3])+";"+cmd[2])
    proc=subprocess.Popen(['node','--require',str(Path('mock.cjs').resolve()),'boot.cjs'],cwd=d,
        env=dict(os.environ,PORT='18099',HOST='127.0.0.1',PLEX_URL='http://plex.test',SILO_URL='https://silo.example'))
    try:
        time.sleep(.6)
        assert proc.poll() is None
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport=dict(width=375,height=812))
            page.route('https://**',lambda route:route.abort())
            page.set_default_timeout(8000)
            page.on('pageerror',lambda e: print(e))
            page.goto(url)
            page.wait_for_function('''() => {
                const logos = [...document.querySelectorAll('#people .provider img')]
                return logos.length === 2 && logos.every(img => img.naturalWidth > 0)
            }''')
            if os.environ.get('WATCHPATH_SCREENSHOT'):
                page.locator('dialog').screenshot(path=os.environ['WATCHPATH_SCREENSHOT'])
            def click(label):
                page.get_by_role('button',name=label,exact=True).click()
            def link(name):
                click('Sign in with '+name)
                page.wait_for_selector('#people a')
            link('Plex')
            page.wait_for_selector('article.done')
            assert page.inner_text('h1')=='The Incredible Hulk'
            assert page.locator('article.done').count()==1
            def silo():
                link('Silo')
                page.fill('#people input','1234')
                click('Two \u00b7 PIN')
                page.wait_for_selector('#viewer:text-is("Plex + Silo")')
            page.click('#viewer')
            silo()
            page.wait_for_selector('article.done')
            assert page.inner_text('h1')=='Iron Man 2'
            assert page.locator('article.done').count()==3
            assert page.locator('article.done').filter(has_text='WandaVision').count()==1
            assert not page.locator('article button').count()
            other=browser.new_page()
            other.goto(url)
            other.wait_for_selector('dialog[open]')
            assert not other.locator('main').is_visible()
            for p in json.loads(Path('catalog.json').read_text()):
                page.select_option('#pack',p['id'])
                page.wait_for_selector('article')
                for key,r in p['routes'].items():
                    page.select_option('#order',key)
                    assert page.locator('article').count()==len(r['keys'])
                    assert page.evaluate('document.documentElement.scrollWidth<=375'),(p['id'],key)
            page.select_option('#pack','mcu')
            page.wait_for_selector('article.done')
            page.click('#viewer')
            click('Disconnect Silo')
            page.wait_for_selector('#viewer:text-is("Plex")')
            page.wait_for_selector('article.done')
            assert page.locator('article.done').count()==1
            Path(d,'offline').touch()
            page.click('#viewer')
            silo()
            page.wait_for_selector('article.done')
            assert 'Partial progress' in page.inner_text('#error')
            page.click('#viewer')
            click('Sign out of Watchpath')
            page.wait_for_selector('#people button:text-is("Sign in with Plex")')
            browser.close()
        allowed={'POST /pins','POST /auth/device/start','POST /auth/device/poll','POST /profiles/2/verify-pin'}
        assert all(c.startswith('GET ') or c in allowed for c in Path(d,'calls').read_text().splitlines())
        print('Passed read-only sync, overlap, split episodes, isolation, outage, logout and all routes')
    finally:
        proc.terminate()
        proc.wait()
