import {researchGuide,storyOrder} from './research.mjs'
import {setupNavigation} from './navigation.mjs'
import {setupCards,cardStats,peekButton} from './cards.mjs'
import {refreshSettings} from './settings.mjs'
import {setupTips,setupSheet} from './interactions.mjs'
import {setupContrast} from './contrast.mjs'
import {scrollMemory} from './scroll.mjs'
import {period,credit,events,timelineRows,diagram,storyList,storyInset} from './atlas.mjs'
import {steps,entry,chapters,remaining,poster,upcoming,compareOrders} from './timing.mjs'
const $=s=>document.querySelector(s)
const dialog=$('#accounts'),notice=$('#notice'),people=$('#people')
const loading=$('#loading')
setupTips()
setupSheet($('#panel'))
setupContrast()
let version,session,attempt=0
let installPrompt
if(!window.isSecureContext)$('#installHelp').textContent='Open Watchpath over HTTPS to install it.'
else if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{
  $('#installHelp').textContent='Installation is unavailable in this browser session.'
})
if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)$('#installation').hidden=true
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault()
  installPrompt=event
  $('#install').hidden=false
})
$('#install').onclick=async()=>{
  if(!installPrompt)return
  const prompt=installPrompt
  installPrompt=null
  $('#install').hidden=true
  await prompt.prompt()
}
window.addEventListener('appinstalled',()=>$('#installation').hidden=true)

let sectionWrites=Promise.resolve()
let catalogRevision,reloading
async function sameCatalog(response){
  const revision=response.headers.get('X-Watchpath-Catalog')
  if(!revision)return
  catalogRevision??=revision
  if(revision===catalogRevision)return
  // Never apply new progress rows to an older map. Finish any section saves
  // and let the viewer close an open title before refreshing this page.
  reloading??=(async()=>{
    const panel=$('#panel')
    if(panel.open)await new Promise(resolve=>panel.addEventListener('close',resolve,{once:true}))
    await sectionWrites
    location.reload()
    throw Error('A newer catalog is available')
  })()
  return reloading
}
async function api(path,extra={},keepalive=false){
  if(path==='logout'||path.startsWith('disconnect/'))await sectionWrites
  const res=await fetch('/'+path,{method:'POST',keepalive,headers:{'X-Watchpath':'1','X-Version':version||'',...extra}})
  if(res.status===401){location.reload();throw Error()}
  if(!res.ok)throw Error()
  if(/^(session|catalog-update|dashboard|progress|cached|check|sync)(\/|$)/.test(path))await sameCatalog(res)
  return res.json()
}
function providerLogo(provider){
  const logo=document.createElement('img')
  logo.src=provider==='Plex'?'/plex.svg':'/silo.webp'
  logo.alt=''
  return logo
}
function button(label,fn,provider){
  const b=document.createElement('button')
  b.textContent=label
  if(provider){
    b.className='provider'
    b.prepend(providerLogo(provider))
  }
  b.onclick=async()=>{
    b.disabled=true
    try{await fn()}catch{notice.textContent='Connection failed. Check access and try again.'}
    finally{b.disabled=false}
  }
  people.append(b)
}
function menu(){
  attempt++
  people.replaceChildren()
  notice.textContent=session.providers.length?'':'Set PLEX_URL or SILO_URL in Portainer and redeploy.'
  for(const name of session.providers){
    if(session.connected.includes(name))button('Disconnect '+name,async()=>{await api('disconnect/'+name);changed()})
    else button('Sign in with '+name,()=>connect(name),name)
  }
  if(session.connected.length){
    button('Sign out of Watchpath',async()=>{await api('logout');history.replaceState(null,'',location.pathname);changed()})
    button('Back to settings',()=>{
      dialog.close()
      if($('#settings').hidden)location.hash=$('#settingsLink').hash
    })
  }
}
async function connect(name){
  const token=++attempt
  people.replaceChildren()
  button('Cancel',menu)
  notice.textContent='Preparing sign-in…'
  const data=await api('start/'+name)
  if(token!==attempt)return
  const link=document.createElement('a')
  link.href=data.url
  link.target='_blank'
  link.rel='noopener noreferrer'
  link.textContent='Open '+name+' to approve →'
  people.prepend(link)
  notice.textContent=(data.code?'Code '+data.code+' · ':'')+'Approve in the new tab, then return here.'
  let delay=data.delay
  while(token===attempt){
    await new Promise(resolve=>setTimeout(resolve,Math.max(3,delay||5)*1000))
    if(token!==attempt)return
    const r=await api('poll/'+name)
    if(token!==attempt)return
    if(r.ok)return changed()
    if(r.choices){
      people.replaceChildren()
      notice.textContent='Choose your Silo viewer.'
      const pin=document.createElement('input')
      pin.type='password'
      pin.placeholder='Silo PIN if required'
      pin.inputMode='numeric'
      if(r.choices.some(c=>c.has_pin))people.append(pin)
      r.choices.forEach((c,i)=>button(c.name+(c.has_pin?' · PIN':''),async()=>{
        const value=pin.value
        pin.value=''
        await api('select/Silo',{'X-Choice':String(i),'X-Pin':value})
        changed()
      }))
      button('Cancel',menu)
      return
    }
    delay=r.delay
  }
}
const changes=typeof BroadcastChannel==='function'?new BroadcastChannel('watchpath-session'):null
if(changes)changes.onmessage=()=>location.reload()
function changed(){
  changes?.postMessage('changed')
  location.reload()
}
$('#viewer').onclick=()=>{menu();dialog.showModal()}
dialog.oncancel=e=>{if(!session?.connected.length)e.preventDefault()}
dialog.onclose=()=>attempt++
try{
  session=await api('session')
  version=session.version
  if(session.connected.length){
    const viewer=$('#viewer')
    viewer.replaceChildren()
    viewer.dataset.tip='Manage connected accounts'
    viewer.setAttribute('aria-label','Manage accounts: '+session.connected.join(' + '))
    session.connected.forEach((name,i)=>{
      if(i)viewer.append(' + ')
      const label=document.createElement('span')
      label.textContent=name
      viewer.append(providerLogo(name),label)
    })
    $('#settingsLink').hidden=false
    await start()
  }else{loading.hidden=true;$('#viewer').click()}
}catch{
  loading.hidden=true
  notice.textContent='Unable to load Watchpath. Reload to retry.'
  dialog.showModal()
}
async function start(){
const prefix='watchpath.'
const services=['Plex','Silo'].filter(s=>session.connected.includes(s))
const icons={Plex:'/plex.svg',Silo:'/silo.webp'}
const response=await fetch('/watch-data')
await sameCatalog(response)
const {catalog,portraits,story,cast,research}=await response.json()
let ready=false,progress=null,saving=false
const $$=s=>[...document.querySelectorAll(s)]
const drawings={
 person:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
 focus:'M9 4H4v5M15 4h5v5M4 15v5h5m6 0h5v-5M9 12a3 3 0 1 1 6 0 3 3 0 1 1-6 0',
 info:'M12 8v.1M12 11v5m10-4a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
 chapters:'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
 sync:'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-2l1 3M3 14l1 3a8.5 8.5 0 0 0 16-2',
 play:'M7 4l13 8-13 8z',pause:'M8 5v14m8-14v14',
 star:'M12 2l3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1z',
 compare:'M3 6h17m-4-4 4 4-4 4M21 18H4m4 4-4-4 4-4',
 fit:'M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5',
 minus:'M5 12h14',plus:'M5 12h14M12 5v14',
 timeline:'M2 12h20M6 12V8m6 4v4m6-4V8M8 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M14 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 home:'M3 11 12 3 21 11V21H15V14H9V21H3Z',
 hide:'M3 3L21 21M10 5Q17 4 22 12L19 16M5 8L2 12Q8 22 17 18M10 10Q8 16 14 14',
 eye:'M2 12Q12 -3 22 12Q12 27 2 12M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
 prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',right:'M4 12h16m-7-7 7 7-7 7',
 settings:'M9 4l1-2h4l1 2 2 1 2.3-.1 2 3.5L20 10.5v3l1.3 2.1-2 3.5L17 19l-2 1-1 2h-4l-1-2-2-1-2.3.1-2-3.5L4 13.5v-3L2.7 8.4l2-3.5L7 5z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 back:'M20 12H4m7-7-7 7 7 7',
 down:'M6 9l6 6 6-6',search:'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',arrow:'M12 3v17m-6-6 6 6 6-6',filter:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',route:'M7 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M7 5h10a3.5 3.5 0 0 1 0 7H7a3.5 3.5 0 0 0 0 7h10M21 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0',grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',x:'M5 5l14 14M5 19 19 5',check:'M4 12l5 5L20 6'}
const svg=(kind,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${kind==='check'?3.3:2}" stroke-linecap="round" stroke-linejoin="round"><path d="${drawings[kind]}"/></svg>`
$$('[data-icon]').forEach(x=>x.innerHTML=svg(x.dataset.icon,x.dataset.icon==='search'?22:18))
const media=(n,t)=>`https://images.metahub.space/${t}/${t==='background'?'large':'medium'}/${n.imdb}/img`
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const guide=researchGuide(research,story,escape,svg)
const num=i=>String(i).padStart(2,'0')
const dialog=$('#panel'),content=$('.content')
function expandPanel(wide){
 dialog.classList.toggle('wide',wide)
 const toggle=$('#expandPanel')
 toggle.dataset.tip=wide?'Restore details':'Expand details'
 toggle.setAttribute('aria-label',toggle.dataset.tip)
 toggle.setAttribute('aria-pressed',String(wide))
}
$('#expandPanel').onclick=()=>expandPanel(!dialog.classList.contains('wide'))
function pop(t,html,titlePanel=false){
 $('#heading').textContent=t
 $('#heading').classList.toggle('sr-only',titlePanel)
 $('#expandPanel').hidden=!titlePanel
 dialog.classList.toggle('titlePanel',titlePanel)
 expandPanel(false)
 content.innerHTML=html
 dialog.classList.toggle('toolsSheet',!!content.querySelector('#watchOptions,#chapterList,#miniChapters,#comparison,#orderGuide'))
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
$('#close').onclick=()=>dialog.close()
dialog.onclick=e=>{
 if(e.target!==dialog)return
 const {left,right,top,bottom}=dialog.getBoundingClientRect()
 if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)dialog.close()
}
let mode=session.view==='grid'?'shelf':'road'
let preferred=session.providers.includes(session.service)?session.service:services[0]
let franchise=catalog[0],route,rows,next,filter='All titles',people=[]
let noticeId
function notice(text,warning=false,undoId){
 const toast=$('#toast')
 clearTimeout(noticeId)
 toast.classList.toggle('warning',warning)
 toast.innerHTML=svg(warning?'info':'check',17)+'<span>'+escape(text)+'</span>'
 if(undoId){
   const undo=document.createElement('button')
   undo.textContent='Undo'
   undo.onclick=()=>setVisibility(undoId)
   toast.append(undo)
 }
 toast.hidden=false
 noticeId=setTimeout(()=>{toast.hidden=true},undoId?6500:warning?4200:2200)
}
const tv=n=>n.type==='movie'?'Movie':'Series'
// Accent, dark background, and signature backdrop for each franchise.
const themes={
 'alien-predator':['#a6e843','#080f0a','tt0078748'],
 'conjuring':['#a0c2cf','#081114','tt1457767'],
 'dceu':['#edc77f','#100f0e','tt12361974'],
 'fast-and-furious':['#46ebd8','#051318','tt1596343'],
 'final-destination':['#86bafc','#080d19','tt0195714'],
 'harry-potter':['#edc37c','#0a1019','tt0304141'],
 'hunger-games':['#ff9c59','#150d0b','tt1951264'],
 'john-wick':['#ff73b8','#100920','tt10366206'],
 'mcu':['#ff4e54','#0f090c','tt4154796'],
 'middle-earth':['#dfbf7b','#0e130f','tt0120737'],
 'startrek':['#74c8ff','#07101f','tt0796366'],
 'starwars':['#ffdb4f','#060a15','tt0080684'],
 'transformers':['#59d8fa','#071219','tt0418279'],
 'xmen':['#b8a5ff','#0c0b1a','tt1877832'],
 'dexter':['#ff5b58','#15080b','tt0773262'],
 'power-universe':['#f4cb82','#120f0a','tt3281796'],
 'walking-dead':['#c5cb98','#0e100c','tt1520211']
}
// Keep the catalog format compatible with older clients that used a texture slot.
for(const p of catalog)if(p.theme){
 const [accent,base,,imdb]=p.theme
 themes[p.id]=[accent,base,imdb]
}else themes[p.id]??=['#ff5358','#0f1015',p.nodes[0].imdb]

function applyTheme(){
 const [accent,base,imdb]=themes[franchise.id]||themes.mcu
 const body=document.body
 body.dataset.font=story[franchise.id].font
 body.style.setProperty('--accent',accent)
 body.style.setProperty('--base',base)
 body.style.setProperty('--scenery','url("'+media({imdb},'background')+'")')
}

// The visible image also supplies the light behind it. This works with
// cross-origin artwork without reading pixels or requesting a palette service.
document.addEventListener('load',e=>{
 const image=e.target
 if(!image.matches?.('img[data-fallback]'))return
 image.classList.add('readyArt')
 if(!image.matches('.cover>img,.art>img,.detailPoster>img,.still>img'))return
 const target=image.closest('.cover,.homeCard,.collectionCard,.detailPoster,.queued')
 if(target&&image.currentSrc)target.style.setProperty('--artwork','url("'+image.currentSrc+'")')
},true)
document.addEventListener('error',e=>{
 const image=e.target
 if(!image.matches?.('img'))return
 if(image.dataset.fallback){
   const paths=image.dataset.fallback.split(' ')
   image.src=paths.shift()
   image.dataset.fallback=paths.join(' ')
 }else if(image.hasAttribute('data-fallback')||image.closest('.portrait'))image.hidden=true
},true)

// Rank exact matches ahead of missing titles, and live results ahead of stale ones.
function clock(seconds){
 const mins=Math.ceil(seconds/60)
 return [mins>=60?Math.floor(mins/60)+'h':'',mins%60||mins<60?mins%60+'m':''].filter(Boolean).join(' ')
}
function timeLabel(keys,states){
 const {time,estimated,unknown}=remaining(keys,states)
 if(!time&&unknown)return 'Time unavailable'
 return (unknown?'At least ':estimated?'≈ ':'')+clock(time)+' left'
}
function resumeInfo(play,compact=false){
 if(!play?.elapsed)return ''
 const percent=play.duration?Math.min(99,Math.floor(100*play.elapsed/play.duration)):0
 const position=clock(play.elapsed)
 const text=play.resume+' · '+position+(play.duration?' of '+clock(play.duration):'')
 const bar=play.duration?'<progress value="'+percent+'" max="100" aria-label="'+text+'"></progress>':''
 return '<div class="resumeBar" data-tip="'+text+'">'+bar+(compact?'':'<span>'+text+'</span>')+'</div>'
}
function setArtwork(image,sources){
 const paths=[...new Set(sources.filter(Boolean))]
 if(image.dataset.art===paths.join(' '))return
 image.classList.remove('readyArt')
 image.dataset.art=paths.join(' ')
 image.hidden=false
 image.dataset.fallback=paths.slice(1).join(' ')
 if(paths.length)image.src=paths[0]
 else image.hidden=true
}
function artTag(sources,lazy=true,measure=false){
 const paths=[...new Set(sources.filter(Boolean))]
 if(!paths.length)return ''
 return '<img alt="" '+(measure?'crossorigin="anonymous" ':'')+(lazy?'loading="lazy" ':'')+'src="'+escape(paths[0])+'" data-fallback="'+escape(paths.slice(1).join(' '))+'">'
}
function backdrop(n,state,episode){
 const still=episode?.fallback||state?.fallback
 return [state?.background,episode?.still,still?.replace('/medium_landscape/','/original_untouched/'),media(n,'background')]
}
// The first title in a watch order is not always the franchise's best-known logo.
const titleLogo=imdb=>media({imdb},'logo')
const franchiseLogos={
 mcu:['/marvel.svg'],dceu:['/dc.svg'],monsterverse:['/monsterverse.png'],
 'harry-potter':['/wizarding-world.svg'],
 'indiana-jones':['/indiana-jones.svg'],kingsman:['/kingsman.svg'],
 'middle-earth':['/lotr.svg'],starwars:[titleLogo('tt0076759')],
 'alien-predator':[titleLogo('tt0370263')],
 arrowverse:[titleLogo('tt2193021'),titleLogo('tt3107288')],
 'power-universe':[titleLogo('tt3281796')],
 'walking-dead':[titleLogo('tt1520211')]
}
function brandMark(p,lazy=true){
 const logos=franchiseLogos[p.id]||[media(p.nodes.find(n=>n.title.split(' (')[0]===p.name)||p.nodes[0],'logo')]
 return '<span class="franchiseLogo">'+logos.map(src=>artTag([src],lazy)).join('')+'</span><span class="fallback">'+escape(p.name)+'</span>'
}
function franchiseHeading(el,p){
 if(el.dataset.id===p.id)return
 el.dataset.id=p.id
 el.setAttribute('aria-label',p.name)
 el.innerHTML=brandMark(p,false)
}
function heroTitle(item){
 const heading=$('.hero h1')
 if(!item)return franchiseHeading(heading,franchise)
 const src=media(item,'logo')
 if(heading.querySelector('#wordmark')?.src!==src){
   delete heading.dataset.id
   heading.innerHTML='<img id="wordmark" alt="" data-fallback="" src="'+escape(src)+'"><span></span>'
 }
 const label=item.episodes.some(ep=>!ep.sources.length)?seriesName(item):item.title
 heading.setAttribute('aria-label',label)
 heading.querySelector('span').textContent=label
}
function franchiseArt(p,checked=false){
 const background=media({imdb:themes[p.id][2]},'background')
 const badge=checked?'<i class="badge">'+svg('check')+'</i>':''
 return '<div class="art" aria-hidden="true">'+artTag([background])+brandMark(p)+badge+'</div>'
}
function serviceOrder(links,failed=progress?.failed||[]){
 const rank=name=>(links[name]?(failed.includes(name)?2:0):4)+(name===preferred?0:1)
 return services.toSorted((a,b)=>rank(a)-rank(b))
}
function serviceButtons(title,links={},sources=[],hero=false,failed,play){
 return serviceOrder(links,failed).map(name=>{
  const played=sources.includes(name)
  const href=links[name]
  const label=escape(`${title} · ${name}`)
  const icon=`<img src="${icons[name]}" alt="${played?'Watched on '+name:''}">`
  const offset=!played&&!play?.done&&play?.streams?.[name]?.position
  const verb=offset?'Resume in ':'Open in '
  const contents=icon+`<span>${hero?verb:''}${name}</span>`+(played&&!hero?svg('check',14):'')
  if(!href){
   if(hero)return ''
   return `<button type="button" class="service missing" aria-disabled="true" aria-label="${label} unavailable" data-tip="No match in ${name}" data-missing="${name}">${contents}</button>`
  }
  const action=escape(`${offset?'Resume':'Open'} ${title} in ${name}${played?' · Watched on '+name:''}`)
  return `<a class="service${played?' played':''}" data-tip="${action}" aria-label="${action}" target="_blank" rel="noopener noreferrer" href="${escape(href)}">${contents}</a>`
 }).join('')
}
function episodeCode(ep){
 const [season,number]=ep.id.split('.')
 return 'S'+num(season)+'E'+num(number)
}
function seriesName(n){
 return n.title.replace(/ · S\d+E\d+.*$/,'').replace(/ \(Seasons? [^)]+\)$/,'')
}
function episodeHeading(ep){
 return '<b>'+escape(episodeCode(ep))+'</b> <span>'+escape(ep.title||'')+'</span>'
}
function watchStatus(n){
 if(n.seen)return 'Watched'
 if(n===next)return 'Up next'
 return n.state.partial?.elapsed||n.state.elapsed||n.counts?.[0]?'In progress':'Unwatched'
}
function episodeLabel(ep){
 return [episodeCode(ep),ep.title].filter(Boolean).join(' · ')
}
function portrait({actor,name,photo,photoFallback}){
 // Role stills belong to the individual credit. Only headshots can follow an actor across titles.
 const shots=portraits[actor]||[]
 const face=shots.find(url=>url.startsWith('https://media.themoviedb.org/'))
 const alternate=face&&'https://image.tmdb.org/t/p/w185/'+face.split('/').at(-1)
 const image=artTag([photo,photoFallback,...shots,alternate])
 const placeholder=image?svg('person',20):escape((actor||name).split(' ').map(part=>part[0]).join('').slice(0,2))
 return '<span class="portrait" aria-hidden="true">'+placeholder+image+'</span>'
}
function creditFaces(list,debuts=false){
 return list.map(c=>{
   const label=debuts?c.name:c.actor||c.name
   const subtitle=debuts?c.actor:c.actor&&c.name
   return '<div class="performer">'+portrait(c)+'<div><strong>'+escape(label)+'</strong>'+
     (subtitle?'<small>'+escape(subtitle)+'</small>':'')+
     (c.film?'<small class="debutFilm">'+escape(c.film)+'</small>':'')+'</div></div>'
 }).join('')
}
function section(key,label,body,forceOpen){
 const open=forceOpen??!(session.collapsed[key]??key.endsWith('/debuts'))
 return '<details class="detailGroup" data-section="'+escape(key)+'" data-open="'+open+'"'+(open?' open':'')+'><summary>'+escape(label)+svg('down',17)+'</summary>'+body+'</details>'
}
// Native details also emit a toggle when created open. Save only changes.
content.addEventListener('toggle',e=>{
 const group=e.target
 if(!group.dataset.section||group.dataset.open===String(group.open))return
 group.dataset.open=String(group.open)
 saveSections([group.dataset.section],!group.open)
},true)
function castSection(n,key,focusEpisodes){
 const list=(cast[n.imdb]||[]).map(c=>{
   const debut=n.introduces?.find(x=>x.actor===c.actor)
   return {...c,name:c.name||debut?.name}
 })
 if(!list.length)return ''
 return '<div class="castPanel">'+section(key,n.type==='movie'?'Cast':'Series cast','<div class="castGrid">'+creditFaces(list)+'</div>',focusEpisodes?false:undefined)+'</div>'
}
function details(n,episodeId,episodeFocus=false){
 const d=story[franchise.id]
 const grouped=new Set(n.episodes.map(ep=>ep.id.split('.')[0])).size>1
 let lastSeason
 const episodes=n.episodes.map(ep=>{
   const season=Number(ep.id.split('.')[0])
   const heading=grouped&&season!==lastSeason?
     '<li class="seasonHead">'+artTag([poster(n,season),ep.poster,ep.fallback,media(n,'poster')])+'Season '+season+'</li>':''
   lastSeason=season
   const title=episodeLabel(ep)
   return heading+`<li data-episode="${escape(ep.id)}"><div class="episodeLine">${artTag([ep.still,ep.fallback,media(n,'background')])}<div>${ep.sources.length?'✓ ':''}${escape(title)}<small class="episodeDate">${escape(period(d,n,ep.id))} ${credit(d,n,ep.id)}</small>${resumeInfo(ep)}</div></div><div class="providers">${serviceButtons(seriesName(n)+' '+title,ep.links,ep.sources,false,undefined,ep)}</div></li>`
 }).join('')
 const state=watchStatus(n)
 const info=[n.year,tv(n),n.group,n.counts?n.counts.join(' of ')+(n.counts[1]===1?' episode':' episodes')+' watched':null]
 if(n.type==='movie'&&n.state.duration)info.push((n.state.estimated?'≈ ':'')+clock(n.state.duration))
 const links=events(d,n)
 const art=[media(n,'background'),...backdrop(n,n.state,n.episodes.find(e=>!e.done))]
 const cover=artTag([n.state.cover,n.state.poster,n.state.fallback,media(n,'poster')],false)
 const summary='<div class="detailHeader">'+artTag(art,false,true)+
   '<div class="detailPoster">'+cover+'</div><div class="detailCopy">'+
   '<div class="detailState">'+svg(n.seen?'check':n===next?'play':state==='In progress'?'pause':'eye',15)+state+'</div>'+
   '<h2>'+escape(n.title)+'</h2><div class="detailMeta">'+info.filter(Boolean).map(escape).join(' · ')+'</div>'+
   '<div class="storyInfo">Story · '+escape(period(d,n))+' '+credit(d,n)+'</div>'+
   (links.length?'<div class="connections">'+escape(links.join(' · '))+'</div>':'')+
   resumeInfo(n.state)+'<div class="providers">'+serviceButtons(n.title,n.links,n.services,false,undefined,n.state)+'</div></div></div>'
 const prefix=franchise.id+'/title/'+(n.base||n.key)+'/'
 const focusEpisodes=!!episodeId||episodeFocus
 const epPanel=episodes?section(prefix+'episodes','Episodes','<ol class="episodes">'+episodes+'</ol>',focusEpisodes?true:undefined):''
 const castPanel=castSection(n,prefix+'cast',focusEpisodes)
 const placement=guide.placement(franchise,storyOrder(franchise,route),n,session.collapsed[prefix+'placement']===false)
 const debuts=n.introduces?.length?section(prefix+'debuts','Character debuts','<div class="castGrid">'+creditFaces(n.introduces,true)+'</div>'):''
 pop(n.title,summary+'<div class="detailBody">'+placement+castPanel+epPanel+debuts+'</div>',true)
 if(episodeId){
   const selected=content.querySelector('[data-episode="'+CSS.escape(episodeId)+'"]')
   selected?.classList.add('targetEpisode')
   selected?.setAttribute('aria-current','true')
   selected?.scrollIntoView({block:'center',behavior:'instant'})
 }
}
function choose(p,saved){
 franchise=p
 franchiseHeading($('#pick'),p)
 const brand=$('#loadBrand')
 brand.hidden=false
 franchiseHeading(brand,p)
 navigation.restore(saved?.focusMode)
 markComplete(p,complete(p))
 $('#timeRows').replaceChildren()
 $('#timelineGraph').replaceChildren()
 $('#savePack').innerHTML=visibilityButton(p)+star(p)
 $('#overview').replaceChildren()
 if(isTimeline)franchiseHeading($('#timeline h1'),p)
 $('#eraGuide').textContent=''
 $('#returnOrder').href=watchURL(p)
 $('#timelineLink').href=timelineURL(p)
 $('#branchMap').replaceChildren()
 zoom=saved?.zoom??100
 applyTheme()
 route=selectedRoute(franchise)
 filter=saved?.filter??'All titles'
 ready=false
 progress=null
 $('#chapters').replaceChildren()
 $('#top').classList.remove('arrive')
 $('#top').classList.add('loading')
 $('#search').disabled=true
 loading.setAttribute('aria-label','Loading '+p.name)
 loading.hidden=false
 sync()
}
function display(r){
 const before=progress
 progress=r
 saveSummary(franchise,r)
 if(ready&&['sources','links','watched','counts','episodeList','failed','states'].every(k=>JSON.stringify(before[k])===JSON.stringify(r[k])))return
 ready=true
 loading.hidden=true
 $('#top').classList.remove('loading')
 $('#top').classList.add('arrive')
 $('#search').disabled=false
 render()
 positions.restore()
}
function updateSettings(){
 $('#hideDone').checked=session.hideDone
 for(const b of $$('[data-order]'))b.setAttribute('aria-pressed',String(session.order===b.dataset.order))
 $('#hiddenList').innerHTML=sorted.filter(hidden).map(p=>'<div>'+escape(p.name)+'<button data-visibility="'+p.id+'">Restore</button></div>').join('')
 for(const b of $$('#settings [data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===mode))
 for(const b of $$('#serviceChoice button'))b.setAttribute('aria-pressed',String(b.dataset.service===preferred))
}
async function saveChoice(field,value){
 const isView=field==='view'
 if(saving||(isView?mode:session.service)===value)return
 saving=true
 const previous=isView?mode:preferred
 const status=$('#settings .saved')
 const apply=choice=>{
   if(isView)mode=choice
   else preferred=choice
   updateSettings()
   if(ready&&screenName==='watch')render()
 }
 const controls=$$('#settings .choices button,#road,#shelf')
 controls.forEach(b=>b.disabled=true)
 status.textContent='Saving…'
 apply(value)
 try{
   await api(field+'/'+(isView?(value==='road'?'map':'grid'):value))
   if(!isView)session.service=value
   notice(isView?(value==='road'?'Map':'Grid')+' view saved.':value+' is your preferred service.')
   status.textContent='Saved for this viewer.'
 }catch{
   apply(previous)
   status.textContent='Could not save your preference. Please try again.'
   if($('#settings').hidden)notice(status.textContent,true)
 }finally{
   saving=false
   controls.forEach(b=>b.disabled=false)
 }
}
function setupSettings(){
 for(const name of session.providers){
   const b=document.createElement('button')
   b.dataset.service=name
   b.append(providerLogo(name),name)
   if(!services.includes(name)){
     b.classList.add('disconnected')
     b.append(' (not connected)')
   }
   b.onclick=()=>saveChoice('service',name)
   $('#serviceChoice').append(b)
 }
 for(const b of $$('#settings [data-view]'))b.onclick=()=>saveChoice('view',b.dataset.view)
 $('#manage').onclick=()=>$('#viewer').click()
 $('#linked').textContent='Watchpath has read-only access to your libraries and watch history.'
 updateSettings()

}
// Apply clicks immediately. Serialize writes so fast toggles arrive in order.
// Rendering and temporary reveals (e.g. Jump to next) never save a preference.
function saveSections(keys,closed){
 if(!keys.length)return
 for(const key of keys)session.collapsed[key]=closed
 const path=(closed?'collapse/':'expand/')+keys.join(',')
 sectionWrites=sectionWrites.then(()=>api(path,{},true)).catch(()=>{
   notice('Could not save your section choices. Please try again.',true)
 })
}
const foldKey=button=>franchise.id+'/'+button.dataset.fold
function fold(button,closed=session.collapsed[foldKey(button)]??false){
 const part=document.getElementById(button.getAttribute('aria-controls'))
 part.hidden=closed
 button.setAttribute('aria-expanded',String(!closed))
 const phase=button.closest('.phase')
 if(phase)phase.classList.toggle('folded',closed)
 if(button.id==='queueHeading')queueNav()
 if(button.dataset.fold==='branches'){
   const diagram=button.closest('.diagram')
   const rail=diagram.querySelector('.railWindow')
   diagram.querySelector('.pan').hidden=closed||rail.scrollWidth<=rail.clientWidth
   diagram.classList.toggle('folded',closed)
 }
}
function chapterControls(){
 const anyOpen=$('#chapters [data-fold][aria-expanded=true]')
 const toggle=$('#foldChapters')
 toggle.textContent=anyOpen?'Collapse all':'Expand all'
 toggle.setAttribute('aria-label',toggle.textContent+' chapters')
 toggle.insertAdjacentHTML('afterbegin',svg('down',16))
 toggle.classList.toggle('isClosed',!anyOpen)
}
$('#foldChapters').onclick=()=>{
 const close=!!$('#chapters [data-fold][aria-expanded=true]')
 const buttons=$$('#chapters [data-fold]')
 for(const b of buttons)fold(b,close)
 saveSections(buttons.map(foldKey),close)
 chapterControls()
 if(mode==='road')roads()
 $('#mapStage').scrollIntoView({block:'start',behavior:'instant'})
}
function toggleSection(button){
 const chapter=button.closest('.phase')
 const sticky=chapter&&chapter.getBoundingClientRect().top<$('.bar').getBoundingClientRect().bottom
 const closed=button.getAttribute('aria-expanded')==='true'
 fold(button,closed)
 saveSections([foldKey(button)],closed)
 if(chapter){
   chapterControls()
   if(mode==='road')roads()
   if(sticky)chapter.scrollIntoView({block:'start',behavior:'instant'})
 }else if(button.dataset.fold==='branches'&&button.getAttribute('aria-expanded')==='true'){
   const event=$('#branchMap .milestones [aria-pressed=true]')
   if(event)focusEvent(event)
 }
}
function queueNav(){
 const row=$('#upcoming'),arrows=$('#queueArrows')
 const end=row.scrollWidth-row.clientWidth
 arrows.hidden=row.hidden||end<2||row.childElementCount<2
 arrows.firstElementChild.disabled=row.scrollLeft<2
 arrows.lastElementChild.disabled=row.scrollLeft>=end-2
}
$('#upcoming').onscroll=queueNav
$('#queueArrows').onclick=e=>{
 const b=e.target.closest('button')
 if(!b)return
 const row=$('#upcoming')
 const dist=row.children[1].offsetLeft-row.children[0].offsetLeft
 row.scrollBy({left:Number(b.dataset.scroll)*dist})
}
function renderQueue(){
 const list=upcoming(rows)
 $('#queue').hidden=!list.length
 const rail=$('#upcoming')
 $('#queueHeading').innerHTML=(list.length===1?'Next title':'Next '+list.length)+svg('down',17)
 const current=next?.episodes.find(ep=>!ep.sources.length)
 $('.queueHead>span').textContent=list.length?'After '+(current?episodeCode(current):next.title):''
 rail.innerHTML=list.map(({n,ep},index)=>{
   const play=ep||n.state
   const label=ep?episodeLabel(ep):[n.year,tv(n)].join(' · ')
   const title=ep?seriesName(n):n.title
   const img=artTag([ep?.still,ep?.fallback,...backdrop(n,n.state,ep),n.state.cover,media(n,'poster')])
   const links=ep?ep.links:n.links
   const actions=serviceButtons(title+' · '+label,links,[],false,progress.failed,play)
   const runtime=play.duration?(play.estimated?'≈ ':'')+clock(play.left||play.duration)+(play.elapsed?' left':''):''
   return '<div class="queued"><button class="queueCard" data-queue="'+index+'" data-tip="'+escape(title+' · '+label)+'">'+
     '<span class="still">'+img+'<b>'+num(index+1)+'</b>'+(runtime?'<small>'+escape(runtime)+'</small>':'')+resumeInfo(play,true)+'</span>'+
     '<strong>'+escape(title)+'</strong><span>'+escape(label)+'</span></button><div class="providers">'+actions+'</div></div>'
 }).join('')
 rail.scrollLeft=0
 fold($('#queueHeading'))
}
$('#upcoming').onclick=e=>{
 const button=e.target.closest('[data-queue]')
 if(!button)return
 const {n,ep}=upcoming(rows)[button.dataset.queue]
 details(n,ep?.id)
}
function renderRatings(node,ep,play){
 if(!node||(!ep&&node.type!=='movie'))return
 const local=play?.ratings||{}
 const pair=document.createElement('span')
 pair.className='ratingPair'
 pair.setAttribute('role','group')
 pair.setAttribute('aria-label',(ep?episodeCode(ep):'Movie')+' ratings')
 $('#meta').append(pair)
 function paint(scores){
   pair.innerHTML=['tmdb','imdb'].map(key=>{
     const rating=scores[key]
     if(!Number.isFinite(rating)||rating<=0||rating>10)return ''
     const label=key==='tmdb'?'TMDB':'IMDb'
     return '<span class="ratingMark '+key+'"><img src="/'+key+'.svg" alt="'+label+'">'+
       '<span>'+rating.toFixed(1)+'<small>/10</small></span></span>'
   }).join('')
   pair.hidden=!pair.childElementCount
 }
 paint(local)
 if(!session.ratingSources.some(key=>!local[key]))return
 const path='ratings/'+franchise.id+'/'+(node.base||node.key)+(ep?'/'+ep.id:'')
 // Render local ratings immediately. A newer banner replaces this element,
 // so late responses from another episode can never overwrite its scores.
 api(path).then(scores=>{
   if(pair.isConnected)paint({...scores,...local})
 }).catch(()=>{}) // A metadata outage must never interrupt playback or sync.
}
function renderUpNext(){
 const ep=next?.episodes.find(e=>e.sources.length===0)
 const target=ep||next
 const play=ep||next?.state
 $('#resume').innerHTML=resumeInfo(play)
 const title=ep?seriesName(next)+' '+episodeLabel(ep):next?.title
 const d=story[franchise.id]
 $('#storyMeta').innerHTML=next?'Story · '+escape(period(d,next,ep?.id))+' '+credit(d,next,ep?.id):''
 const episode=$('#episode')
 episode.hidden=!ep
 episode.innerHTML=ep?episodeHeading(ep):''
 $('#meta').innerHTML=next?'<span class="basicInfo">'+[next.year,tv(next),next.group].filter(Boolean).map(value=>'<span>'+escape(value)+'</span>').join('')+'</span>':''
 renderRatings(next,ep,play)
 const actions=$('#open-title')
 actions.innerHTML=target?serviceButtons(title,target.links,target.sources||target.services,true,progress.failed,play):''
 if(next?.episodes.length)actions.insertAdjacentHTML('beforeend',episodesButton(next))
 const fallback=$('#fallback')
 const primary=target&&serviceOrder(target.links).find(name=>target.links[name])
 let hint=''
 if(primary&&preferred!==primary){
   hint=preferred+' is unavailable for this '+(ep?'episode':'title')+'. Showing '+primary+' instead.'
 }else if(ep&&!primary){
   hint='No direct link for this episode yet. Check again after the library refreshes.'
 }
 fallback.hidden=!hint
 fallback.textContent=hint
}
function render(){
 const order=storyOrder(franchise,route)
 chronology=timelineRows(franchise,progress,order)
 $(isTimeline?'#timelineGuide':'#watchGuide').innerHTML=guide.bar(franchise,order)
 if(isTimeline){next=chronology.find(n=>!n.seen);renderStory();return}
 rows=steps(route).map((k,i)=>({...entry(franchise,k),pos:i+1}))
 for(const n of rows){
   n.group ||= franchise.name
   n.state=progress.states[n.key]
   n.seen=n.state.done
   n.services=progress.sources[n.key]||[]
   n.links=progress.links[n.key]||{}
   n.counts=progress.counts[n.key]
   n.episodes=progress.episodeList[n.key]||[]
 }
 next=rows.find(n=>!n.seen)
 const focus=next||rows.at(-1),count=rows.filter(n=>n.seen).length
 const bg=$('.backdrop')
 setArtwork(bg,backdrop(focus,focus.state,focus.episodes.find(ep=>!ep.done)))
 $('#timeLeft').textContent=timeLabel(route.keys,progress.states)
 heroTitle(next)
 renderUpNext()
 renderQueue()
 $('.eyebrow').hidden=!next;$('#open-title').hidden=!next;$('#jump').hidden=!next
 $('#number').innerHTML=num(focus.pos)+' <b>/</b> '+num(rows.length)
 $('.percent').innerHTML=`${Math.round(count/rows.length*100)}<span>%</span>`
 $('.watched').innerHTML=`<b>${count}</b> of ${rows.length} watched`
 $('.segments').innerHTML=rows.map(n=>`<button data-jump="${n.pos}" aria-label="${escape(n.title)}" data-tip="${num(n.pos)} · ${escape(n.title)}" class="${n.seen?'seen':n===next?'next':''}"></button>`).join('')
 $('#routes').innerHTML=Object.entries(franchise.routes).map(([k,r])=>`<button data-route="${k}" aria-pressed="${r===route}" class="${r===route?'active':''}">${escape(r.name)}<small>${steps(r).length}</small></button>`).join('')
 draw()
 revealOrder()
}
// Keep a saved tab in view without scrolling the page or the sticky toolbar.
function revealOrder(){
 const tabs=$('#routes'),active=tabs.querySelector('.active')
 if(!active||tabs.scrollWidth<=tabs.clientWidth)return
 const box=tabs.getBoundingClientRect(),tab=active.getBoundingClientRect()
 tabs.scrollLeft+=Math.min(0,tab.left-box.left)||Math.max(0,tab.right-box.right)
}
function episodesButton(n){
 return `<button class="episodeButton" data-details="${n.pos}" aria-label="Episodes for ${escape(n.title)}">${n.counts.join('/')} ${n.counts[1]===1?'episode':'episodes'} ${svg('down',14)}</button>`
}
function node(n){
 const isNext=n===next
 const status=watchStatus(n)
 const badge=n.seen?'check':isNext?'play':status==='In progress'?'pause':''
 return `<article data-pos="${n.pos}" id="n${n.pos}" class="node ${n.seen?"done":""} ${n.seen?'seen':isNext?'next':''}">
 <button class="cover" data-details="${n.pos}" aria-label="Details for ${escape(n.title)} · ${status}">
 ${artTag([n.state.cover,n.state.poster,n.state.fallback,media(n,'poster')],n.pos>=7)}
 ${n.state.season?'<span class="seasonTag">S'+num(n.state.season)+'</span>':''}
 ${resumeInfo(n.state.partial||n.state,true)}
 <span class="index">${num(n.pos)}</span>${badge?`<i class="tick ${badge}" data-tip="${status}">${svg(badge,16)}</i>`:''}</button>
 <div class="nodeText"><div class="nodeLabel"><b>${num(n.pos)}</b> / <span class="${isNext?'on':''}">${status}</span></div>
 <button class="nodeTitle" data-details="${n.pos}" data-tip="${escape(n.title)}"><span>${escape(n.title)}</span></button>
 <div class="credits">${n.year}<span class="sep"></span>${n.episodes.length?episodesButton(n):tv(n)}</div>
 ${credit(story[franchise.id],n)}
 <div class="providers sources">${serviceButtons(n.title,n.links,n.services,false,progress.failed,n.state)}</div></div></article>`
}
function chapter(block,index,order){
 const ns=block.nodes,visible=ns.filter(n=>filter==='All titles'||n.seen===(filter==='Watched'))
 if(!visible.length)return ''
 const seen=ns.filter(n=>n.seen).length
 const done=seen===ns.length
 // A title split into several story steps still contributes its debut photos once.
 const debuts=ns.filter((n,i)=>!n.base||ns.findIndex(first=>first.base===n.base)===i)
 const cast=debuts.flatMap(n=>(n.introduces||[]).map(c=>({...c,film:n.title,seen:n.seen})))
 const start=Math.min(...ns.map(n=>n.year)),end=Math.max(...ns.map(n=>n.year))
 const faces=cast.slice(0,5)
 const badge=cast.length>5?`<button data-cast="${index}"><span class="portrait">+${cast.length-5}</span><span>More</span></button>`:''
 const castMarkup=faces.map(c=>`<button data-cast="${index}" data-tip="${escape(c.actor)}" class="${c.seen?'seen':''}">${portrait(c)}<span>${escape(c.name)}</span></button>`).join('')
 // Use a still from the opening episode of this chapter before series-wide art.
 const lead=ns[0],opening=lead.episodes[0]
 const still=opening?.fallback||lead.state.fallback
 const images=[opening?.still,still?.replace('/medium_landscape/','/original_untouched/'),...backdrop(lead,lead.state,opening)]
 people[index]=cast
 return `<div class="phase${done?' complete':''}" data-chapter="${index}"><div class="wrap"><div class="phaseHead">
 <div class="chapterBg" aria-hidden="true">${artTag(images)}</div>
 <div class="chapterNo">Chapter ${num(index+1)}</div><h3 class="phaseName">${done?'<i class="finishedMark" data-tip="Chapter complete">'+svg('check',16)+'</i>':''}<button data-fold="${escape(order+'/'+block.key)}" aria-controls="trail-${index}"><span>${escape(block.name)}</span>${svg('down',18)}</button></h3>
 <div class="phaseMeta"><span>${start}${end!==start?'–'+end:''}</span> <span>${ns.length} ${ns.length===1?'title':'titles'}</span> <span>${seen} watched</span></div>
 <progress class="chapterProgress" value="${seen}" max="${ns.length}" aria-label="${escape(block.name)} · ${seen} of ${ns.length} watched"></progress>
 ${cast.length&&mode==='road'?`<div class="miniLabel">Character debuts</div><div class="cast">${castMarkup}${badge}</div>`:''}
 </div><div class="trail" id="trail-${index}">${visible.map(node).join('')}</div></div></div>`
}
$('#chaptersNav').onclick=()=>{
 const items=$$('#chapters .phase').map(phase=>{
   const bar=phase.querySelector('.chapterProgress')
   return '<button data-go="'+phase.dataset.chapter+'"><b>'+num(+phase.dataset.chapter+1)+'</b><span>'+
     escape(phase.querySelector('.phaseName').textContent)+'</span><small>'+bar.value+' / '+bar.max+'</small>'+
     (bar.value===bar.max?svg('check'):svg('next'))+'</button>'
 })
 pop('Jump to chapter','<div id="chapterList">'+items.join('')+'</div>')
}
function goToChapter(index){
 const phase=$('#chapters [data-chapter="'+index+'"]')
 if(!phase)return
 dialog.close()
 if(!zoom){zoom=100;mapSize()}
 const heading=phase.querySelector('[data-fold]')
 fold(heading,false)
 chapterControls()
 if(mode==='road')roads()
 heading.focus({preventScroll:true})
 phase.scrollIntoView({block:'start',behavior:'instant'})
}
function draw(){
 if(mode==='road')showDiagram('#branchMap',false)
 else $('#branchMap').replaceChildren()
 if(screenName==='watch'&&!isTimeline)document.body.className=mode
 for(const m of ['road','shelf']){$('#'+m).classList.toggle('selected',m===mode);$('#'+m).setAttribute('aria-pressed',String(m===mode))}
 $('#filter span').textContent=filter
 const order=Object.keys(franchise.routes).find(k=>franchise.routes[k]===route)
 const blocks=chapters(rows,franchise.name)
 people=[]
 $('#chapters').innerHTML=blocks.map((block,i)=>chapter(block,i,order)).join('')||'<p class="wrap empty">No titles match this filter.</p>'
 for(const button of $$('#chapters [data-fold]'))fold(button)
 $('#chaptersNav').disabled=!$('#chapters .phase')
 chapterControls()
 mapSize()
 if(mode==='road'&&!isTimeline&&!$('#top').hidden)roads()
}
let zoom=100
function mapNode(){
 const list=$$('#chapters .trail:not([hidden]) .node')
 const mid=innerHeight/2
 return list.find(el=>el.getBoundingClientRect().bottom>=mid)||list.at(-1)
}
function mapSize(){
 const fit=mode==='road'&&zoom===0
 $('#mapSummary').hidden=!fit
 $('#mapTools').hidden=mode!=='road'
 $('#foldChapters').hidden=fit
 $('#mapDock').hidden=!$('#chapters .node')
 $('#chapters').hidden=fit&&!$('#mapDock').hidden
 $('#overview').hidden=!$('#chapters').hidden
 $('[data-zoom=reset]').textContent=fit?'Fit':zoom+'%'
 $('[data-zoom=fit]').setAttribute('aria-pressed',String(fit))
 $('[data-zoom=out]').disabled=fit
 $('[data-zoom=in]').disabled=zoom>=140
 $('#chapters').style.setProperty('--map-scale',zoom/100||1)
 navigation.render()
}
$('#mapTools').onclick=e=>{
 const b=e.target.closest('button')
 if(!b)return
 const action=b.dataset.zoom
 const anchor=zoom?mapNode():null
 const top=anchor?.getBoundingClientRect().top
 if(action==='fit')zoom=zoom?0:100
 if(action==='reset')zoom=100
 if(action==='in')zoom=zoom?Math.min(140,zoom+20):60
 if(action==='out')zoom=zoom<=60?0:zoom-20
 mapSize()
 roads()
 if(zoom&&anchor){
   const delta=anchor.getBoundingClientRect().top-top
   scrollBy({top:delta,behavior:'instant'})
 }else $('#mapStage').scrollIntoView({block:'start',behavior:'instant'})
}
function overview(){
 const box=$('#overview')
 const list=$$('#chapters .node').map(el=>rows[el.dataset.pos-1])
 if(!list.length||box.hidden||!box.clientWidth)return
 // Serpentine rows keep the exit of each row next to the following entry.
 $('#mapSummary').textContent=route.name+' · '+list.length+(list.length===1?' title':' titles')
 const availableHeight=Math.max(320,innerHeight-270)
 const needed=Math.ceil(Math.sqrt(list.length*1.14*box.clientWidth/availableHeight))
 const target=Math.max(Math.floor(box.clientWidth/86),needed)
 // Balance the last row without making posters too small to tap.
 const rowCount=Math.max(1,Math.floor(list.length/target))
 const cols=Math.min(list.length,Math.max(3,Math.min(Math.floor(box.clientWidth/41),Math.ceil(list.length/rowCount))))
 const gap=Math.min(108,box.clientWidth/cols)
 const height=Math.max(43,Math.round(gap*1.14))
 const width=cols*gap
 const center=i=>[(Math.floor(i/cols)%2?cols-i%cols-.5:i%cols+.5)*gap,(Math.floor(i/cols)+.5)*height]
 const extent=Math.ceil(list.length/cols)*height
 let lines='',cards=''
 for(const [i,n] of list.entries()){
   const [x,y]=center(i)
   const label=num(n.pos)+' · '+n.title
   if(i){
     const [a,b]=center(i-1)
     lines+='<path class="connection" data-from="'+list[i-1].pos+'" data-to="'+n.pos+'" d="M'+a+' '+b+'L'+x+' '+y+'" stroke="'+(list[i-1].seen?'var(--accent)':'#ffffff40')+'"/>'
   }
   cards+='<button data-jump="'+n.pos+'" data-tip="'+escape(label)+'" aria-label="'+escape(label+(n.seen?' · Watched':n===next?' · Up next':''))+'" class="'+(n.seen?'seen':n===next?'next':'')+'">'+
     artTag([n.state.cover,n.state.poster,media(n,'poster')])+'<span>'+(n.seen?'✓ ':'')+num(n.pos)+'</span></button>'
 }
 box.innerHTML='<div class="overviewLabel" aria-live="polite"></div><div class="miniMap"><svg aria-hidden="true" viewBox="0 0 '+width+' '+extent+'">'+lines+'</svg>'+cards+'</div>'
 const board=box.querySelector('.miniMap')
 board.style.width=width+'px'
 board.style.height=extent+'px'
 board.querySelectorAll('button').forEach((b,i)=>{
   const [x,y]=center(i)
   b.style.left=x+'px'
   b.style.top=y+'px'
   b.style.width=Math.max(27,gap*.64)+'px'
 })
 navigation.highlight()
 const preview=b=>box.firstChild.textContent=b?.dataset.tip||'Select a poster to jump to it'
 board.onpointerover=board.onfocusin=e=>preview(e.target.closest('button'))
 board.onpointerleave=()=>preview()
 preview(board.querySelector('.next'))
}
// Both the chapter trail and Fit view use watch-order positions, including after filtering.
function lightConnections(e){
 if(mode!=='road'||e.pointerType==='touch')return
 const item=e.target.closest('.trail .node,.miniMap button')
 if(!item||item.contains(e.relatedTarget))return
 const board=item.closest('.trail,.miniMap')
 const pos=item.dataset.pos||item.dataset.jump
 const on=e.type==='pointerover'||e.type==='focusin'
 for(const path of board.querySelectorAll('.connection[data-from="'+pos+'"],.connection[data-to="'+pos+'"]')){
   path.classList.toggle('highlight',on)
 }
}
for(const type of ['pointerover','pointerout','focusin','focusout'])$('#mapStage').addEventListener(type,lightConnections)
function roads(){
 if(!zoom)return overview()
 for(const el of $$('.trail:not([hidden])')){
  el.querySelector('svg.track')?.remove()
  const list=[...el.querySelectorAll('article')]
  // A chapter needs two visible titles to draw a connection, even after filtering.
  if(list.length<2)continue
  // Long titles can add lines at any zoom. Connect the actual poster centres.
  const {width:W,height:H,top}=el.getBoundingClientRect()
  const centres=list.map(item=>{
   const box=item.getBoundingClientRect()
   return box.top-top+box.height/2
  })
  const x=i=>W*(i%2?.73:.27),y=i=>centres[i]
  const parts=list.map((n,i)=>{
   const a=x(i),t=y(i)
   if(i===list.length-1)return `M${a} ${t} Q${a} ${H-24} ${W/2} ${H-24}`
   const b=x(i+1),end=y(i+1),bend=(end-t)*.64
   return `M${a} ${t} C${a} ${t+bend},${b} ${end-bend},${b} ${end}`
  })
  const head=`M${W/2} 24 Q${x(0)} 24 ${x(0)} ${y(0)}`
  const route=head+parts.join(' ')
  const edges=[head,...parts].map((d,i)=>`<path class="connection" data-from="${list[i-1]?.dataset.pos||''}" data-to="${list[i]?.dataset.pos||''}" d="${d}"/>`).join('')
  const fill=(list[0].classList.contains('seen')?head:'')+parts.filter((_,i)=>list[i].classList.contains('seen')).join(' ')
  const width=W<460?8:11
  const ends=list.at(-1).classList.contains('seen')
  el.insertAdjacentHTML('beforeend',`<svg class="track" viewBox="0 0 ${W} ${H}" aria-hidden="true" fill="none" stroke-linecap="round">
    <path d="${route}" stroke="#080a10" stroke-opacity=".66" stroke-width="${width+4}"/>
    <path d="${route}" stroke="#9299b4" stroke-opacity=".16" stroke-width="${width}"/>
    <path d="${route}" stroke="#b6bfce" stroke-opacity=".6" stroke-width="2" stroke-dasharray="3 9"/>
    <path d="${fill}" stroke="var(--accent)" stroke-opacity=".21" stroke-width="${width}"/>
    <path class="lit" pathLength="1" d="${fill}" stroke="var(--accent)" stroke-width="3"/>
    ${edges}
    <circle cx="${W/2}" cy="24" r="6" fill="var(--base)" stroke="var(--accent)" stroke-width="3"/>
    <circle cx="${W/2}" cy="${H-24}" r="6" fill="var(--base)" stroke="${ends?'var(--accent)':'#858791'}" stroke-width="3"/>
  </svg>`)
 }
}
let timer
document.fonts.addEventListener('loadingdone',refreshLayout)
window.addEventListener('resize',refreshLayout)
function refreshLayout(){
 clearTimeout(timer)
 timer=setTimeout(()=>{
   if(screenName!=='watch'||!ready)return
   if(!isTimeline){queueNav();revealOrder()}
   if(mode==='road'&&!isTimeline)roads()
   const diagram=$(isTimeline?'#timelineGraph .diagram':'#branchMap .diagram')
   if(diagram){
     const rail=diagram.querySelector('.railWindow')
     diagram.querySelector('.pan').hidden=diagram.classList.contains('folded')||rail.scrollWidth<=rail.clientWidth
     const event=diagram.querySelector('.milestones [aria-pressed=true]')
     if(event)focusEvent(event)
   }
 },60)
}
function jump(i){
 const fromOverview=mode==='road'&&!zoom
 if(fromOverview){zoom=100;mapSize();roads()}
 if(!$('#n'+i)){filter='All titles';draw()}
 const el=$('#n'+i)
 const closed=el?.closest('.folded')
 if(closed){
   fold(closed.querySelector('[data-fold]'),false)
   chapterControls()
   if(mode==='road')roads()
 }
 if(fromOverview)el?.querySelector('.cover')?.focus({preventScroll:true})
 el?.scrollIntoView({block:'center',behavior:fromOverview?'instant':'auto'})
 el?.classList.add('jumpFocus')
 setTimeout(()=>el?.classList.remove('jumpFocus'),1800)
}
$('#jump').onclick=()=>jump(next.pos)
$('#filter').onclick=()=>pop('Show titles',['All titles','Unwatched','Watched'].map(f=>`<button class="${filter===f?'active':''}" data-filter="${f}">${f}</button>`).join(''))
$('#search').onclick=()=>{
 if(screenName==='home')return searchHome()
 pop('Search this order','<input type="search" placeholder="Search titles…" aria-label="Title"><div id="results"></div>')
 const input=$('.content input')
 input.oninput=()=>$('#results').innerHTML=rows.filter(n=>n.title.toLowerCase().includes(input.value.toLowerCase())).map(n=>`<button data-jump="${n.pos}">${num(n.pos)} · ${escape(n.title)}</button>`).join('')||'<p>No matching titles.</p>'
 input.focus();input.oninput()
}
$('#compare').onclick=()=>{
 const {routes}=franchise
 const ids=['release','chronological',...Object.keys(routes).filter(k=>routes[k].research)]
 const name=k=>k==='release'?'Release':routes[k].name
 const column=k=>k==='release'?'Release':k==='chronological'?'Story':ids.length===3?'Alt.':'Alt. '+(ids.indexOf(k)-1)
 const tabs=ids.map(k=>'<button data-sort="'+escape(k)+'">'+escape(name(k))+'</button>').join('')
 const choose=ids.length>2?'<label class="compareAgainst">Compare with <select id="against"></select></label>':''
 pop('Compare orders','<section id="comparison"><p aria-live="polite"></p>'+
   '<div class="compareControls"><div class="switch" role="group" aria-label="Sort titles by watch order">'+tabs+'</div>'+choose+
   '<label><input type="checkbox"> Moved only</label></div>'+
   '<div class="compareHeader"><span>Title</span><span></span><span></span><span>Shift</span></div>'+
   '<div id="positions"></div><div class="compareFoot"><small></small><button id="applyOrder"></button></div></section>')
 const list=$('#positions'),apply=$('#applyOrder'),only=$('#comparison input'),picker=$('#against')
 let order=ids.find(k=>routes[k]===route)||'release'
 let against=order==='release'?'chronological':'release'
 // All full-length orders share a release index. Retain the same title buttons
 // across comparisons so an expanded row and its artwork follow the title.
 const stories=new Map(ids.slice(1).map(k=>[k,compareOrders(franchise,routes[k])]))
 const rank=(k,i)=>k==='release'?i+1:stories.get(k)[i].chronological
 const rows=stories.get('chronological').map(({node:n,release,parts})=>{
   const el=document.createElement('div')
   el.className='orderItem'
   el.innerHTML='<button data-rank="'+release+'" aria-expanded="false"><span>'+artTag([n.posters?poster(n,n.seasons?.[0]??1):null,media(n,'poster')])+
     '<strong>'+escape(n.title)+(parts.length>1?' <small> · '+parts.length+' parts</small>':'')+'</strong></span>'+
     '<b></b><b></b><span></span></button><div hidden></div>'
   return {el,i:release-1,info:'Released '+n.year+' · Story setting · '+escape(period(story[franchise.id],n))}
 })
 function compare(){
   // Keep Release on the left whenever present. Otherwise, show the default
   // chronology first, so the shift always reads from left to right.
   const [left,right]=ids.filter(k=>k===order||k===against)
   if(picker){
     picker.replaceChildren(...ids.filter(k=>k!==order).map(k=>new Option(name(k),k)))
     picker.value=against
   }
   const headings=$$('.compareHeader span')
   for(const [index,k] of [left,right].entries()){
     const heading=headings[index+1]
     heading.textContent=column(k)
     heading.dataset.tip=name(k)
     heading.setAttribute('aria-label',name(k)+' position')
   }
   const split=rows.some(({i})=>[left,right].some(k=>stories.get(k)?.[i].parts.length>1))
   let moved=0
   for(const row of rows){
     const {el,i,info}=row
     const [a,b]=[rank(left,i),rank(right,i)]
     const delta=a-b
     row.moved=delta!==0
     if(row.moved)moved++
     const [,start,end,shift]=el.firstChild.children
     start.textContent=num(a)
     end.textContent=num(b)
     shift.classList.toggle('moved',row.moved)
     shift.textContent=delta?(delta>0?'↑ ':'↓ ')+Math.abs(delta):'–'
     shift.setAttribute('aria-label',delta?Math.abs(delta)+(delta>0?' earlier':' later'):'Unchanged')
     let detail=info
     if(split)for(const k of [left,right]){
       const ranges=stories.get(k)?.[i].parts
       if(!ranges||ranges.length<2)continue
       if(left!=='release')detail+='<strong>'+escape(name(k))+'</strong>'
       detail+=ranges.map(({pos,item})=>'<span>Step '+num(pos)+' · '+escape(item.title.split(' · ').at(-1))+'</span>').join('')
     }
     el.lastChild.innerHTML=detail
   }
   $('#comparison p').textContent=franchise.name+' · '+(moved?moved+' of '+rows.length+' titles change position.':'Both orders have the same title sequence.')
   $('.compareFoot small').textContent=split?'Seasons rank by first appearance. Select one to see its steps.':'Select a title to see its dates and follow its position.'
   if(!moved)only.checked=false
   only.closest('label').hidden=!moved
   list.dataset.column=order===left?'left':'right'
 }
 const show=(animate=false)=>{
   const boxes=new Map([...list.children].map(el=>[el,el.getBoundingClientRect().top]))
   const selected=list.querySelector('[aria-expanded=true]')?.parentElement
   const ordered=rows.filter(row=>!only.checked||row.moved).sort((a,b)=>rank(order,a.i)-rank(order,b.i))
   list.replaceChildren(...ordered.map(row=>row.el))
   for(const b of $$('#comparison [data-sort]')){
     b.classList.toggle('selected',b.dataset.sort===order)
     b.setAttribute('aria-pressed',String(b.dataset.sort===order))
   }
   apply.disabled=route===routes[order]
   apply.textContent=apply.disabled?'Current order':order==='release'?'Use release order':order==='chronological'?'Use chronological order':'Use '+name(order)
   if(selected?.isConnected)selected.scrollIntoView({block:'nearest',behavior:'instant'})
   else list.scrollTop=0
   if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
     for(const el of list.children){
       const offset=boxes.get(el)-el.getBoundingClientRect().top
       if(offset)el.animate([{transform:'translateY('+offset+'px)'},{transform:'none'}],{duration:380,easing:'ease-out'})
     }
   }
 }
 $('#comparison').onclick=e=>{
   const b=e.target.closest('button')
   if(b?.dataset.sort&&order!==b.dataset.sort){
     if(order==='release'||against===b.dataset.sort)against=order
     order=b.dataset.sort
     compare()
     show(true)
   }
   if(b?.dataset.rank){
     const open=b.getAttribute('aria-expanded')!=='true'
     for(const button of $$('#positions [aria-expanded=true]')){
       button.setAttribute('aria-expanded','false')
       button.nextElementSibling.hidden=true
     }
     b.setAttribute('aria-expanded',String(open))
     b.nextElementSibling.hidden=!open
     b.parentElement.scrollIntoView({block:'nearest'})
   }
 }
 if(picker)picker.onchange=()=>{against=picker.value;compare();show()}
 only.onchange=()=>show()
 apply.onclick=()=>{
   dialog.close()
   $('#routes [data-route="'+order+'"]').click()
 }
 compare()
 show()
}
$('#road').onclick=()=>saveChoice('view','road')
$('#shelf').onclick=()=>saveChoice('view','shelf')
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b)return
 const d=b.dataset
 if(d.guide!==undefined)pop('Story order guide',guide.guide(franchise,route))
 if(d.go!==undefined)goToChapter(d.go)
 if(d.fold)toggleSection(b)
 if(d.missing){
   const msg='No matching item was found in '+d.missing+'.'
   if(dialog.open){
     let status=content.querySelector('.missingNotice')
     if(!status){
       status=document.createElement('p')
       status.setAttribute('role','status')
       status.className='missingNotice'
     }
     b.closest('.providers').after(status)
     status.textContent=msg
     status.scrollIntoView({block:'nearest'})
   }else notice(msg,true)
 }
 if(d.pan){
   const rail=b.closest('.diagram').querySelector('.railWindow')
   rail.scrollBy({left:Number(d.pan)*(rail.clientWidth-storyInset)})
 }
 if(d.start!==undefined)focusEvent(b)
 if(d.tab){tab=d.tab;browse()}
 if(d.visibility)setVisibility(d.visibility)
 if(d.favourite)toggleFavourite(d.favourite)
 if(d.order&&session.order!==d.order)preference('order/'+d.order,()=>{session.order=d.order;session.routes={}})
 if(d.story!==undefined){
   const item=chronology[Number(d.story)]
   details(item,d.ep)
 }
 if(d.timeline!==undefined)location.hash=timelineURL(franchise)
 if(d.lane!==undefined){
   if(!isTimeline){pendingLane=d.lane;location.hash=timelineURL(franchise)}
   else{
     selected=d.lane===selected?'':d.lane
     showDiagram('#timelineGraph',true)
     showTimeline()
   }
 }
 if(d.route){
   const p=franchise
   if(dialog.open)dialog.close()
   preference('route/'+p.id+'/'+d.route,()=>{
     session.routes[p.id]=d.route
     if(p!==franchise||screenName!=='watch'||!ready)return
     route=p.routes[d.route]
     filter='All titles'
     render()
   })
 }
 if(d.filter){dialog.close();filter=d.filter;draw()}
 if(d.jump){dialog.close();jump(d.jump)}
 if(d.cast)pop('Character debuts','<div class="castGrid debutList">'+creditFaces(people[+d.cast],true)+'</div>')
 if(d.details)details(rows[d.details-1],null,b.classList.contains('episodeButton'))
})
const library=session.library
let screenName,featured,lastActions,slides=[],expanded=false
const byId=id=>catalog.find(p=>p.id===id)
const selectedRoute=p=>p.routes[session.routes[p.id]]||p.routes[session.order]||p.routes.release
const watchURL=p=>'#watch/'+p.id
setupCards({get:id=>homeEntry(byId(id),true),timeLabel,episodeLabel,seriesName,serviceButtons})
const navigation=setupNavigation({
 read:()=>({rows,next,mode,route,filter,zoom}),jump,pop,svg,escape,watchStatus
})
function saveSummary(p,data){
 const episodes={}
 for(const [key,list] of Object.entries(data.episodeList))episodes[key]=list.find(e=>!e.sources.length)
 const {watched,counts,links,failed,states}=data
 library[p.id]={watched,counts,links,episodes,failed,states}
 markComplete(p,watched.length===p.nodes.length)
}
function homeEntry(p,preview=false){
 const data=library[p.id]
 const watched=data?.watched||[]
 const complete=watched.length===p.nodes.length
 const started=watched.length>0||Object.values(data?.states||{}).some(s=>s.elapsed||s.partial)||Object.values(data?.counts||{}).some(([played])=>played>0)
 const order=selectedRoute(p)
 const keys=steps(order)
 // A preview follows Up Next in the selected order. The Home banner
 // prioritises a partially watched title, even if it is later in that order.
 const partial=preview===true?null:keys.find(k=>data?.states[k]?.elapsed||data?.states[k]?.partial)
 const key=partial||keys.find(k=>!data?.states[k]?.done)
 const node=key&&entry(p,key)
 const state=data?.states[key]
 const ep=(preview===true?null:state?.partial)||data?.episodes[key]
 const links=ep?.links||data?.links[key]||{}
 const playable=services.some(name=>links[name]&&!data?.failed.includes(name))
 return {p,data,complete,started,node,playable,state,ep,partial,count:watched.length,total:p.nodes.length}
}
function selectSlide(offset){
 const i=slides.findIndex(s=>s.p.id===featured)
 featured=slides[(i+offset+slides.length)%slides.length].p.id
 renderSlide()
}
function renderSlide(){
 const item=slides.find(s=>s.p.id===featured)||slides[0]
 if(!item)return
 const {p,data,node,started,complete,count,total,state,ep}=item
 featured=p.id
 const [accent,,imdb]=themes[p.id]
 const play=ep||state
 $('#homeResume').innerHTML=resumeInfo(play)
 const name=ep?seriesName(node):node?.title||p.name
 const hero=$('.spotlight')
 $('#home').style.setProperty('--accent',accent)
 $('#home').dataset.font=story[p.id].font
 $('.kicker').textContent=complete?'Completed':started?'Continue watching':'Discover a franchise'
 const scene=$('#scene')
 setArtwork(scene,backdrop(node||{imdb},state,ep))
 const logo=$('#featureLogo'),label=$('#featureLink span')
 $('#featureLink').href=watchURL(p)
 const wordmark=node&&media(node,'logo')
 if(!wordmark||logo.src!==wordmark){
   label.textContent=name
   label.classList.remove('sr-only')
   logo.hidden=true
   logo.onload=wordmark?()=>{label.classList.add('sr-only');logo.hidden=false}:null
   if(wordmark)logo.src=wordmark
   else logo.removeAttribute('src')
 }
 $('.episode').innerHTML=ep?episodeHeading(ep):
   node?[node.year,tv(node),node.group].filter(Boolean).map(escape).join(' · '):''
 if(node)hero.querySelector('.episode').insertAdjacentHTML('beforeend',credit(story[p.id],node,ep?.id))
 const meta=$('#featureMeta')
 meta.href=watchURL(p)
 const summary=data?count+' of '+total+' titles · '+timeLabel(p.routes.release.keys,data.states):total+' titles'
 meta.innerHTML='<span>'+escape(p.name)+'</span> <span>'+escape(summary)+svg('next',15)+'</span>'
 const links=ep?ep.links:data?.links[node?.key]
 const actions=links?serviceButtons(name+(ep?' '+episodeLabel(ep):''),links,[],true,data.failed,play):''
 const actionRow=hero.querySelector('.actions')
 const markup=actions||'<a href="'+watchURL(p)+'">View franchise '+svg('right')+'</a>'
 if(lastActions!==markup){actionRow.innerHTML=markup;lastActions=markup}
 $('.pager').hidden=slides.length<2
 const dots=$('#dots')
 if(dots.children.length!==slides.length){
   dots.replaceChildren(...slides.map((_,i)=>{
     const button=document.createElement('button')
     button.onclick=()=>{featured=slides[i].p.id;renderSlide()}
     return button
   }))
 }
 for(const [i,s] of slides.entries()){
   dots.children[i].setAttribute('aria-label',s.p.name)
   dots.children[i].setAttribute('aria-pressed',String(s.p.id===featured))
 }
 for(const tile of $$('#current .tile,#favourites .tile'))tile.classList.toggle('highlight',tile.dataset.id===featured)
}
function favourite(p){return session.favourites.includes(p.id)}
function star(p){
 const on=favourite(p)
 const label=escape((on?'Remove '+p.name+' from':'Add '+p.name+' to')+' favourites')
 return '<button class="star" data-favourite="'+p.id+'" aria-label="'+label+'" data-tip="'+label+'" aria-pressed="'+on+'">'+svg('star',18)+'</button>'
}
function visibilityButton(p){
 const restore=hidden(p)
 const label=escape((restore?'Restore ':'Hide ')+p.name)
 return '<button class="visibility" data-visibility="'+p.id+'" aria-label="'+label+'" data-tip="'+label+'">'+svg(restore?'eye':'hide',17)+'</button>'
}
function toggleFavourite(id){
 const p=byId(id),remove=favourite(p)
 preference((remove?'unfavourite/':'favourite/')+id,()=>{
   session.favourites=remove?session.favourites.filter(k=>k!==id):[...session.favourites,id]
   for(const b of $$('[data-favourite="'+id+'"]'))b.outerHTML=star(p)
   renderHome()
   browse()
   notice(p.name+(remove?' removed from favourites.':' added to favourites.'))
   const saved=$$('[data-favourite="'+id+'"]').find(el=>el.offsetWidth)
   saved?.focus({preventScroll:true})
 })
}
function paintTray(selector,entries,explore=false){
 const el=$(selector)
 const key=entries.map(e=>[e.p.id,e.count,e.ep?.id,e.data&&timeLabel(e.p.routes.release.keys,e.data.states)].join(':')).join(',')
 if(el.dataset.key===key)return
 el.dataset.key=key
 el.replaceChildren(...entries.map(({p,count,total,complete,data,ep})=>{
   const a=document.createElement('a')
   a.href=watchURL(p)
   a.dataset.id=p.id
   a.className='tile'
   if(!data)a.classList.add('pendingProgress')
   a.style.setProperty('--tone',themes[p.id][0])
   const art='<span class="sr-only">'+escape(p.name)+'</span>'+franchiseArt(p,complete)
   const time=data?timeLabel(p.routes.release.keys,data.states):''
   const percent=Math.round(count/total*100)
   a.innerHTML=art+cardStats(count,total,time)+(explore?'':'<div class="line"><div></div></div>')
   if(!explore)a.querySelector('.line div').style.width=percent+'%'
   const card=document.createElement('div')
   card.className='homeCard'
   card.append(a)
   card.insertAdjacentHTML('beforeend',peekButton(p)+star(p)+visibilityButton(p))
   return card
 }))
}
function renderHome(){
 if(screenName!=='home')return
 const entries=catalog.filter(visible).map(homeEntry)
 $('#allHidden').hidden=!!entries.length
 $('.spotlight').hidden=!entries.length
 const last=localStorage.getItem(prefix+'pack')
 const rank=e=>(e.p.id===last?2:0)+(e.playable?1:0)+(e.partial?4:0)
 const active=entries.filter(e=>e.started&&!e.complete).sort((a,b)=>rank(b)-rank(a))
 const done=entries.filter(e=>e.complete)
 const explore=entries.filter(e=>!e.started).sort((a,b)=>a.p.name.localeCompare(b.p.name,'en'))
 const continuing=active.filter(e=>e.node)
 // A shorter, completed watch order must not silently switch to another order.
 const candidates=continuing.length?continuing:entries.filter(e=>!e.started).sort((a,b)=>rank(b)-rank(a))
 slides=(candidates.length?candidates:entries).slice(0,6)
 const pinned=entries.filter(e=>favourite(e.p)).sort((a,b)=>a.p.name.localeCompare(b.p.name,'en'))
 const unpinned=e=>!favourite(e.p)
 const rest=explore.filter(unpinned)
 $('#current .headLink').hidden=!rest.length
 renderSlide()
 for(const [id,data] of [['favourites',pinned],['current',active.filter(unpinned)],['done',done.filter(unpinned)],['explore',rest]]){
   $('#'+id).hidden=!data.length

 }
 paintTray('#favourites .tray',pinned)
 paintTray('#current .tray',active.filter(unpinned))
 paintTray('#done .tray',done.filter(unpinned))
 paintTray('#library',expanded?rest:rest.slice(0,6),true)
 $('#all').hidden=rest.length<=6
 $('#all').innerHTML=(expanded?'Show fewer':'View all '+rest.length)+' '+svg('right')
 for(const tile of $$('#current .tile,#favourites .tile'))tile.classList.toggle('highlight',tile.dataset.id===featured)
}
const sorted=catalog.toSorted((a,b)=>a.name.localeCompare(b.name,'en'))
const hidden=p=>session.hidden.includes(p.id)
const complete=p=>library[p.id]?.watched.length===p.nodes.length
const visible=p=>!hidden(p)&&!(session.hideDone&&complete(p))
const timelineURL=p=>'#timeline/'+p.id
let tab='all',selected='',chronology=[]
const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'')
const matches=(p,q)=>[p.name,...p.nodes.map(n=>n.title)].some(t=>normalize(t).includes(q))
function browse(){
 if(screenName!=='browse')return
 const q=normalize($('#findPack').value)
 const list=sorted.filter(p=>{
   if(!matches(p,q))return false
   if(tab==='hidden')return hidden(p)
   if(!visible(p))return false
   if(tab==='all')return true
   if(tab==='favourites')return favourite(p)
   if(tab==='finished')return complete(p)
   if(complete(p))return false
   return homeEntry(p).started===(tab==='started')
 })
 for(const b of $$('[data-tab]')){
   b.hidden=b.dataset.tab==='finished'&&session.hideDone
   b.setAttribute('aria-pressed',String(tab===b.dataset.tab))
 }
 $('#matchCount').textContent=list.length+' franchise'+(list.length===1?'':'s')+(tab==='hidden'?' hidden':' · A–Z')
 const grid=$('#collection')
 const times=list.map(p=>library[p.id]?timeLabel(p.routes.release.keys,library[p.id].states):'')
 const key=[tab,...list.map(p=>p.id+':'+(library[p.id]?.watched.length||0))].join(',')
 if(grid.dataset.key===key){
   // During the initial scan individual runtimes arrive one by one. Keep
   // the artwork, keyboard focus and open controls in place.
   list.forEach((p,i)=>{
     const card=grid.children[i]
     if(card.dataset.time===times[i])return
     card.dataset.time=times[i]
     card.querySelector('.stats').outerHTML=cardStats(library[p.id]?.watched.length||0,p.nodes.length,times[i])
   })
   return
 }
 grid.dataset.key=key
 const focus=document.activeElement?.closest('[data-id]')?.dataset.id
 grid.replaceChildren(...list.map((p,i)=>{
   const el=document.createElement('div')
   el.className='collectionCard'+(library[p.id]?'':' pendingProgress')
   el.dataset.id=p.id
   el.dataset.time=times[i]
   el.style.setProperty('--tone',themes[p.id][0])
   const count=library[p.id]?.watched.length||0
   const title=escape(p.name)
   el.innerHTML='<a href="'+watchURL(p)+'">'+franchiseArt(p)+'<strong>'+title+(complete(p)?' ✓':'')+'</strong>'+cardStats(count,p.nodes.length,times[i])+'<progress max="'+p.nodes.length+'" value="'+count+'"></progress></a>'+peekButton(p)+star(p)+visibilityButton(p)
   return el
 }))
 if(!list.length)grid.innerHTML='<p>'+(tab==='hidden'?'No hidden franchises match.':tab==='favourites'&&!q?'Select the star on a franchise to pin it to Home.':'No matches. Try another search or check your visibility settings.')+'</p>'
 if(focus)grid.querySelector('[data-id="'+focus+'"] a')?.focus({preventScroll:true})
}
$('#findPack').oninput=browse
async function preference(path,apply){
 if(saving)return
 saving=true
 const status=$('#settings .saved')
 const controls=$$('#settings button:not(#syncNow),#hideDone,[data-visibility],[data-favourite],#routes button,#compare')
 controls.forEach(b=>b.disabled=true)
 status.textContent='Saving…'
 try{
   await api(path)
   apply()
   if(/^(order|hideDone|route)\//.test(path))notice(path.startsWith('hideDone')?'Visibility saved.':'Watch order saved.')
   status.textContent='Saved for this viewer.'
 }catch{
   status.textContent='Could not save your preference. Please try again.'
   notice(status.textContent,true)
 }finally{
   saving=false
   controls.forEach(b=>b.disabled=false)
   updateSettings()
   browse()
 }
}
$('#hideDone').onchange=()=>{
 const enabled=$('#hideDone').checked
 preference('hideDone/'+(enabled?'yes':'no'),()=>{session.hideDone=enabled;tab='all'})
}
function setVisibility(id){
 const p=byId(id),restore=hidden(p)
 preference((restore?'show/':'hide/')+id,()=>{
   session.hidden=restore?session.hidden.filter(k=>k!==id):[...session.hidden,id]
   if(franchise===p)$('#savePack').innerHTML=visibilityButton(p)+star(p)
   renderHome()
   notice(p.name+(restore?' restored.':' hidden.'),false,restore?null:id)
 })
}
function focusEvent(b){
 const box=b.closest('.diagram'),rail=box.querySelector('.railWindow')
 const first=box.querySelector('[data-story="'+b.dataset.start+'"]')
 const last=box.querySelector('[data-story="'+b.dataset.end+'"]')
 const w=rail.clientWidth
 const middle=(first.offsetLeft+last.offsetLeft)/2
 rail.scrollLeft=Math.abs(first.offsetLeft-last.offsetLeft)<=w-2*storyInset?middle-w/2:first.offsetLeft-w/2
 for(const el of box.querySelectorAll('.stop'))el.classList.toggle('eventPoint',el===first||el===last)
 for(const el of box.querySelectorAll('[data-start]'))el.setAttribute('aria-pressed',String(el===b))
}
function showDiagram(target,full){
 const box=$(target)
 const d=story[franchise.id]
 const left=box.querySelector('.railWindow')?.scrollLeft||0
 const current=box.querySelector('.milestones [aria-pressed=true]')?.dataset.start
 box.innerHTML=diagram(d,chronology,selected,full)
 for(const point of box.querySelectorAll('.stop')){
   point.style.left=point.dataset.x+'px'
   point.style.top=point.dataset.y+'px'
 }
 const rail=box.querySelector('.railWindow')
 if(!rail)return
 if(!full){
   const head=box.querySelector('.diagramHead')
   const name=head.querySelector('b')
   const contents=document.createElement('div')
   contents.id='branchContents'
   while(head.nextElementSibling)contents.append(head.nextElementSibling)
   head.after(contents)
   name.innerHTML='<button data-fold="branches" aria-controls="branchContents">Story paths'+svg('down',17)+'</button>'
   fold(name.firstChild)
   if(contents.hidden)return
 }
 box.querySelector('.pan').hidden=rail.scrollWidth<=rail.clientWidth
 const marker=box.querySelector('.milestones button')
 if(selected){
   const dot=box.querySelector('.stop:not(.dim)')
   if(dot)rail.scrollLeft=dot.offsetLeft-storyInset
 }else if(current)focusEvent(box.querySelector('[data-start="'+current+'"]'))
 else if(left)rail.scrollLeft=left
 else if(marker)focusEvent(marker)
}
function showTimeline(){
 const d=story[franchise.id]
 $('#timeRows').innerHTML=storyList(d,chronology,$('#findYear').value,selected)
}
$('#findYear').oninput=showTimeline
function renderStory(){
 const d=story[franchise.id]
 const notes={
   starwars:'BBY and ABY count years before and after the Battle of Yavin.',
   'middle-earth':'TA means Third Age. The Rings of Power takes place in the Second Age.',
   'power-universe':'Where the shows overlap without clear dates, the timeline follows crossover events.',
   'game-of-thrones':'AC counts years after Aegon’s Conquest.',
   godfather:'Part II begins earliest and also continues Michael’s story after the first film.'
 }
 $('#eraGuide').textContent=[notes[franchise.id],'Dates are approximate. Episodes without exact dates use their season or era.'].filter(Boolean).join(' ')
 showDiagram('#timelineGraph',true)
 showTimeline()
}
function searchHome(){
 pop('Search franchises','<input type="search" placeholder="Search franchises or titles" aria-label="Search franchises or titles"><div id="results"></div>')
 const input=$('.content input')
 input.oninput=()=>{
   const q=normalize(input.value)
   const results=sorted.filter(p=>visible(p)&&matches(p,q))
   $('#results').innerHTML=results.map(p=>'<a href="'+watchURL(p)+'">'+escape(p.name)+'</a>').join('')||'<p>No matching franchises.</p>'
 }
 input.oninput()
 input.focus()
}
$('#prev').onclick=()=>selectSlide(-1)
$('#next').onclick=()=>selectSlide(1)
$('#all').onclick=()=>{expanded=!expanded;renderHome()}

let isTimeline=false
const positions=scrollMemory(()=>({tab,query:$('#findPack').value,year:$('#findYear').value,selected,filter,zoom,expanded,featured,focusMode:navigation.focused()}))
function navigate(){
 // Keep old picker bookmarks useful. Per-franchise timeline links still open directly.
 if(location.hash==='#timeline')history.replaceState(history.state,'','#franchises')
 const saved=positions.enter()
 const [page,id]=location.hash.slice(1).split('/')
 const requested=['watch','timeline'].includes(page)&&byId(id)
 isTimeline=page==='timeline'&&!!requested
 const settings=page==='settings'
 const watch=Boolean(requested)
 const browsing=page==='franchises'||(page==='timeline'&&!watch)
 const home=!watch&&!settings&&!browsing
 if(dialog.open)dialog.close()
 screenName=settings?'settings':watch?'watch':browsing?'browse':'home'
 $('#settings').hidden=!settings
 $('#browse').hidden=!browsing
 $('#home').hidden=!home
 $('#homeNav').hidden=false
 $('#timeline').hidden=!isTimeline
 $('#watchlist').hidden=isTimeline
 $('footer').hidden=settings
 for(const selector of ['#top','#pick','.divider'])$(selector).hidden=!watch
 $('#search').hidden=settings||browsing||isTimeline
 $('#search').disabled=watch&&!ready
 $('#search').setAttribute('aria-label',home?'Find a franchise':'Find a title')
 const active=watch?'browse':screenName
 for(const a of $$('#homeNav a')){
   if(a.dataset.page===active)a.setAttribute('aria-current','page')
   else a.removeAttribute('aria-current')
 }
 document.title=(settings?'Settings':isTimeline?requested.name+' timeline':watch?requested.name:browsing?'Franchises':'Home')+' · Watchpath'
 if(!settings){
   $('#settingsLink').href=watch?'#settings/'+id:'#settings'
 }else{
   const from=byId(id)
   $('#back').href=from?watchURL(from):'#home'
   $('#back').lastChild.textContent=from?' Back to watchlist':' Back to home'
 }
 if(watch){
   localStorage.setItem(prefix+'pack',id)
   featured=id
   document.body.className=isTimeline?'historyView':mode
   selected=isTimeline?(saved?.selected??pendingLane):''
   pendingLane=''
   $('#findYear').value=saved?.year??''
   choose(requested,saved)
 }else{
   loading.hidden=true
   revision++
   ready=false
   document.body.className=home?'landing':browsing?'browsing':'preferences'
   for(const prop of ['--accent','--base','--scenery'])document.body.style.removeProperty(prop)
   delete document.body.dataset.font
   if(home&&saved){expanded=saved.expanded;featured=saved.featured}
   if(home)renderHome()
   if(browsing){
     tab=saved?.tab??(id==='favourites'?'favourites':'all')
     if(tab==='finished'&&session.hideDone)tab='all'
     $('#findPack').value=saved?.query??''
     browse()
   }
   if(settings){
     $('#settingsHeading').focus({preventScroll:true})
     refreshSettings(api)
   }
   refreshCompletion()
 }
 navigation.enter()
 if(!watch)positions.restore()
}
let pendingLane=''
function markComplete(p,done){
 if(screenName!=='watch'||p!==franchise)return
 const pick=$('#pick')
 pick.classList.toggle('finished',done)
 pick.setAttribute('aria-label',p.name+(done?', completed':''))
}
let checking=false,lastCheck=0,manual=false,scan=0
let unavailable=[]
const syncFormat=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
function syncTimes(times,failed=unavailable){
 if(!times)return
 session.synced=times
 unavailable=failed
 const info=services.map(name=>{
   const time=times[name]
   const label=time?syncFormat.format(time):'Awaiting first sync'
   const stale=failed.includes(name)
   const status=stale?(time?'Last success · '+label:'Unavailable'):label
   return {name,status,stale}
 })
 $('#syncTimes').innerHTML=info.map(({name,status,stale})=>
   '<div class="'+(stale?'stale':'')+'"><img alt="" src="'+icons[name]+'"><strong>'+name+'</strong><span>'+escape(status)+'</span></div>'
 ).join('')
 $('#viewer').dataset.tip='Last successful sync\n'+info.map(s=>s.name+' · '+s.status).join('\n')
 if(screenName==='settings')refreshSettings(api)
}
function staleMessage(names){
 return names.length?'Some progress may be missing or out of date. Check '+names.join(' and ')+'.':''
}
$('#syncNow').onclick=async()=>{
 if(manual)return
 manual=true
 scan++
 const button=$('#syncNow'),result=$('#syncResult')
 button.disabled=true
 button.setAttribute('aria-busy','true')
 button.querySelector('span').textContent='Syncing…'
 result.textContent='Refreshing watch history from '+services.join(' and ')+'…'
 try{
   const {library:data,failed,synced}=await api('sync')
   Object.assign(library,data)
   syncTimes(synced,failed)
   lastCheck=Date.now()
   const message=staleMessage(failed)
   $('#homeStatus').textContent=message
   result.textContent=message||'Watch progress is up to date.'
   notice(result.textContent,!!failed.length)
   renderHome()
   browse()
   if(screenName==='watch')sync()
 }catch{
   result.textContent='Could not refresh watch history. Your saved progress is still available.'
   $('#homeStatus').textContent=result.textContent
   notice(result.textContent,true)
 }finally{
   manual=false
   button.disabled=false
   button.removeAttribute('aria-busy')
   button.querySelector('span').textContent='Sync now'
 }
}
async function refreshCompletion(){
  if(checking||manual||Date.now()-lastCheck<295000)return
  const token=++scan
  checking=true
  $('#home').classList.add('syncing')
  $('#browse').classList.add('syncing')
  const status=$('#homeStatus')
  const offline=new Set()
  status.textContent=Object.keys(library).length?'Refreshing progress…':'Loading watch history…'
  try{
    for(const p of catalog){
      if(screenName==='watch'&&p===franchise)continue
      const {summary,available,failed,synced}=await api('check/'+p.id)
      if(token!==scan)return
      session.synced=synced
      for(const name of failed)offline.add(name)
      if(screenName!=='watch'||p!==franchise){
        if(available)library[p.id]=summary
        for(const card of $$('[data-id="'+p.id+'"].pendingProgress'))card.classList.remove('pendingProgress')
        markComplete(p,library[p.id]?.watched.length===p.nodes.length)
        renderHome()
        browse()
      }
      if(failed.length===session.connected.length){
        for(const entry of Object.values(library))entry.failed=failed
        renderHome()
        break
      }
    }
    lastCheck=Date.now()
    syncTimes(session.synced,[...offline])
    status.textContent=staleMessage([...offline])
    $('#syncResult').textContent=status.textContent
  }catch{
    if(token!==scan)return
    status.textContent='Could not refresh progress. Check server access or reconnect in Settings.'
  }finally{
    checking=false
    $('#home').classList.remove('syncing')
    $('#browse').classList.remove('syncing')
  }
}

let revision=0
async function sync(){
  const token=++revision
  const error=$('#error')
  if(!ready)error.textContent='Loading '+franchise.name+'…'
  try{
    if(!ready){
      const cached=await api('cached/'+franchise.id)
      if(token!==revision)return
      if(cached.available){display(cached);error.textContent=''}
    }
    const r=await api('progress/'+franchise.id)
    if(token!==revision)return
    syncTimes(r.synced,r.failed)
    if(!r.available)throw Error()
    const messages=r.stale.map(({provider,at})=>'Showing saved '+provider+' progress from '+new Date(at).toLocaleString()+'.')
    if(r.failed.length>r.stale.length)messages.push('Partial progress.')
    if(r.failed.length)messages.push('Check access or reconnect '+r.failed.join(' and ')+'.')
    error.textContent=messages.join(' ')
    display(r)
    if(!r.failed.length)refreshCompletion()
  }catch{
    if(token!==revision)return
    loading.hidden=true
    error.textContent=(ready?'Showing saved progress. ':'')+'Refresh failed. Check server access or reconnect via the account menu.'
  }
}
setupSettings()
syncTimes(session.synced)
window.addEventListener('hashchange',navigate)
navigate()
function refresh(){
 if(document.hidden)return
 if(['home','browse','settings'].includes(screenName))refreshCompletion()
 if(screenName==='watch')sync()
}
setInterval(refresh,300000)
document.addEventListener('visibilitychange',refresh)
}
