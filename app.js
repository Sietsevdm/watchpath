const $=s=>document.querySelector(s)
const dialog=$('#accounts'),notice=$('#notice'),people=$('#people')
let version,session,attempt=0
async function api(path,extra={}){
  const res=await fetch('/'+path,{method:'POST',headers:{'X-Watchpath':'1','X-Version':version||'',...extra}})
  if(res.status===401){location.reload();throw Error()}
  if(!res.ok)throw Error()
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
    button('Sign out of Watchpath',async()=>{await api('logout');changed()})
    button('Back to watchlist',()=>dialog.close())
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
    viewer.title='Manage connected accounts'
    viewer.setAttribute('aria-label','Manage accounts: '+session.connected.join(' + '))
    session.connected.forEach((name,i)=>{
      if(i)viewer.append(' + ')
      const label=document.createElement('span')
      label.textContent=name
      viewer.append(providerLogo(name),label)
    })
    $('main').hidden=false
    for(const selector of ['#pick','.divider','#search','#settingsLink','footer'])$(selector).hidden=false
    await start()
  }else $('#viewer').click()
}catch{
  notice.textContent='Unable to load Watchpath. Reload to retry.'
  dialog.showModal()
}
async function start(){
const prefix='watchpath.'
const pack=$('#pack')
const services=['Plex','Silo'].filter(s=>session.connected.includes(s))
const icons={Plex:'/plex.svg',Silo:'/silo.webp'}
const [catalog,portraits]=await Promise.all(['/catalog.json','/portraits.json'].map(async url=>(await fetch(url)).json()))
let ready=false,progress=null,saving=false
const $$=s=>[...document.querySelectorAll(s)]
const drawings={
 settings:'M9 4l1-2h4l1 2 2 1 2.3-.1 2 3.5L20 10.5v3l1.3 2.1-2 3.5L17 19l-2 1-1 2h-4l-1-2-2-1-2.3.1-2-3.5L4 13.5v-3L2.7 8.4l2-3.5L7 5z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 back:'M20 12H4m7-7-7 7 7 7',
 down:'M6 9l6 6 6-6',search:'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',arrow:'M12 3v17m-6-6 6 6 6-6',filter:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',route:'M7 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M7 5h10a3.5 3.5 0 0 1 0 7H7a3.5 3.5 0 0 0 0 7h10M21 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0',grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',x:'M5 5l14 14M5 19 19 5',check:'M4 12l5 5L20 6'}
const svg=(kind,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${kind==='check'?3.3:2}" stroke-linecap="round" stroke-linejoin="round"><path d="${drawings[kind]}"/></svg>`
$$('[data-icon]').forEach(x=>x.innerHTML=svg(x.dataset.icon,x.dataset.icon==='search'?22:18))
const media=(n,t)=>`https://images.metahub.space/${t}/${t==='background'?'large':'medium'}/${n.imdb}/img`
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const num=i=>String(i).padStart(2,'0')
const dialog=$('#panel'),content=$('.content')
const pop=(t,html)=>{ $('#heading').textContent=t;content.innerHTML=html;if(!dialog.open)dialog.showModal();dialog.scrollTop=0 }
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
function notice(t){
 const b=$('#toast')
 b.hidden=false;b.textContent=t;clearTimeout(noticeId)
 noticeId=setTimeout(()=>{b.hidden=true},2600)
}
const tv=n=>n.type==='movie'?'Movie':'Series'
const desc=n=>[n.year,tv(n),n.group,n.counts?n.counts.join(' / ')+' episodes':''].filter(Boolean)
// Accent, dark background, texture and signature backdrop for each franchise.
const themes={
 'alien-predator':['#a6e843','#080f0a','grid','tt0078748'],
 'avatar-last-airbender':['#ffc16b','#101420','mist','tt0417299'],
 'conjuring':['#a0c2cf','#081114','mist','tt1457767'],
 'dcau':['#fd7692','#120a16','dots','tt0103359'],
 'dceu':['#edc77f','#100f0e','grid','tt12361974'],
 'fast-and-furious':['#46ebd8','#051318','lines','tt1596343'],
 'final-destination':['#86bafc','#080d19','mist','tt0195714'],
 'harry-potter':['#edc37c','#0a1019','stars','tt0304141'],
 'hunger-games':['#ff9c59','#150d0b','stars','tt1951264'],
 'james-bond':['#d7dcde','#0c1015','lines','tt1074638'],
 'john-wick':['#ff73b8','#100920','lines','tt10366206'],
 'jurassic-park':['#ff8d60','#0c120d','mist','tt0107290'],
 'mcu':['#ff4e54','#0f090c','dots','tt4154796'],
 'middle-earth':['#dfbf7b','#0e130f','mist','tt0120737'],
 'mission-impossible':['#ff7049','#100d10','lines','tt4912910'],
 'startrek':['#74c8ff','#07101f','stars','tt0796366'],
 'starwars':['#ffdb4f','#060a15','stars','tt0080684'],
 'the-boys':['#ff6969','#130e0d','dots','tt1190634'],
 'transformers':['#59d8fa','#071219','grid','tt0418279'],
 'xmen':['#b8a5ff','#0c0b1a','grid','tt1877832'],
 'dexter':['#ff5b58','#15080b','mist','tt0773262'],
 'power-universe':['#f4cb82','#120f0a','lines','tt3281796'],
 'walking-dead':['#c5cb98','#0e100c','mist','tt1520211']
}
function applyTheme(){
 const [accent,base,texture,imdb]=themes[franchise.id]||themes.mcu
 const body=document.body
 body.dataset.texture=texture
 body.style.setProperty('--accent',accent)
 body.style.setProperty('--base',base)
 body.style.setProperty('--scenery','url("'+media({imdb},'background')+'")')
}

document.addEventListener('error',e=>{
 if(e.target.matches?.('.cover img,.chapterBg img,.portrait img'))e.target.hidden=true
},true)

// Rank exact matches ahead of missing titles, and live results ahead of stale ones.
function serviceOrder(links){
 const rank=name=>(links[name]?(progress.failed.includes(name)?2:0):4)+(name===preferred?0:1)
 return services.toSorted((a,b)=>rank(a)-rank(b))
}
function serviceButtons(title,links={},sources=[],hero=false){
 return serviceOrder(links).map(name=>{
  const played=sources.includes(name)
  const href=links[name]
  const label=escape(`${title} · ${name}`)
  const icon=`<img src="${icons[name]}" alt="${played?'Watched on '+name:''}">`
  const contents=icon+`<span>${hero?'Open in ':''}${name}</span>`+(played&&!hero?svg('check',14):'')
  if(!href){
   if(hero)return ''
   return `<button type="button" class="service missing" aria-disabled="true" aria-label="${label} unavailable" title="No match in ${name}" data-missing="${name}">${contents}</button>`
  }
  const action=escape(`Open ${title} in ${name}${played?' · Watched on '+name:''}`)
  return `<a class="service${played?' played':''}" title="${action}" aria-label="${action}" target="_blank" rel="noopener noreferrer" href="${escape(href)}">${contents}</a>`
 }).join('')
}
function episodeCode(ep){
 const [season,number]=ep.id.split('.')
 return 'S'+num(season)+'E'+num(number)
}
function episodeLabel(ep){
 return [episodeCode(ep),ep.title].filter(Boolean).join(' · ')
}
function details(n){
 const episodes=n.episodes.map(ep=>{
   const title=episodeLabel(ep)
   return `<li><div>${ep.sources.length?'✓ ':''}${escape(title)}</div><div class="providers">${serviceButtons(n.title+' '+title,ep.links,ep.sources)}</div></li>`
 }).join('')
 const cast=(n.introduces||[]).map(c=>`<li>${escape(c.name)}${c.actor?' · '+escape(c.actor):''}</li>`).join('')
 const state=n.seen?'✓ Watched':n===next?'Up next':'Unwatched'
 pop(n.title,`<p>${[state,...desc(n)].map(escape).join(' · ')}</p>
   <div class="providers">${serviceButtons(n.title,n.links,n.services)}</div>
   ${episodes?`<h3>Episodes</h3><ol class="episodes">${episodes}</ol>`:''}
   ${cast?`<h3>Character debuts</h3><ul>${cast}</ul>`:''}`)
}
function choose(){
 franchise=catalog.find(p=>p.id===pack.value)
 $('#pick span').textContent=pack.selectedOptions[0].text
 applyTheme()
 const saved=localStorage.getItem(prefix+franchise.id)
 route=Object.hasOwn(franchise.routes,saved)?franchise.routes[saved]:franchise.routes.release||Object.values(franchise.routes)[0]
 filter='All titles'
 ready=false
 progress=null
 $('#chapters').replaceChildren()
 $('main').classList.add('loading')
 $('#search').disabled=true
 sync()
}
function display(r){
 const before=progress
 progress=r
 markComplete(franchise,franchise.nodes.every(n=>r.watched.includes(n.key)))
 if(ready&&['sources','links','watched','counts','episodeList','failed'].every(k=>JSON.stringify(before[k])===JSON.stringify(r[k])))return
 ready=true
 $('main').classList.remove('loading')
 $('#search').disabled=false
 render()
}
function updateSettings(){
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
   if(ready)render()
 }
 const controls=$$('#settings .choices button,#road,#shelf')
 controls.forEach(b=>b.disabled=true)
 status.textContent='Saving…'
 apply(value)
 try{
   await api(field+'/'+(isView?(value==='road'?'map':'grid'):value))
   if(!isView)session.service=value
   status.textContent='Saved for this viewer.'
 }catch{
   apply(previous)
   status.textContent='Could not save your preference. Please try again.'
   if($('#settings').hidden)notice(status.textContent)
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
   if(!services.includes(name))b.append(' (not connected)')
   b.onclick=()=>saveChoice('service',name)
   $('#serviceChoice').append(b)
 }
 for(const b of $$('#settings [data-view]'))b.onclick=()=>saveChoice('view',b.dataset.view)
 $('#manage').onclick=()=>$('#viewer').click()
 $('#linked').textContent=services.join(' and ')+(services.length>1?' are':' is')+' connected. Watchpath only reads playback history.'
 updateSettings()
 let priorScroll=0
 function navigate(){
   const settings=location.hash==='#settings'
   const showingSettings=!$('#settings').hidden
   if(settings===showingSettings)return
   if(settings)priorScroll=window.scrollY
   $('#settings').hidden=!settings
   for(const selector of ['#top','#pick','.divider','#search','footer'])$(selector).hidden=settings
   document.title=settings?'Settings · Watchpath':'Watchpath · Franchise tracker'
   if(settings){
     $('#settingsHeading').focus({preventScroll:true})
   }else if(ready&&mode==='road')roads()
   window.scrollTo({top:settings?0:priorScroll,behavior:'instant'})
 }
 window.addEventListener('hashchange',navigate)
 navigate()
}
function renderUpNext(){
 const ep=next?.episodes.find(e=>e.sources.length===0)
 const target=ep||next
 const title=ep?next.title+' '+episodeLabel(ep):next?.title
 const episode=$('#episode')
 episode.hidden=!ep
 episode.innerHTML=ep?'<b>'+escape(episodeCode(ep))+'</b>'+escape(ep.title||''):''
 $('#meta').innerHTML=next?[next.year,tv(next),next.group].filter(Boolean).map(escape).join('<u></u>'):''
 const actions=$('#open-title')
 actions.innerHTML=target?serviceButtons(title,target.links,target.sources||target.services,true):''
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
 rows=route.keys.map((k,i)=>({...franchise.nodes.find(n=>n.key===k),pos:i+1}))
 for(const n of rows){
   n.group ||= franchise.name
   n.seen=progress.watched.includes(n.key)
   n.services=progress.sources[n.key]||[]
   n.links=progress.links[n.key]||{}
   n.counts=progress.counts[n.key]
   n.episodes=progress.episodeList[n.key]||[]
 }
 next=rows.find(n=>!n.seen)
 const focus=next||rows.at(-1),count=rows.filter(n=>n.seen).length
 const bg=$('.backdrop')
 bg.style.opacity=1;bg.onerror=()=>bg.style.opacity=0
 bg.src=media(focus,'background')
 const logo=$('#wordmark'),title=$('h1 span')
 title.textContent=next?focus.title:franchise.name;title.classList.remove("sr-only");logo.hidden=true
 if(next){
  logo.onload=()=>{title.classList.add('sr-only');logo.hidden=false}
  logo.onerror=()=>{title.classList.remove("sr-only");logo.hidden=true}
  logo.src=media(focus,'logo')
 }else{logo.onload=null;logo.removeAttribute('src')}
 renderUpNext()
 $('.eyebrow').hidden=!next;$('.actions').hidden=!next;$('#jump').hidden=!next
 $('#number').innerHTML=num(focus.pos)+' <b>/</b> '+num(rows.length)
 $('.percent').innerHTML=`${Math.round(count/rows.length*100)}<span>%</span>`
 $('.watched').innerHTML=`<b>${count}</b> of ${rows.length} watched`
 $('.segments').innerHTML=rows.map(n=>`<button data-jump="${n.pos}" aria-label="${escape(n.title)}" title="${num(n.pos)} · ${escape(n.title)}" class="${n.seen?'seen':n===next?'next':''}"></button>`).join('')
 $('#routes').innerHTML=Object.entries(franchise.routes).map(([k,r])=>`<button data-route="${k}" aria-pressed="${r===route}" class="${r===route?'active':''}">${escape(r.name)}<small>${r.keys.length}</small></button>`).join('')
 draw()
}
function episodesButton(n){
 return `<button class="episodeButton" data-details="${n.pos}" aria-label="Episodes for ${escape(n.title)}">${n.counts.join('/')} episodes ${svg('down',14)}</button>`
}
function node(n){
 const isNext=n===next
 return `<article data-pos="${n.pos}" id="n${n.pos}" class="node ${n.seen?"done":""} ${n.seen?'seen':isNext?'next':''}">
 <button class="cover" data-details="${n.pos}" aria-label="Details for ${escape(n.title)}">
 <img src="${media(n,'poster')}" loading="${n.pos<7?'eager':'lazy'}" alt="">
 <span class="index">${num(n.pos)}</span>${n.seen?`<i class="tick">${svg('check',16)}</i>`:isNext?'<span class="ribbon">Up next</span>':''}</button>
 <div class="nodeText"><div class="nodeLabel"><b>${num(n.pos)}</b> / <span class="${isNext?'on':''}">${n.seen?'Watched':isNext?'Up next':'Unwatched'}</span></div>
 <button class="nodeTitle" data-details="${n.pos}">${escape(n.title)}</button>
 <div class="credits">${n.year}<span class="sep"></span>${n.episodes.length?episodesButton(n):tv(n)}</div>
 <div class="providers sources">${serviceButtons(n.title,n.links,n.services)}</div></div></article>`
}
function chapter(block,index){
 const ns=block.nodes,visible=ns.filter(n=>filter==='All titles'||n.seen===(filter==='Watched'))
 if(!visible.length)return ''
 const seen=ns.filter(n=>n.seen).length
 const cast=ns.flatMap(n=>(n.introduces||[]).map(c=>({...c,film:n.title,seen:n.seen})))
 const start=Math.min(...ns.map(n=>n.year)),end=Math.max(...ns.map(n=>n.year))
 const f=cast.filter(c=>portraits[c.actor])
 const faces=(f.length>=4?[...f,...cast.filter(c=>!portraits[c.actor])]:cast).slice(0,5)
 const badge=cast.length>5?`<button data-cast="${index}"><span class="portrait">+${cast.length-5}</span><span>More</span></button>`:''
 const castMarkup=faces.map(c=>`<button data-cast="${index}" title="${escape(c.actor)}" class="${c.seen?'seen':''}"><span class="portrait">${escape(c.name.split(' ').map(q=>q[0]).join('').slice(0,2))}${portraits[c.actor]?`<img alt="" loading="lazy" src="${portraits[c.actor]}">`:''}</span><span>${escape(c.name)}</span></button>`).join('')
 people[index]=cast
 return `<div class="phase"><div class="wrap"><div class="phaseHead">
 ${mode==='road'?`<div class="chapterBg"><img loading="lazy" alt="" src="${media(ns[0],'background')}"></div>`:''}
 <div class="chapterNo">Chapter ${num(index+1)}</div><h3 class="phaseName">${escape(block.name)}</h3>
 <div class="phaseMeta">${start}${end!==start?' – '+end:''}<u></u>${ns.length} ${ns.length===1?'title':'titles'}<u></u>${seen} watched</div>
 ${cast.length&&mode==='road'?`<div class="miniLabel">Character debuts</div><div class="cast">${castMarkup}${badge}</div>`:''}
 </div><div class="trail">${visible.map(node).join('')}</div></div></div>`
}
function draw(){
 document.body.className=mode
 for(const m of ['road','shelf']){$('#'+m).classList.toggle('selected',m===mode);$('#'+m).setAttribute('aria-pressed',String(m===mode))}
 $('#filter span').textContent=filter
 let blocks=[]
 for(const n of rows){
   if(blocks.at(-1)?.name!==n.group)blocks.push({name:n.group,nodes:[]})
   blocks.at(-1).nodes.push(n)
 }
 people=[]
 $('#chapters').innerHTML=blocks.map(chapter).join('')||'<p class="wrap empty">No titles in this filter.</p>'
 if(mode==='road'&&!$('#top').hidden)roads()
}
function roads(){
 for(const el of $$('.trail')){
  el.querySelector('svg.track')?.remove()
  const list=[...el.querySelectorAll('article')],W=el.offsetWidth,H=el.offsetHeight,step=list[0].offsetHeight
  const x=i=>W*(i%2?.73:.27),y=i=>48+(i+.5)*step
  const parts=list.map((n,i)=>{
   const a=x(i),b=x(i+1),t=y(i),mid=t+step/2
   return i===list.length-1?`M${a} ${t} Q${a} ${H-24} ${W/2} ${H-24}`:`M${a} ${t} C${a} ${mid+32},${b} ${mid-32},${b} ${y(i+1)}`
  })
  const head=`M${W/2} 24 Q${x(0)} 24 ${x(0)} ${y(0)}`
  const route=head+parts.join(' ')
  const fill=(list[0].classList.contains('seen')?head:'')+parts.filter((_,i)=>list[i].classList.contains('seen')&&i<list.length-1).join(' ')
  const stroke=W<460?14:21
  el.insertAdjacentHTML('beforeend',`<svg class="track" viewBox="0 0 ${W} ${H}" aria-hidden="true" fill="none"><path d="${route}" stroke="#030405" stroke-width="${stroke+8}"/><path d="${route}" stroke="#35363c" stroke-width="${stroke+2}"/><path d="${route}" stroke="#202126" stroke-width="${stroke}"/><path d="${route}" stroke="#75767c" stroke-width="2" stroke-dasharray="9 10"/><path d="${fill}" stroke="var(--accent)" stroke-width="${stroke*.29}"/><circle cx="${W/2}" cy="24" r="8" fill="var(--base)" stroke="var(--accent)" stroke-width="4"/><circle cx="${W/2}" cy="${H-24}" r="8" fill="var(--base)" stroke="#858791" stroke-width="4"/></svg>`)
 }
}
let timer
window.onresize=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(mode==='road'&&!$('#top').hidden)roads()},60)}
function jump(i){
 if(!$('#n'+i)){filter='All titles';draw()}
 const el=$('#n'+i)
 el?.scrollIntoView({block:'center'})
 el?.classList.add('jumpFocus')
 setTimeout(()=>el?.classList.remove('jumpFocus'),1800)
}
$('#jump').onclick=()=>jump(next.pos)
$('#filter').onclick=()=>pop('Show titles',['All titles','Unwatched','Watched'].map(f=>`<button class="${filter===f?'active':''}" data-filter="${f}">${f}</button>`).join(''))
$('#search').onclick=()=>{
 pop('Search this order','<input type="search" placeholder="Search titles…" aria-label="Title"><div id="results"></div>')
 const input=$('.content input')
 input.oninput=()=>$('#results').innerHTML=rows.filter(n=>n.title.toLowerCase().includes(input.value.toLowerCase())).map(n=>`<button data-jump="${n.pos}">${num(n.pos)} · ${escape(n.title)}</button>`).join('')||'<p>No results</p>'
 input.focus();input.oninput()
}
$('#road').onclick=()=>saveChoice('view','road')
$('#shelf').onclick=()=>saveChoice('view','shelf')
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b)return
 const d=b.dataset
 if(d.missing){
   const msg='No matching item was found in '+d.missing+'.'
   if(dialog.open){
     let status=content.querySelector('[role=status]')
     if(!status){
       status=document.createElement('p')
       status.setAttribute('role','status')
       b.closest('.providers').after(status)
     }
     status.textContent=msg
     status.scrollIntoView({block:'nearest'})
   }else notice(msg)
 }
 if(d.route){
   route=franchise.routes[d.route]
   localStorage.setItem(prefix+franchise.id,d.route)
   filter='All titles'
   render()
 }
 if(d.filter){dialog.close();filter=d.filter;draw()}
 if(d.jump){dialog.close();jump(d.jump)}
 if(d.cast)pop('Character debuts',people[+d.cast].map(c=>`<p><b>${escape(c.name)}</b> · ${escape(c.actor||'')}<br><small>${escape(c.film)}</small></p>`).join(''))
 if(d.details)details(rows[d.details-1])
})
const options=new Map()
function markComplete(p,done){
  const option=options.get(p.id)
  const label=p.name+(done?'  ✓':'')
  if(option.text!==label)option.text=label
  if(pack.value===p.id)$('#pick span').textContent=label
}
for(const p of catalog.toSorted((a,b)=>a.name.localeCompare(b.name,'en'))){
  const option=new Option(p.name,p.id)
  options.set(p.id,option)
  pack.add(option)
  markComplete(p,session.completed.includes(p.id))
}
let checking=false,lastCheck=0
async function refreshCompletion(){
  if(checking||Date.now()-lastCheck<295000)return
  checking=true
  try{
    for(const p of catalog){
      if(p===franchise)continue
      const {complete,failed}=await api('check/'+p.id)
      if(p!==franchise)markComplete(p,complete)
      if(failed.length===session.connected.length)break
    }
    lastCheck=Date.now()
  }catch{
    // Keep saved marks if a background refresh fails.
  }finally{checking=false}
}
pack.value=catalog[0].id
if(catalog.some(p=>p.id===localStorage[prefix+'pack']))pack.value=localStorage[prefix+'pack']
pack.onchange=()=>{localStorage[prefix+'pack']=pack.value;choose()}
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
    if(!r.available)throw Error()
    const messages=r.stale.map(({provider,at})=>'Showing saved '+provider+' progress from '+new Date(at).toLocaleString()+'.')
    if(r.failed.length>r.stale.length)messages.push('Partial progress.')
    if(r.failed.length)messages.push('Check access or reconnect '+r.failed.join(' and ')+'.')
    error.textContent=messages.join(' ')
    display(r)
    if(!r.failed.length)refreshCompletion()
  }catch{
    if(token!==revision)return
    error.textContent=(ready?'Showing saved progress. ':'')+'Refresh failed. Check server access or reconnect via the account menu.'
  }
}
setupSettings()
choose()
setInterval(()=>{if(!document.hidden)sync()},300000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
}
