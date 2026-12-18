import hashlib, json, tempfile, subprocess, time, os
from pathlib import Path
from playwright.sync_api import sync_playwright

url='http://127.0.0.1:18099'
catalog=json.loads(Path('data/catalog.json').read_text(encoding='utf-8'))
size=len(catalog)
mcu_size=next(len(p['nodes']) for p in catalog if p['id']=='mcu')
def stack_command(filename):
    return json.loads(Path(filename).read_text().split('command: ')[1].splitlines()[0])

def check_app_icons(page):
    manifest=page.request.get(url+'/watchpath.webmanifest').json()
    def check_icon(src, size):
        response=page.request.get(url+src)
        assert response.ok and response.headers['content-type'].startswith('image/png')
        png=response.body()
        assert png==Path('public/assets',Path(src).name).read_bytes()
        assert png[:8]==b'\x89PNG\r\n\x1a\n' and png[16:24]==size.to_bytes(4,'big')*2
        assert png[25]==6  # RGBA, including the transparent corners
    assert {icon['sizes'] for icon in manifest['icons']}=={'192x192','512x512'}
    for icon in manifest['icons']:
        assert icon['purpose']=='any'
        check_icon(icon['src'],int(icon['sizes'].split('x')[0]))
    for rel,icon_size in [('icon',64),('apple-touch-icon',180)]:
        link=page.locator(f'link[rel="{rel}"]')
        assert link.get_attribute('sizes')==f'{icon_size}x{icon_size}'
        check_icon(link.get_attribute('href'),icon_size)
    for legacy in ['/favicon.svg','/favicon.ico']:
        assert page.request.get(url+legacy).body()==Path('public/assets/favicon.png').read_bytes()

cmd=stack_command('portainer.yml')
assert cmd==stack_command('portainer-proxy.yml')
with tempfile.TemporaryDirectory() as d:
    Path(d,'boot.cjs').write_text("process.argv[1]="+json.dumps(''.join(cmd[3:]))+";"+cmd[2])
    def start():
        return subprocess.Popen(['node','--require',str(Path(__file__).with_name('mock.cjs').resolve()),'boot.cjs'],cwd=d,
        env=dict(os.environ,TMDB_API_KEY='',OMDB_API_KEY='',SESSION_DIR=str(Path(d,'.watchpath-sessions')),SECURE_COOKIE='false',PORT='18099',HOST='127.0.0.1',PLEX_URL='http://plex.test',SILO_URL='http://silo.internal',SILO_WEB_URL='https://silo.example'))
    proc=start()
    try:
        time.sleep(.6)
        assert proc.poll() is None
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport=dict(width=375,height=812))
            page.route('https://**',lambda route:route.abort())
            page.set_default_timeout(8000)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            # The gradient must be stronger on very bright artwork.
            page.route('https://images.metahub.space/background/large/**',
                lambda r:r.fulfill(content_type='image/svg+xml',headers={'Access-Control-Allow-Origin':'*'},
                body='<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="white"/></svg>'))
            page.route('https://images.metahub.space/logo/medium/*/img',
                       lambda route:route.fulfill(content_type='image/png',body=Path('public/assets/watchpath-192.png').read_bytes()))
            page.goto(url)
            page.wait_for_function('''() => {
                const logos = [...document.querySelectorAll('#people .provider img')]
                return logos.length === 2 && logos.every(img => img.naturalWidth > 0)
            }''')
            if os.environ.get('WATCHPATH_SCREENSHOT'):
                page.locator('#accounts').screenshot(path=os.environ['WATCHPATH_SCREENSHOT'])
            def choose_order(key):
                if page.locator('#mobileOptions').is_visible():
                    page.click('#mobileOptions')
                    page.click('[data-pick-route="'+key+'"]')
                else:
                    page.click('#routes [data-route="'+key+'"]')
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
            page.wait_for_selector('#current [data-id=mcu]')
            page.wait_for_selector('#done [data-id=harry-potter]')
            page.wait_for_selector('#homeStatus:empty',state='attached')
            assert page.evaluate('document.documentElement.scrollWidth<=375')
            assert page.locator('#home').is_visible()
            page.wait_for_selector('#current [data-id=mcu] .franchiseLogo img.readyArt')
            assert page.locator('#current [data-id=mcu] .fallback').is_hidden()
            assert page.locator('#done [data-id=harry-potter] .art .badge').is_visible()
            tile=page.locator('#library [data-id=quiet-place]')
            tile.scroll_into_view_if_needed()
            tile.locator('.art>img.readyArt').wait_for()
            logo=tile.locator('.franchiseLogo img')
            tile.locator('.franchiseLogo img.readyArt').wait_for()
            assert logo.evaluate('el=>getComputedStyle(el).objectFit')=='contain'
            assert tile.locator('.fallback').is_hidden()
            assert page.get_by_role('link',name='A Quiet Place').count()==1
            tile.hover()
            page.wait_for_function("""() => ['favourite','visibility'].every(attr=>{
                const button=document.querySelector('#library [data-'+attr+'=quiet-place]')
                return button && getComputedStyle(button).opacity==='1'
            })""")
            tile.focus()
            assert not tile.locator('xpath=ancestor-or-self::*[@data-tip or @title]').count()
            assert not page.locator('#watchTip').count()
            # A missing backdrop must not obscure the logo, and a missing logo gets a wordmark.
            tile.locator('.art>img').evaluate("image=>image.src='/missing-background.jpg'")
            tile.locator('.art>img[hidden]').wait_for(state='attached')
            assert logo.is_visible() and tile.locator('.fallback').is_hidden()
            logo.evaluate("image=>image.src='/missing-logo.png'")
            tile.locator('.fallback').wait_for()
            assert tile.locator('.fallback').inner_text().lower()=='a quiet place'
            page.wait_for_function("""() => {
                const css=getComputedStyle(document.querySelector('#scene'))
                return css.animationName==='none' && css.transform==='none' && css.getPropertyValue('--copy-opacity')==='0.38'
            }""")
            check_app_icons(page)
            page.evaluate("navigator.serviceWorker.ready.then(r=>!!r.active)")
            assert page.evaluate("caches.open('watchpath-offline-v1').then(c=>c.keys()).then(rs=>rs.map(r=>new URL(r.url).pathname))")==['/offline.html']
            assert page.locator('#top').is_hidden()
            page.click('#all')
            assert page.locator('#home [data-id]').count()==size
            assert page.locator('#home [data-visibility]').count()==size
            assert not page.locator('#home .tile:is([title],[data-tip]),#home .tile :is([title],[data-tip])').count()
            def artwork(section):
                return page.locator(section+' [data-id]').evaluate_all("""cards=>Object.fromEntries(cards.map(card=>{
                    const art=card.querySelector('.art')
                    const logos=[...art.querySelectorAll('.franchiseLogo img')].map(img=>img.src)
                    return [card.dataset.id,[art.querySelector(':scope>img').src,...logos]]
                }))""")
            home_art=artwork('#home')
            assert len(home_art)==size and all(len(paths)>=2 for paths in home_art.values())
            def check_mark(selector,pack):
                mark=page.locator(selector)
                mark.locator('.franchiseLogo img.readyArt').last.wait_for()
                assert mark.locator('.franchiseLogo img').evaluate_all("imgs=>imgs.map(i=>i.src)")==home_art[pack][1:]
                assert mark.locator('.fallback').is_hidden()
                assert mark.get_attribute('aria-label').startswith(next(p['name'] for p in catalog if p['id']==pack))
            for pack,file in {'mcu':'marvel.svg','dceu':'dc.svg','monsterverse':'monsterverse.png','middle-earth':'lotr.svg',
                              'harry-potter':'wizarding-world.svg','indiana-jones':'indiana-jones.svg','kingsman':'kingsman.svg'}.items():
                assert home_art[pack][1:]==[url+'/'+file]
                assert page.request.get(url+'/'+file).headers['content-type'].startswith('image/')
            for pack,ids in {'walking-dead':['tt1520211'],'alien-predator':['tt0370263'],'arrowverse':['tt2193021','tt3107288'],
                             'starwars':['tt0076759'],'power-universe':['tt3281796']}.items():
                assert home_art[pack][1:]==['https://images.metahub.space/logo/medium/'+i+'/img' for i in ids]
            pair=page.locator('#library [data-id=arrowverse]')
            pair.scroll_into_view_if_needed()
            pair.locator('.franchiseLogo img.readyArt').nth(1).wait_for()
            first,second=pair.locator('.franchiseLogo img').all()
            assert first.bounding_box()['y']+first.bounding_box()['height']<=second.bounding_box()['y']+1
            first.evaluate("i=>i.src='/missing-first.png'")
            first.wait_for(state='hidden')
            assert second.is_visible() and pair.locator('.fallback').is_hidden()
            second.evaluate("i=>i.src='/missing-second.png'")
            pair.locator('.fallback').wait_for()
            page.click('#library [data-visibility=quiet-place]')
            page.wait_for_selector('#library [data-id=quiet-place]',state='detached')
            page.click('#toast button:text-is("Undo")')
            page.wait_for_selector('#library [data-id=quiet-place]')
            # Keep the first progress request pending to exercise the loading state.
            waiting=[]
            page.route('**/cached/mcu',lambda route:waiting.append(route),times=1)
            page.route('https://images.metahub.space/poster/medium/tt0371746/img',
                       lambda route:route.fulfill(content_type='image/png',body=Path('public/assets/watchpath-192.png').read_bytes()))
            page.click('#current [data-id=mcu]')
            page.wait_for_selector('#loading .ghostHero')
            assert page.locator('#watchlist').is_hidden()
            check_mark('#loadBrand','mcu')
            assert page.locator('#loading .loadPulse').is_visible()
            assert waiting
            waiting[0].continue_()
            page.wait_for_selector('article.done')
            assert page.locator('#loading').is_hidden()
            page.wait_for_selector('#n1 .cover img.readyArt',state='attached')
            assert page.locator('#n1 .cover').evaluate("e=>getComputedStyle(e,'::after').backgroundImage.includes('tt0371746')")
            # A burst of changes saves in click order. Collapse all is one request.
            page.evaluate("for(let i=0;i<3;i++) document.querySelector('#queueHeading').click()")
            page.click('#branchMap [data-fold]')
            with page.expect_response('**/collapse/mcu/release/**') as saved:
                page.click('#foldChapters')
            assert saved.value.ok and ',' in saved.value.url
            page.reload()
            page.wait_for_selector('#foldChapters.isClosed')
            assert page.locator('#upcoming').is_hidden()
            assert page.locator('#branchContents').is_hidden()
            assert page.locator('article:visible').count()==0
            assert page.locator('.phase.folded .chapterProgress').first.is_visible()
            assert page.locator('.chapterProgress').first.get_attribute('value')=='1'
            page.click('#queueHeading')
            assert page.locator('#upcoming').is_visible()
            assert page.locator('.queueCard strong').first.evaluate('el=>getComputedStyle(el).webkitLineClamp')=='2'

            page.click('#branchMap [data-fold]')
            assert page.locator('#branchContents').is_visible()
            page.click('#jump')
            page.wait_for_selector('#n2.jumpFocus')
            assert page.locator('#n2').is_visible()
            assert page.locator('.phase.folded').count()>0
            # A jump reveals the target without overwriting collapsed chapters.
            page.reload()
            page.wait_for_selector('#foldChapters.isClosed')
            assert page.locator('#upcoming').is_visible() and page.locator('#branchContents').is_visible()
            assert page.locator('article:visible').count()==0
            page.click('#chaptersNav')
            page.click('#chapterList [data-go="1"]')
            assert page.locator('#n7').is_visible() and page.locator('#n1').is_hidden()
            assert page.locator('.bar').bounding_box()['y']==60
            page.click('#foldChapters')
            page.click('#foldChapters')
            assert page.locator('article:visible').count()==mcu_size
            page.locator('.phaseName button').first.click()
            assert not page.locator('#n1').is_visible()
            page.locator('.phaseName button').first.click()
            faces=page.locator('.phase .cast').first
            assert faces.locator('button[data-tip]').count()==faces.locator('img').count()==5
            faces.locator('button').last.click()
            assert page.locator('.debutList img').count()>5
            assert page.locator('.debutList .performer').count()==page.locator('.debutList img').count()
            assert page.locator('.debutList').evaluate('el=>el.scrollWidth<=el.clientWidth')
            assert page.locator('.debutList strong').first.inner_text()=='Iron Man'
            assert 'Robert Downey Jr.' in page.locator('.debutList').inner_text()
            page.click('#close')
            page.click('#n1 .cover')
            page.wait_for_selector('#panel .castPanel .performer')
            assert 'Robert Downey Jr.' in page.locator('#panel .castPanel').inner_text()
            assert page.locator('.detailHeader>img').count()==1
            page.click('#expandPanel')
            assert page.locator('#panel.wide').is_visible()
            assert page.locator('#panel').evaluate('el=>el.scrollWidth<=el.clientWidth')
            with page.expect_response(url+'/collapse/mcu/title/iron-man/cast') as saved:
                page.click('#panel .castPanel summary')
            assert saved.value.ok and not page.locator('.castPanel .castGrid').is_visible()
            with page.expect_response(url+'/expand/mcu/title/iron-man/debuts') as saved:
                page.click('[data-section$="/debuts"] summary')
            assert saved.value.ok
            assert page.locator('[data-section$="/debuts"] img').count()==len(catalog[0]['nodes'][0]['introduces'])
            page.click('#expandPanel')
            page.click('#close')
            page.reload()
            page.click('#n1 .cover')
            page.wait_for_selector('.castPanel summary')
            assert page.locator('[data-section$="/debuts"] .castGrid').is_visible()
            assert not page.locator('.castPanel .castGrid').is_visible()
            page.locator('#panel').evaluate('el=>Promise.all(el.getAnimations().map(a=>a.finished))')
            sheet=page.locator('#panel').bounding_box()
            assert abs(sheet['y']+sheet['height']-812)<2 and sheet['width']>=360
            page.locator('#panel .sheetGrip').evaluate("""handle=>{
                for(const [type,y] of [['touchstart',40],['touchmove',190],['touchend',190]]){
                    const touch=new Touch({identifier:1,target:handle,clientX:180,clientY:y})
                    handle.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:type==='touchend'?[]:[touch]}))
                }
            }""")
            page.wait_for_selector('#panel',state='hidden')
            page.emulate_media(reduced_motion='reduce')
            assert page.locator('#watchlist').evaluate("e=>getComputedStyle(e).animationName==='none'")
            assert page.locator('#n1 .cover').evaluate("e=>getComputedStyle(e).transitionDuration==='0s'")
            page.emulate_media(reduced_motion='no-preference')
            def sources(title):
                row=page.locator('article.node').filter(has=page.locator('.nodeTitle',has_text=title)).first
                return row.locator('.sources img[alt^=Watched]').evaluate_all('imgs=>imgs.map(i=>i.alt).sort()')
            assert sources('Iron Man')==['Watched on Plex']
            assert sources('The Incredible Hulk')==[]
            assert sources('WandaVision')==['Watched on Plex']
            assert page.text_content('#watchlist h1')=='The Incredible Hulk'
            assert page.locator('article.done').count()==1
            assert page.locator('article .service').count()==mcu_size
            assert page.locator('article .service',has_text='Silo').count()==0
            page.click('#homeNav [data-page=browse]')
            page.wait_for_selector('#collection [data-id=mcu]')
            assert artwork('#collection')==home_art
            def card(id):
                return page.locator('#collection [data-id="'+id+'"] strong')
            assert card('harry-potter').text_content()=='Wizarding World ✓'
            assert not card('mcu').text_content().endswith('✓')
            assert page.evaluate("""() => {
                const names = [...document.querySelectorAll('#collection strong')].map(o=>o.textContent.replace(' ✓',''))
                return names.every((n,i)=>!i||names[i-1].localeCompare(n,'en')<0)
            }""")
            page.fill('#findPack','Better Call Saul')
            assert page.locator('#collection a').count()==1
            assert card('breaking-bad').text_content()=='Breaking Bad'
            page.click('#collection button[data-visibility=breaking-bad]')
            page.wait_for_selector('#collection a',state='detached')
            page.click('[data-tab=hidden]')
            page.wait_for_selector('#collection [data-id=breaking-bad]')
            page.click('#settingsLink')
            page.wait_for_selector('#hiddenList button')
            page.click('#hideDone')
            page.wait_for_selector('.saved:text-matches("Saved")')
            page.click('[data-order=chronological]')
            page.wait_for_selector('[data-order=chronological][aria-pressed=true]')
            page.reload()
            page.wait_for_selector('[data-order=chronological][aria-pressed=true]')
            assert page.is_checked('#hideDone')
            page.click('.brand')
            page.wait_for_selector('#current [data-id=mcu]')
            assert not page.locator('#done').is_visible()
            page.click('[data-page=browse]')
            page.wait_for_selector('#collection [data-id=mcu]')
            assert card('harry-potter').count()==card('breaking-bad').count()==0
            card('starwars').click()
            page.wait_for_selector('[data-route=chronological][aria-pressed=true]',state='attached')
            assert page.locator('#branchMap .fork').count()>0
            # Compare the outer glow with the sticky label edge and both
            # ends of the scrollable chart, including a horizontal scrollbar.
            def check_glow(root):
                bounds=page.locator(root+' .railWindow').evaluate("""rail=>{
                    const dots=[...rail.querySelectorAll('.stop')]
                    const view=rail.getBoundingClientRect()
                    const labels=rail.parentElement.querySelector('.labels')
                    const prev=rail.scrollLeft
                    rail.scrollLeft=0
                    const left=dots[0].getBoundingClientRect().left-labels.getBoundingClientRect().right
                    rail.scrollLeft=rail.scrollWidth
                    const right=view.right-dots.at(-1).getBoundingClientRect().right
                    rail.scrollLeft=prev
                    const rects=dots.map(dot=>dot.getBoundingClientRect())
                    return [left,right,Math.min(...rects.map(r=>r.top-view.top)),
                        view.top+rail.clientHeight-Math.max(...rects.map(r=>r.bottom))]
                }""")
                assert min(bounds)>=15,(root,bounds)
            check_glow('#branchMap')
            page.click('#branchMap [data-lane=Andor]')
            page.wait_for_selector('#timeline .storyRow')
            check_mark('#pick','starwars')
            check_mark('#timeline h1','starwars')
            assert page.locator('#pick').get_attribute('href')=='#franchises'
            assert page.locator('#homeNav [aria-current=page]').get_attribute('href')=='#franchises'
            assert page.locator('#homeNav a').count()==3
            assert page.locator('.storyRow').count()==5
            page.fill('#findYear','S02E09')
            assert '2 BBY' in page.inner_text('#timeRows')
            page.click('#timelineGraph [data-lane=""]')
            page.locator('#timelineGraph [data-start]').first.click()
            assert page.locator('#timelineGraph .eventPoint').count()==2
            page.set_viewport_size(dict(width=1260,height=800))
            page.wait_for_timeout(150)
            check_glow('#timelineGraph')
            assert page.locator('#timelineGraph .eventPoint').evaluate_all("""aa=>aa.every(a=>{
                const r=a.getBoundingClientRect(), l=document.querySelector('#timelineGraph .labels').getBoundingClientRect()
                return r.left>=l.right && r.right<innerWidth
            })""")
            page.set_viewport_size(dict(width=375,height=812))
            page.fill('#findYear','')
            page.locator('.storyRow button').first.click()
            assert '132 BBY' in page.inner_text('#panel')
            page.click('#close')
            page.click('#settingsLink')
            page.click('[data-order=release]')
            page.wait_for_selector('[data-order=release][aria-pressed=true]')
            page.click('#hideDone')
            page.wait_for_selector('.saved:text-matches("Saved")')
            page.click('#hiddenList [data-visibility=breaking-bad]')
            page.wait_for_selector('#hiddenList button',state='detached')
            def choose(id):
                page.evaluate("id=>location.hash='#watch/'+id",id)
                page.wait_for_function("id=>document.querySelector('#returnOrder').getAttribute('href')==='#watch/'+id&&!document.querySelector('#top').classList.contains('loading')",arg=id)
                page.wait_for_selector('#top article')
            choose('arrowverse')
            check_mark('#pick','arrowverse')
            assert page.locator('#pick').is_visible()
            # Even without artwork, the header remains a named return link.
            page.locator('#pick img').evaluate_all("imgs=>imgs.forEach(i=>i.src='/missing-logo.png')")
            page.wait_for_selector('#pick .fallback')
            assert page.locator('#pick .fallback').text_content()=='Arrowverse'
            page.click('#pick')
            page.wait_for_selector('#browse')
            choose('mcu')
            assert 'After credits' in page.locator('article').first.inner_text()
            def silo():
                link('Silo')
                page.fill('#people input','1234')
                click('Two \u00b7 PIN')
                check_logos('Plex','Silo')
            page.click('#queueHeading')
            page.click('#branchMap [data-fold]')
            page.click('#savePack [aria-label="Hide Marvel Cinematic Universe"]')
            page.wait_for_selector('#savePack [aria-label="Restore Marvel Cinematic Universe"]')
            page.click('#viewer')
            silo()
            page.wait_for_function("() => document.querySelectorAll('article.done').length===3")
            # A first-time Silo viewer must not inherit the Plex viewer's choices.
            assert page.locator('#savePack [aria-label="Hide Marvel Cinematic Universe"]').is_visible()
            assert page.locator('#upcoming').is_visible() and page.locator('#branchContents').is_visible()
            page.click('#n1 .cover')
            page.wait_for_selector('.castPanel .castGrid')
            page.click('#close')
            assert page.text_content('#watchlist h1')=='Iron Man 2'
            def check_ratings(scores):
                marks=page.locator('#meta .ratingMark')
                assert marks.evaluate_all("els=>els.map(el=>[el.querySelector('img').alt,el.textContent])")==scores
                if scores:
                    page.wait_for_function("() => Array.from(document.querySelectorAll('#meta .ratingMark img')).every(i=>i.naturalWidth>0)")
                    assert page.locator('#meta .ratingPair').evaluate("el=>el.scrollWidth<=el.offsetWidth+1&&el.getBoundingClientRect().right<=innerWidth")
                else:
                    assert not page.locator('#meta .ratingPair').is_visible()
            check_ratings([['TMDB','6.8/10'],['IMDb','6.9/10']])
            assert '30m' in page.inner_text('#resume')
            assert page.locator('#resume progress').get_attribute('value')=='24'
            assert 'Resume in Silo' in page.inner_text('#open-title')
            assert 'left' in page.inner_text('#timeLeft')
            assert page.locator('svg.track path.lit').count()>0
            def check_text_fit():
                # Detect both split words and intact words running outside their column.
                page.evaluate('document.fonts.ready')
                errors=page.evaluate(r"""() => {
                    const errors=[],range=document.createRange()
                    for(const label of document.querySelectorAll(
                        '.phaseName button span,.cast button span:last-child,.nodeTitle span'
                    )){
                        if(!label.getClientRects().length)continue
                        const text=label.firstChild
                        const area=label.closest('.phaseName,.cast,.nodeText').getBoundingClientRect()
                        for(const word of text.data.matchAll(/[\p{L}\d]+/gu)){
                            range.setStart(text,word.index)
                            range.setEnd(text,word.index+word[0].length)
                            const lines=range.getClientRects()
                            const box=range.getBoundingClientRect()
                            if((lines.length>1&&lines[lines.length-1].top-lines[0].top>3)||
                               box.left<area.left-2||box.right>area.right+2)
                                errors.push([word[0],text.data])
                        }
                    }
                    return errors.slice(0,5)
                }""")
                assert not errors,(page.url,page.viewport_size,errors)
            def nav_bounds():
                page.evaluate('document.fonts.ready')
                return page.locator('.brand,#homeNav a,#viewer').evaluate_all("""els=>els.map(el=>{
                    const r=el.getBoundingClientRect()
                    return [r.left,r.right,r.top,r.bottom].map(Math.round)
                })""")
            page.mouse.move(0,0)
            for width in [2560,1024]:
                page.set_viewport_size(dict(width=width,height=850))
                page.click('.brand')
                page.wait_for_selector('#current [data-id=mcu]')
                reference=nav_bounds()
                for target,selector in [('browse','#browse'),('settings','#settings')]:
                    page.click('#homeNav [data-page='+target+']')
                    page.wait_for_selector(selector)
                    assert nav_bounds()==reference,(width,target,reference,nav_bounds())
                choose('alien-predator')
                check_mark('#pick','alien-predator')
                assert page.get_by_role('link',name='Alien & Predator',exact=True).is_visible()
                assert page.locator('#wordmark').get_attribute('src')!=home_art['alien-predator'][1]
                assert not page.locator('#pick svg').count()
                assert page.get_by_text('Predators on Earth',exact=True).first.is_visible()
                dutch=page.locator('.cast [data-tip="Arnold Schwarzenegger"] img').first
                # Exercise a genuine load error with local fixtures regardless of CDN availability.
                assert dutch.evaluate("""img=>[img.src,img.dataset.fallback].some(url=>url.includes('image.tmdb.org/t/p/'))""")
                dutch.evaluate("""img=>{
                    img.hidden=false
                    img.loading='eager'
                    img.dataset.fallback='/watchpath-192.png'
                    img.src='/missing-portrait.jpg'
                }""")
                page.wait_for_function("""img=>!img.hidden&&img.naturalWidth===192&&img.src.endsWith('/watchpath-192.png')""",
                                       arg=dutch.element_handle())
                check_text_fit()
                if width==2560:
                    for w in [320,390,761,1280,1920,2560]:
                        page.set_viewport_size(dict(width=w,height=850))
                        check_text_fit()
                page.click('#pick')
                page.wait_for_selector('#browse')
                assert page.url.endswith('#franchises')
                choose('mcu')
                assert nav_bounds()==reference,(width,'watch',reference,nav_bounds())
                assert page.locator('.toolbar #timelineLink').get_attribute('href')=='#timeline/mcu'
                assert page.locator('#timelineLink').is_visible()
                assert page.locator('.hero,.hero .backdrop').evaluate_all("""els=>els.length===2&&els.every(el=>{
                    const css=getComputedStyle(el)
                    return css.animationName==='none'&&css.transform==='none'
                })""")
            assert page.locator('.road .chapterBg img').count()==page.locator('.road .phase').count()
            covers=page.locator('.road .trail').first.locator('.cover')
            for i,sign in enumerate([-1,1]):
                cover=covers.nth(i)
                page.mouse.move(0,0)
                page.wait_for_function("(args)=>new DOMMatrix(getComputedStyle(args.el).transform).b*args.sign>0.06",arg=dict(el=cover.element_handle(),sign=sign))
                cover.hover()
                assert page.locator('svg.track .connection.highlight').count()==2
                page.wait_for_function("""el=>{
                    const m=new DOMMatrix(getComputedStyle(el).transform)
                    return m.a>1.029&&Math.abs(m.b)<0.001
                }""",arg=cover.element_handle())
            page.evaluate("scrollTo({top:0,behavior:'instant'})")
            page.set_viewport_size(dict(width=375,height=812))
            assert page.locator('#open-title a').get_attribute('href')=='https://silo.example/item/movie%3Airon-man-2'
            assert sources('Iron Man 2')==[], sources('Iron Man 2')
            def targets(title):
                row=page.locator('article.node').filter(has=page.locator('.nodeTitle',has_text=title)).first
                return row.locator('.sources a').evaluate_all("links=>links.map(a=>[a.href,a.target])")
            plex='https://app.plex.tv/desktop/#!/server/test/details?key=%2Flibrary%2Fmetadata%2F'
            assert page.locator('#n3 .tick.play').is_visible()
            assert page.locator('#n2 .extra').count()==0
            page.locator('#n1 .sources a').first.hover()
            page.wait_for_selector('#watchTip')
            assert 'Watched on Plex' in page.inner_text('#watchTip')
            page.keyboard.press('Escape')
            assert not page.locator('#watchTip').count()
            assert targets('Iron Man')==[[plex+'7','_blank'],['https://silo.example/item/im','_blank']]
            assert targets('WandaVision')==[[plex+'8','_blank'],['https://silo.example/item/wv','_blank']]
            assert targets('The Incredible Hulk')==[['https://silo.example/item/h','_blank']]
            assert sources('Iron Man')==sources('WandaVision')==['Watched on Plex','Watched on Silo']
            assert sources('The Incredible Hulk')==['Watched on Silo']
            check_app_icons(page)
            if os.environ.get('WATCHPATH_ROWS'):
                page.screenshot(path=os.environ['WATCHPATH_ROWS'],clip=dict(x=0,y=530,width=375,height=280))
            page.set_viewport_size(dict(width=1200,height=800))
            check_logos('Plex','Silo')
            if os.environ.get('WATCHPATH_HEADER'):
                page.locator('#viewer').screenshot(path=os.environ['WATCHPATH_HEADER'])
            page.set_viewport_size(dict(width=375,height=812))
            assert page.locator('article.done').count()==3
            assert page.locator('article.done').filter(has_text='WandaVision').count()==1
            assert page.locator('#road').get_attribute('aria-pressed')=='true'
            assert page.locator('article .service').count()==2*mcu_size
            # Pin from the watchlist, filter from the library, then restore from Home.
            page.click('#savePack .star')
            page.wait_for_selector('#savePack [aria-pressed=true]')
            page.click('.brand')
            page.wait_for_selector('#favourites [data-id=mcu] .franchiseLogo img.readyArt')
            assert not page.locator('#current [data-id=mcu]').count()
            page.click('#favourites [data-visibility=mcu]')
            page.wait_for_selector('#home [data-id=mcu]',state='detached')
            assert page.locator('#featureMeta').get_attribute('href')!='#watch/mcu'
            page.reload()
            page.wait_for_selector('#current [data-id=dexter]')
            assert not page.locator('#home [data-id=mcu]').count()
            page.click('#search')
            page.fill('#panel input','Marvel')
            assert not page.locator('#results [href="#watch/mcu"]').count()
            page.click('#close')
            page.click('[data-page=browse]')
            page.click('#tabs [data-tab=hidden]')
            page.click('#collection [data-visibility=mcu]')
            page.wait_for_selector('#collection [data-id=mcu]',state='detached')
            page.click('.brand')
            page.wait_for_selector('#favourites [data-favourite=mcu][aria-pressed=true]')
            assert '3 of ' in page.locator('#favourites [data-id=mcu] .stats').inner_text()
            page.click('#favourites .headLink')
            page.wait_for_selector('#tabs [data-tab=favourites][aria-pressed=true]')
            assert page.locator('#collection a').count()==1
            page.click('#collection [data-favourite=mcu]')
            page.wait_for_selector('#collection a',state='detached')
            page.click('[data-tab=all]')
            page.click('#collection [data-favourite=grease]')
            page.wait_for_selector('#collection [data-favourite=grease][aria-pressed=true]')
            page.reload()
            page.wait_for_selector('#collection [data-favourite=grease][aria-pressed=true]')
            choose('mcu')
            assert page.locator('.queued').count()==5
            assert 'Thor' in page.locator('.queueCard').first.inner_text()
            page.locator('.queueCard').first.click()
            assert page.locator('#heading').inner_text().lower()=='thor'
            page.click('#close')
            page.click('#mobileOptions')
            page.wait_for_selector('#watchOptions')
            page.locator('#panel').evaluate('el=>Promise.all(el.getAnimations().map(a=>a.finished))')
            sheet=page.locator('#panel').bounding_box()
            assert abs(sheet['y']+sheet['height']-812)<2 and sheet['width']>=360,sheet
            page.click('#sheetFocus')
            page.wait_for_selector('#mapStage.focusMode')
            assert page.locator('#chapters .inFocus').count()==6
            assert page.locator('#chapters article.next.inFocus').count()==1
            page.click('#mobileOptions')
            page.click('#sheetFocus')
            page.wait_for_selector('#mapStage:not(.focusMode)')
            assert page.locator('#miniStrip i').count()==mcu_size
            page.click('#miniList')
            page.locator('#miniChapters [data-jump="16"]').click()
            page.wait_for_selector('#n16.jumpFocus')
            page.wait_for_selector('#backCurrent')
            page.click('#backCurrent')
            page.wait_for_selector('#chapters article.next.jumpFocus')
            page.click('#compare')
            assert page.locator('#positions button').count()==mcu_size
            def rank_centres(selector):
                return page.locator(selector).first.evaluate("""row=>[...row.children].slice(1).map(cell=>{
                    const rect=cell.getBoundingClientRect()
                    return Math.round(rect.left+rect.width/2)
                })""")
            assert rank_centres('.compareHeader')==rank_centres('#positions button')
            page.click('[data-rank="4"]')
            page.click('[data-sort=chronological]')
            assert 'Captain America' in page.locator('#positions button').first.inner_text()
            assert page.locator('[data-rank="4"]').get_attribute('aria-expanded')=='true'
            page.check('#comparison input')
            assert 0<page.locator('#positions button').count()<mcu_size
            page.click('#applyOrder')
            page.wait_for_selector('[data-route=chronological][aria-pressed=true]',state='attached')
            assert 'Captain America' in page.locator('article').first.text_content()
            choose_order('release')
            page.wait_for_selector('[data-route=release][aria-pressed=true]',state='attached')
            # The watched filter leaves WandaVision alone in its chapter.
            wandavision=page.locator('.trail').filter(has=page.locator('.nodeTitle',has_text='WandaVision'))
            page.click('#mobileOptions')
            page.click('[data-filter=Watched]')
            assert wandavision.locator('article').count()==1
            assert not wandavision.locator('svg.track').count()
            page.click('#mobileOptions')
            page.click('[data-filter="All titles"]')
            assert wandavision.locator('svg.track').count()==1
            # Long titles can grow taller when zoomed. Paths must still hit each poster.
            page.set_viewport_size(dict(width=320,height=825))
            page.click('[data-zoom=in]')
            page.click('[data-zoom=in]')
            check_text_fit()
            page.wait_for_function("""() => [...document.querySelectorAll('.trail .track')].every(track=>{
                const cards=track.parentElement.querySelectorAll('.node')
                return [...track.querySelectorAll('.connection[data-to]:not([data-to=""])')].every((link,i)=>{
                    const end=link.getPointAtLength(link.getTotalLength()).matrixTransform(link.getScreenCTM())
                    const box=cards[i].querySelector('.cover').getBoundingClientRect()
                    return Math.abs(end.y-(box.top+box.height/2))<2
                })
            })""")
            page.click('[data-zoom=reset]')
            for width in [375,1280]:
                page.set_viewport_size(dict(width=width,height=825))
                before=page.locator('article').first.bounding_box()['height']
                page.click('[data-zoom=in]')
                assert page.locator('article').first.bounding_box()['height']>before
                page.click('[data-zoom=out]')
                page.click('[data-zoom=out]')
                assert page.locator('article').first.bounding_box()['height']<before
                page.click('[data-zoom=fit]')
                assert page.locator('.miniMap button').count()==mcu_size
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                page.click('#overview [data-jump="7"]')
                page.wait_for_selector('article.jumpFocus[data-pos="7"]')
                assert page.locator('[data-zoom=reset]').inner_text()=='100%'
                assert not page.locator('#overview').is_visible()
            page.set_viewport_size(dict(width=375,height=812))
            assert targets('Iron Man 2')==[['https://silo.example/item/movie%3Airon-man-2','_blank']]
            def episodes():
                page.locator('article').filter(has_text='WandaVision').locator('.episodeButton').click()
                eps=page.locator('#panel .episodes li')
                assert eps.count()==2
                for i in [0,1]:
                    row=eps.nth(i)
                    assert row.locator('a').evaluate_all("aa=>aa.map(a=>a.href).sort()")==[plex+str(i+31),'https://silo.example/item/episode%3Awv-'+str(i+1)]
                    assert row.locator('.played span').inner_text()==['Plex','Silo'][i]
                page.click('#close')
            episodes()
            def toggle(mode):
                with page.expect_response(url+'/view/'+mode) as event:
                    page.click('#road' if mode=='map' else '#shelf')
                assert event.value.ok
            toggle('grid')
            page.wait_for_selector('body.shelf .trail')
            page.locator('.phaseName button').first.click()
            assert page.locator('#n1').is_hidden()
            toggle('map')
            page.wait_for_selector('body.road .phase.folded')
            choose_order('chronological')
            page.wait_for_selector('[data-route=chronological][aria-pressed=true]',state='attached')
            assert page.locator('#n1').is_visible()
            choose_order('release')
            page.wait_for_selector('#trail-0[hidden]',state='attached')
            toggle('grid')
            page.reload()
            page.wait_for_selector('body.shelf .phase.folded')
            assert page.locator('#n1').is_hidden() and page.locator('#n7').is_visible()
            page.locator('.phaseName button').first.click()
            assert page.locator('#n1 .cover').bounding_box()['height']==page.locator('#n2 .cover').bounding_box()['height']
            episodes()
            page.reload()
            page.wait_for_selector('body.shelf article.done')
            assert page.locator('article .service').count()==2*mcu_size
            page.click('#mobileOptions')
            page.click('[data-filter=Watched]')
            assert page.locator('article').count()==3
            page.evaluate("window.scrollTo({top:900,behavior:'instant'})")
            saved_y=page.evaluate('scrollY')
            page.click('#settingsLink')
            page.click('#back')
            page.wait_for_selector('body.shelf .trail')
            assert abs(page.evaluate('scrollY')-saved_y)<3
            # Timeline is local to this franchise, including on the compact toolbar.
            # Click the visible sticky link directly. Locator auto-scroll would
            # move the document before the pointer even reaches the toolbar.
            link_box=page.locator('#timelineLink').bounding_box()
            page.mouse.click(link_box['x']+link_box['width']/2,link_box['y']+link_box['height']/2)
            page.wait_for_selector('#timeline .storyRow')
            assert page.url.endswith('#timeline/mcu')
            page.click('#returnOrder')
            page.wait_for_selector('body.shelf .trail')
            assert abs(page.evaluate('scrollY')-saved_y)<3
            assert page.locator('article').count()==3
            page.click('#jump')
            assert page.locator('article').count()==mcu_size
            page.click('#search')
            page.fill('.content input','Wanda')
            page.click('#results button:first-child')
            assert page.locator('.jumpFocus').filter(has_text='WandaVision').count()==1
            toggle('map')
            page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
            other=browser.new_page()
            other.goto(url)
            other.wait_for_selector('dialog[open]')
            assert not other.locator('main').is_visible()
            def hero_links():
                return page.locator('#open-title a').evaluate_all("aa=>aa.map(a=>a.href)")
            def save_option(field,value,selector):
                with page.expect_response(url+'/'+field+'/'+value) as result:
                    page.click(selector)
                assert result.value.ok
                page.wait_for_selector('.saved:text-matches("Saved")')
            # The preferred provider has this series, but only Silo has the next episode.
            choose('walking-dead')
            page.wait_for_selector('#episode b:text-is("S01E03")')
            check_ratings([])
            assert hero_links()==['https://silo.example/item/twd%3A1%3A3']
            assert 'Showing Silo' in page.inner_text('#fallback')
            choose('dexter')
            page.wait_for_selector('#episode b:text-is("S02E02")')
            dex_links=[plex+'52','https://silo.example/item/dex%3A2%3A2']
            assert hero_links()==dex_links
            # This episode has TMDB from Silo and IMDb from Plex, independent of series scores.
            check_ratings([['TMDB','7.8/10'],['IMDb','8.5/10']])
            first=page.locator('.queued').first
            assert 'S02E10' in first.inner_text()
            assert first.locator('a').get_attribute('href')==plex+'60'
            # An exact episode link reveals its row even with Episodes collapsed.
            page.click('#n2 .cover')
            with page.expect_response(url+'/collapse/dexter/title/dexter-2/episodes') as saved:
                page.click('[data-section$="/episodes"] summary')
            assert saved.value.ok
            page.click('#close')
            first.locator('.queueCard').click()
            page.wait_for_selector('#panel [data-episode="2.10"].targetEpisode[aria-current="true"]')
            page.click('#close')
            page.click('#n2 .cover')
            assert page.locator('#panel .episodes').is_hidden()
            page.click('#close')
            assert 'Waiting to Exhale' in page.inner_text('#episode')
            assert 'Plex · 15m' in page.inner_text('#resume')
            assert page.locator('#resume progress').get_attribute('value')=='25'
            assert page.locator('article .cover img').nth(0).get_attribute('src')!=page.locator('article .cover img').nth(1).get_attribute('src')
            page.click('#open-title .episodeButton')
            page.wait_for_selector('#panel .castPanel .performer',state='attached')
            assert 'Series cast' in page.locator('#panel .castPanel summary').text_content()
            thumb=page.locator('.episodeLine img').first.get_attribute('src')
            assert thumb.startswith('/art/Silo/') and 'sig=' not in thumb
            assert page.request.get(url+thumb).headers['content-type']=='image/webp'
            assert other.request.get(url+thumb).status==401
            page.click('#close')
            page.click('#settingsLink')
            page.wait_for_selector('#settingsHeading')
            assert page.evaluate('document.documentElement.scrollWidth<=375')
            assert page.locator('#syncTimes strong').all_text_contents()==['Plex','Silo']
            page.wait_for_selector('#syncTimes .libraryNames')
            libraries=page.locator('#syncTimes .libraryNames').all_text_contents()
            assert any('Movies' in x for x in libraries) and any('Cinema' in x for x in libraries),libraries
            assert page.inner_text('#installedVersion').startswith('v')
            assert int(page.inner_text('#statComplete'))==1
            assert int(page.inner_text('#statMovies'))>0 and 'h' in page.inner_text('#statHours')
            page.click('#checkVersion')
            page.wait_for_selector('#versionStatus.updateAvailable')
            assert 'Portainer' in page.inner_text('#versionStatus')
            def force_sync():
                with page.expect_response(url+'/sync') as pending:
                    page.click('#syncNow')
                assert pending.value.ok
                page.wait_for_selector('#syncNow:enabled')
                return pending.value.json()
            before=Path(d,'calls').read_text().splitlines().count('GET /library/sections')
            fresh=force_sync()
            assert set(fresh['synced'])=={'Plex','Silo'} and all(fresh['synced'].values())
            assert not fresh['failed'] and len(fresh['library'])==size
            assert Path(d,'calls').read_text().splitlines().count('GET /library/sections')==before+1
            Path(d,'offline').touch()
            stale=force_sync()
            Path(d,'offline').unlink()
            assert stale['failed']==['Silo']
            assert stale['synced']['Silo']==fresh['synced']['Silo'] and stale['synced']['Plex']>fresh['synced']['Plex']
            assert stale['library']['dexter']['watched']==fresh['library']['dexter']['watched']
            assert page.locator('#syncTimes .stale strong').inner_text()=='Silo'
            assert 'Silo' in page.inner_text('#syncResult')
            save_option('service','Plex','[data-service=Plex]')
            save_option('service','Silo','[data-service=Silo]')
            save_option('view','grid','[data-view=shelf]')
            page.reload()
            page.wait_for_selector('#settings [data-service=Silo][aria-pressed=true]')
            page.wait_for_selector('#settings [data-view=shelf][aria-pressed=true]')
            page.click('#manage')
            click('Back to settings')
            assert page.locator('#settings').is_visible() and not page.locator('#accounts').is_visible()
            assert page.locator('#back').get_attribute('href')=='#watch/dexter'
            save_option('view','map','[data-view=road]')
            page.click('#back')
            page.wait_for_selector('body.road #episode b:text-is("S02E02")')
            assert hero_links()==dex_links[::-1]
            assert not page.locator('#fallback').is_visible()
            page.click('.brand')
            page.wait_for_selector('#homeStatus:empty',state='attached')
            page.wait_for_selector('#current [data-id=dexter]')
            page.set_viewport_size(dict(width=1360,height=900))
            page.mouse.move(1,1)
            # Leave too little room for an episode. Hover must reveal the entire
            # preview below the card and keep it open when moving to a service.
            page.locator('#current [data-id=dexter]').evaluate("el=>scrollBy({top:el.getBoundingClientRect().bottom-innerHeight+25,behavior:'instant'})")
            page.hover('#current [data-id=dexter] .art')
            page.wait_for_selector('#cardPreview .previewEpisode')
            page.hover('#cardPreview .service:first-child')
            assert page.locator('#cardPreview').evaluate('''p=>
                p.getBoundingClientRect().top>=p.parentElement.getBoundingClientRect().bottom &&
                p.getBoundingClientRect().bottom<=innerHeight''')
            assert 'S02E02' in page.inner_text('#cardPreview')
            assert set(page.locator('#cardPreview .service').evaluate_all("aa=>aa.map(a=>a.href)"))==set(dex_links)
            page.keyboard.press('Escape')
            assert not page.locator('#cardPreview').count()
            # At the page end on mobile, the fixed navigation must stay clear.
            page.set_viewport_size(dict(width=390,height=844))
            page.evaluate("scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})")
            page.locator('#home .homeCard:visible .cardPeek').last.click()
            page.wait_for_selector('#cardPreview')
            assert page.locator('#cardPreview').evaluate('''p=>
                p.getBoundingClientRect().top>=p.parentElement.getBoundingClientRect().bottom &&
                p.getBoundingClientRect().bottom<=document.querySelector('#homeNav').getBoundingClientRect().top''')
            page.click('#cardPreview .closePreview')
            page.set_viewport_size(dict(width=1360,height=900))
            page.click('#dots [aria-label="Dexter"]')
            assert 'S02E02' in page.inner_text('.spotlight .episode')
            assert page.locator('#home .actions a').evaluate_all("aa=>aa.map(a=>a.href)")==dex_links[::-1]
            page.click('#next')
            assert page.locator('#featureMeta').get_attribute('href')!='#watch/dexter'
            page.click('#prev')
            assert page.locator('#featureMeta').get_attribute('href')=='#watch/dexter'
            page.click('#search')
            for term in ('Harry Potter','Fantastic Beasts','Wizarding World'):
                page.fill('.content input',term)
                assert page.locator('#results a[href="#watch/harry-potter"]').inner_text()=='Wizarding World'
            page.fill('.content input','Walking')
            page.click('#results a')
            page.wait_for_selector('#top article')
            choose_order('chronological')
            page.wait_for_selector('[data-route=chronological][aria-pressed=true]',state='attached')
            assert 'Fear the Walking Dead' in page.locator('#top article .nodeTitle').first.text_content()
            page.click('.brand')
            page.click('#current [data-id=dexter]')
            page.wait_for_selector('#top article')
            page.set_viewport_size(dict(width=375,height=812))
            page.emulate_media(reduced_motion='reduce')
            themes={}
            patterns=set()
            for mode in ('map','grid'):
                if mode=='grid':
                    toggle(mode)
                for p in catalog:
                    order=p['routes']['chronological']
                    assert order['name']=='Chronological'
                    assert sorted(order['keys'])==sorted(n['key'] for n in p['nodes'])
                    choose(p['id'])
                    page.wait_for_selector('article')
                    check_mark('#pick',p['id'])
                    assert page.locator('#pick.finished').count()==int(p['id']=='harry-potter')
                    if p['id'] in ('indiana-jones','kingsman'):
                        assert page.locator('#wordmark').get_attribute('src').startswith('https://images.metahub.space/logo/')
                    theme=page.evaluate('''() => {
                        const css=getComputedStyle(document.body)
                        return ['--accent','--base','--scenery'].map(k=>css.getPropertyValue(k)).concat([
                            css.backgroundColor,getComputedStyle(document.querySelector('#nextTag')).backgroundColor,
                            getComputedStyle(document.querySelector('.brand svg')).color
                        ])
                    }''')
                    assert all(theme) and '/tt' in theme[2],p['id']
                    pattern=page.locator('#chapters').evaluate("""el=>{
                        const css=getComputedStyle(el)
                        return [css.backgroundImage,css.backgroundSize]
                    }""")
                    assert pattern[0].startswith('radial-gradient(') and pattern[1]=='14px 14px',pattern
                    patterns.add(tuple(pattern))
                    assert themes.setdefault(p['id'],theme)==theme
                    if p['id']=='dexter':
                        assert page.locator('article.done').count()==1
                        assert sources('Dexter (Season 1)')==['Watched on Plex']
                        assert sources('Dexter (Season 2)')==['Watched on Silo']
                    for key,r in p['routes'].items():
                        choose_order(key)
                        page.wait_for_selector('[data-route="'+key+'"][aria-pressed=true]',state='attached')
                        assert page.locator('article').count()==len(r.get('steps',r['keys']))
                        check_text_fit()
                        assert page.locator('.cast [data-tip]:not(:has(.portrait img))').count()==0,(p['id'],key)
                        if mode=='map' and p['id']=='starwars' and key=='chronological':
                            # The five Andor story steps share a single set of debuts.
                            assert page.locator('.cast [data-tip="Denise Gough"]').count()==1
                            assert page.locator('.cast [data-tip="Amandla Stenberg"]').count()==2
                        assert page.locator('#mobileOptions').evaluate("el=>el.scrollWidth<=el.clientWidth+1"),(p['id'],key)
                        if mode=='map':
                            assert page.locator('#miniStrip').evaluate("""strip=>strip.scrollWidth<=strip.clientWidth+1 &&
                                [...strip.children].every(mark=>mark.getBoundingClientRect().width>0)"""),(p['id'],key)
                            assert page.locator('#chapters .trail:not([hidden])').evaluate_all("""trails=>trails.every(t=>
                                t.querySelectorAll('svg.track').length===Number(t.querySelectorAll('article').length>1)
                            )"""),(p['id'],key)
                        if p['id']=='harry-potter':
                            assert not page.locator('#label').is_visible()
                            check_ratings([])
                            assert not page.locator('#queue').is_visible()
                            check_mark('#watchlist h1','harry-potter')
                            assert not page.locator('#wordmark').count()
                            assert 'completed' in page.locator('#pick').get_attribute('aria-label')
                            assert page.inner_text('#percent')=='100%'
                            assert page.locator('.phase.complete .finishedMark').count()==page.locator('.phase').count()
                        else:
                            assert 'UP NEXT' in page.inner_text('#label')
                        assert page.evaluate('document.documentElement.scrollWidth<=375'),(p['id'],key)
            assert len(patterns)==1
            assert len({t[0] for t in themes.values()})==size
            assert len({t[2] for t in themes.values()})==size
            choose('mcu')
            page.wait_for_selector('[data-route=essentials][aria-pressed=true]',state='attached')
            choose_order('release')
            page.wait_for_selector('[data-route=release][aria-pressed=true]',state='attached')
            page.wait_for_selector('article.done')
            page.wait_for_selector('#error:empty',state='attached')
            with page.expect_response(url+'/collapse/mcu/release/iron-man-3') as saved:
                page.locator('.phaseName button').nth(1).click()
            assert saved.value.ok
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
            page.wait_for_selector('#homeStatus:text-matches("out of date")')
            page.click('#current [data-id=mcu]')
            page.wait_for_selector('#error:text-matches("Showing saved")')
            assert page.locator('#shelf').get_attribute('aria-pressed')=='true'
            assert page.locator('#n1').is_visible() and page.locator('#n7').is_hidden()
            episodes()
            assert page.locator('article.done').count()==3
            assert page.locator('#resume progress').get_attribute('value')=='24'
            assert page.locator('#homeNav').is_visible()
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
            assert page.locator('#upcoming').is_hidden() and page.locator('#branchContents').is_hidden()
            assert page.locator('#n7').is_visible()
            page.click('#savePack [aria-label="Restore Marvel Cinematic Universe"]')
            page.wait_for_selector('#savePack [aria-label="Hide Marvel Cinematic Universe"]')
            Path(d,'offline').touch()
            page.click('#viewer')
            silo()
            page.wait_for_selector('article.done')
            page.wait_for_selector('#error:text-matches("Partial progress")')
            assert page.locator('#upcoming').is_visible() and page.locator('#n7').is_hidden()
            page.click('#viewer')
            click('Disconnect Plex')
            check_logos('Silo')
            page.click('[data-page=browse]')
            page.wait_for_selector('#collection [data-id=harry-potter]')
            assert card('harry-potter').text_content()=='Wizarding World'
            page.click('#viewer')
            # Plex is already disconnected, so its sign-in button is present
            # even before logout. Wait for the response and the other button.
            with page.expect_response(url+'/logout') as logout:
                click('Sign out of Watchpath')
            assert logout.value.ok
            page.wait_for_selector('#people button:text-is("Sign in with Silo")')
            page.wait_for_selector('#people button:text-is("Sign in with Plex")')
            assert not list(vault.glob('*.session'))
            # Each sign-in uses a fresh cookie jar, including for returning viewers.
            def test_view(provider,expected,change=None,profile=0,service=None):
                ctx=pw.request.new_context(base_url=url,extra_http_headers={'X-Watchpath':'1'})
                def post(path,**headers):
                    res=ctx.post('/'+path,headers={'X-Version':version,**headers})
                    assert res.ok,(path,res.status)
                    return res.json()
                version=''
                version=post('session')['version']
                post('start/'+provider)
                data=post('poll/'+provider)
                if provider=='Silo':
                    assert len(data['choices'])==2
                    data=post('select/Silo',**{'X-Choice':str(profile),'X-Pin':'1234' if profile else ''})
                assert data['ok']
                session=post('session')
                version=session['version']
                assert session['view']==expected,(provider,session['view'])
                assert session['service']==service
                assert session['favourites']==(['grease'] if provider=='Silo' and profile==1 else [])
                closed={key for key,v in session['collapsed'].items() if v}
                if provider=='Silo' and profile==1:
                    assert closed=={'mcu/release/iron-man-3','dexter/title/dexter-2/episodes'},closed
                elif provider=='Plex' and (change or service=='Plex'):
                    assert closed=={'mcu/queue','mcu/branches','mcu/title/iron-man/cast'},closed
                else:
                    assert not closed,closed
                for path in ['collapse/invalid/queue','expand/mcu/other/iron-man','collapse/mcu/release/thor',
                             'collapse/mcu/title/iron-man/episodes','collapse/mcu/queue,mcu/invalid']:
                    assert ctx.post('/'+path,headers={'X-Version':version}).status==400
                assert post('session')['collapsed']==session['collapsed']
                assert ctx.post('/favourite/unknown',headers={'X-Version':version}).status==400
                assert ctx.post('/service/unknown',headers={'X-Version':version}).status==400
                for path in ('ratings/unknown/movie','ratings/mcu/not-a-title','ratings/mcu/iron-man/1.1','ratings/dexter/dexter-2','ratings/dexter/dexter-2/999.99'):
                    assert ctx.post('/'+path,headers={'X-Version':version}).status==400
                assert ctx.post('/hide/invalid',headers={'X-Version':version}).status==400
                assert ctx.post('/route/mcu/invalid',headers={'X-Version':version}).status==400
                assert ctx.post('/order/invalid',headers={'X-Version':version}).status==400
                if provider=='Plex' and expected=='grid' and service=='Plex':
                    assert session['order']=='chronological' and session['hideDone']
                    assert session['hidden']==['ncis']
                else:
                    assert session['order']=='release' and not session['hideDone'] and not session['hidden']
                if change:
                    post('order/chronological')
                    post('hideDone/yes')
                    post('hide/ncis')
                    assert post('view/'+change)['view']==change
                    assert post('service/Plex')['service']=='Plex'
                post('logout')
                ctx.dispose()
            test_view('Silo','grid',profile=1,service='Silo')
            test_view('Silo','map',profile=0)
            test_view('Plex','map','grid')
            Path(d,'other-viewer').touch()
            test_view('Plex','map')
            Path(d,'other-viewer').unlink()
            test_view('Plex','grid',service='Plex')
            assert not list(vault.glob('*.session'))
            # Legacy plain-text layouts must still load after an upgrade.
            identity=b'["Plex","http://plex.test","42"]'
            old_view=vault/(hashlib.sha256(identity).hexdigest()+'.view')
            old_view.write_text('grid')
            test_view('Plex','grid')
            assert not errors,errors
            browser.close()
        allowed={'POST /auth/refresh','POST /pins','POST /auth/device/start','POST /auth/device/poll','POST /profiles/2/verify-pin'}
        assert Path(d,'calls').read_text().count('GET /library/metadata/9/allLeaves')==4
        assert all(c.startswith('GET ') or c in allowed for c in Path(d,'calls').read_text().splitlines())
        print('Passed compact watch options, focus, minimap, back to Up Next, statistics, update check, service health, chapter art, hover preview, matching card, header and timeline artwork, franchise logo assets and fallbacks, per-viewer hiding and restore, still banner, gradients, manual sync, swipe dismissal, tooltips, chapter jumps, loading state, poster lighting, per-viewer section persistence, title details, motion preferences, favourites, zoom, comparison, Next 5, franchise search, timelines, branches, viewer-specific visibility and orders, PWA, playback positions, runtime, artwork isolation, Settings, viewer isolation, Up Next, exact episode links, service fallback, read-only sync, restart, outage, logout and all routes and themes in both layouts')
    finally:
        proc.terminate()
        proc.wait()
