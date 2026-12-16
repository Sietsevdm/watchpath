import json, tempfile, subprocess, time, os, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

url='http://127.0.0.1:18099'
cmd=json.loads(Path('portainer.yml').read_text().split('command: ')[1].splitlines()[0])
with tempfile.TemporaryDirectory() as d:
    # Feed the long Linux command argument via a file on Windows.
    Path(d,'boot.cjs').write_text("process.argv[1]="+json.dumps(cmd[3])+";"+cmd[2])
    def start():
        proc=subprocess.Popen(['node','boot.cjs'],cwd=d,env=dict(os.environ,PORT='18099',HOST='127.0.0.1'))
        time.sleep(.6)
        assert proc.poll() is None
        return proc
    Path(d,'progress.json').write_text('["mcu/thor"]')
    proc=start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page()
            page.route('https://**',lambda route: route.abort())
            page.set_default_timeout(4500)
            page.on('pageerror',lambda e: print(e))
            page.goto(url,wait_until='domcontentloaded')
            page.fill('#person','Alex')
            page.click('#create')
            page.wait_for_selector('article.next')
            assert page.inner_text('h1')=='Iron Man'
            page.click('#mark')
            page.wait_for_selector('article.done')
            assert page.inner_text('h1')=='The Incredible Hulk'
            page.set_viewport_size(dict(width=375,height=812))
            for p in json.loads(Path('catalog.json').read_text()):
                page.select_option('#pack',p['id'])
                for key,r in p['routes'].items():
                    page.select_option('#order',key)
                    assert page.locator('article').count()==len(r['keys'])
                    assert page.evaluate('document.documentElement.scrollWidth<=375'),(p['id'],key)
            page.select_option('#pack','mcu')
            page.select_option('#order','release')
            assert page.locator('article.done').count()==1
            page.get_by_text('Watched',exact=True).click()
            assert page.locator('article').count()==1
            page.click('article.done button')
            page.wait_for_selector('article.done',state='detached')
            assert page.inner_text('h1')=='Iron Man'
            page.click('#mark')
            page.wait_for_selector('article.done')
            page.click('#viewer')
            page.fill('#person','Sam')
            page.click('#create')
            page.wait_for_selector('#viewer:text-is("Sam")')
            page.wait_for_selector('article.next')
            assert page.inner_text('h1')=='Iron Man'
            page.click('article:nth-child(2) button')
            page.wait_for_selector('article.done')
            page.click('#viewer')
            page.get_by_role('button',name='Alex').click()
            page.wait_for_selector('#viewer:text-is("Alex")')
            page.wait_for_selector('article.next')
            assert page.inner_text('h1')=='The Incredible Hulk'
            browser.close()
    finally:
        proc.terminate()
        proc.wait()
    proc=start()
    try:
        def progress(i):
            req=urllib.request.Request(url+'/progress',headers={'X-Profile':str(i)})
            return json.load(urllib.request.urlopen(req))
        assert progress(0)==['mcu/thor']
        assert progress(1)==['mcu/iron-man']
        assert progress(2)==['mcu/incredible-hulk']
        print('Passed all orders, mobile width, watched filter, undo and restart')
    finally:
        proc.terminate()
        proc.wait()

