import json, tempfile, subprocess, time, os
from pathlib import Path
from playwright.sync_api import sync_playwright

url='http://127.0.0.1:18099'
cmd=json.loads(Path('portainer.yml').read_text().split('command: ')[1].splitlines()[0])
with tempfile.TemporaryDirectory() as d:
    Path(d,'boot.cjs').write_text("process.argv[1]="+json.dumps(cmd[3])+";"+cmd[2])
    def start():
        return subprocess.Popen(['node','--require',str(Path('mock.cjs').resolve()),'boot.cjs'],cwd=d,
        env=dict(os.environ,PORT='18099',HOST='127.0.0.1',PLEX_URL='http://plex.test',SILO_URL='http://silo.internal',SILO_WEB_URL='https://silo.example'))
    proc=start()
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
            def check_logos(*names):
                viewer=page.get_by_role('button',name='Manage accounts: '+' + '.join(names),exact=True)
                viewer.wait_for()
                expected=[{'Plex':'/plex.svg','Silo':'/silo.webp'}[n] for n in names]
                page.wait_for_function('''paths => {
                    const icons = [...document.querySelectorAll('#viewer img')]
                    return icons.length===paths.length && icons.every((img,i)=>
                        img.getAttribute('src')===paths[i] && img.naturalWidth>0)
                }''',arg=expected)
                assert viewer.evaluate('b=>b.scrollWidth<=b.clientWidth')
            link('Plex')
            check_logos('Plex')
            page.wait_for_selector('article.done')
            def sources(title):
                row=page.locator('article').filter(has_text=title).first
                return row.locator('.sources img').evaluate_all('imgs=>imgs.map(i=>i.alt)')
            assert sources('Iron Man')==['Watched on Plex']
            assert sources('The Incredible Hulk')==[]
            assert sources('WandaVision')==['Watched on Plex']
            assert page.inner_text('h1')=='The Incredible Hulk'
            assert page.locator('article.done').count()==1
            page.wait_for_function("() => document.querySelector('#pack option[value=harry-potter]').text.endsWith('\u2713')")
            assert not page.locator('#pack option[value=mcu]').text_content().endswith('\u2713')
            def silo():
                link('Silo')
                page.fill('#people input','1234')
                click('Two \u00b7 PIN')
                check_logos('Plex','Silo')
            page.click('#viewer')
            silo()
            page.wait_for_selector('article.done')
            assert page.inner_text('h1')=='Iron Man 2'
            assert page.locator('#open-title a').get_attribute('href')=='https://silo.example/item/movie%3Airon-man-2'
            assert sources('Iron Man 2')==[]
            def targets(title):
                row=page.locator('article').filter(has_text=title).first
                return row.locator('.sources a').evaluate_all("links=>links.map(a=>[a.href,a.target])")
            plex='https://app.plex.tv/desktop/#!/server/test/details?key=%2Flibrary%2Fmetadata%2F'
            assert targets('Iron Man')==[[plex+'7','_blank'],['https://silo.example/item/im','_blank']]
            assert targets('WandaVision')==[[plex+'8','_blank'],['https://silo.example/item/wv','_blank']]
            assert targets('The Incredible Hulk')==[['https://silo.example/item/h','_blank']]
            assert sources('Iron Man')==sources('WandaVision')==['Watched on Plex','Watched on Silo']
            assert sources('The Incredible Hulk')==['Watched on Silo']
            assert page.evaluate('''() => {
                const names = [...document.querySelectorAll('#pack option')].map(o=>o.text)
                return names.length===23 && names.every((n,i)=>!i||names[i-1].localeCompare(n,'en')<0)
            }''')
            icon=page.locator('link[rel=icon]').get_attribute('href')
            assert page.request.get(url+icon).headers['content-type'].startswith('image/svg+xml')
            if os.environ.get('WATCHPATH_ROWS'):
                page.screenshot(path=os.environ['WATCHPATH_ROWS'],clip=dict(x=0,y=530,width=375,height=280))
            page.set_viewport_size(dict(width=1200,height=800))
            check_logos('Plex','Silo')
            if os.environ.get('WATCHPATH_HEADER'):
                page.locator('#viewer').screenshot(path=os.environ['WATCHPATH_HEADER'])
            page.set_viewport_size(dict(width=375,height=812))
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
                if p['id']=='dexter':
                    assert page.locator('article.done').count()==1
                    assert sources('Dexter (Season 1)')==['Watched on Plex']
                    assert sources('Dexter (Season 2)')==[]
                for key,r in p['routes'].items():
                    page.select_option('#order',key)
                    assert page.locator('article').count()==len(r['keys'])
                    if p['id']=='harry-potter':
                        assert page.inner_text('section').strip()=='Harry Potter'
                        assert page.inner_text('h1')=='Harry Potter'
                        assert page.inner_text('#percent')=='100%'
                    else:
                        assert 'UP NEXT' in page.inner_text('#label')
                    assert page.evaluate('document.documentElement.scrollWidth<=375'),(p['id'],key)
            page.select_option('#pack','mcu')
            page.wait_for_selector('article.done')
            page.wait_for_selector('#error:empty',state='attached')
            cookies=page.context.cookies()
            cookie=next(c for c in cookies if c['name']=='watchpath')
            assert cookie['httpOnly'] and cookie['expires']>time.time()+89*86400
            vault=Path(d,'.watchpath-sessions')
            data=next(vault.glob('*.session')).read_bytes()
            assert all(x not in data for x in [b'server-token',b'silo-secret',b'renewed-token',b'rotated-refresh',b'iron-man',cookie['value'].encode()])
            page.context.close()
            proc.terminate()
            proc.wait()
            Path(d,'down').touch()
            proc=start()
            time.sleep(.6)
            page=browser.new_page()
            page.context.add_cookies(cookies)
            page.route('https://**',lambda route:route.abort())
            page.set_default_timeout(8000)
            page.goto(url)
            check_logos('Plex','Silo')
            page.wait_for_selector('#error:text-matches("Showing saved")')
            assert page.locator('article.done').count()==3
            assert page.locator('#pack option[value=harry-potter]').text_content().endswith('\u2713')
            assert sources('WandaVision')==['Watched on Plex','Watched on Silo']
            Path(d,'down').unlink()
            page.reload()
            page.wait_for_selector('#error:empty',state='attached')
            assert page.locator('article.done').count()==3
            assert Path(d,'calls').read_text().count('POST /auth/refresh')==1
            page.click('#viewer')
            click('Disconnect Silo')
            check_logos('Plex')
            page.wait_for_selector('article.done')
            assert page.locator('article.done').count()==1
            Path(d,'offline').touch()
            page.click('#viewer')
            silo()
            page.wait_for_selector('article.done')
            page.wait_for_selector('#error:text-matches("Partial progress")')
            page.click('#viewer')
            click('Disconnect Plex')
            check_logos('Silo')
            assert page.locator('#pack option[value=harry-potter]').text_content()=='Harry Potter'
            page.click('#viewer')
            click('Sign out of Watchpath')
            page.wait_for_selector('#people button:text-is("Sign in with Plex")')
            assert not list(vault.glob('*.session'))
            browser.close()
        allowed={'POST /auth/refresh','POST /pins','POST /auth/device/start','POST /auth/device/poll','POST /profiles/2/verify-pin'}
        assert Path(d,'calls').read_text().count('GET /library/metadata/9/allLeaves')==2
        assert all(c.startswith('GET ') or c in allowed for c in Path(d,'calls').read_text().splitlines())
        print('Passed read-only sync, overlap, split episodes, isolation, outage, logout and all routes')
    finally:
        proc.terminate()
        proc.wait()
