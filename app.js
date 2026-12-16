const $=s=>document.querySelector(s)
const dialog=$('dialog'),notice=$('#notice'),people=$('#people')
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
    $('#pack').hidden=false
    await start()
  }else $('#viewer').click()
}catch{
  notice.textContent='Unable to load Watchpath. Reload to retry.'
  dialog.showModal()
}
async function start(){
const prefix='watchpath.'
let counts={},sources={},links={}
function titleLink(name,n,hero=false){
  const link=document.createElement('a')
  link.href=links[n.key][name]
  link.target='_blank'
  link.rel='noopener noreferrer'
  link.title='Open '+n.title+' in '+name
  link.setAttribute('aria-label',link.title)
  const logo=providerLogo(name)
  if(!hero)logo.alt='Watched on '+name
  link.append(logo)
  if(hero)link.append('Open in '+name)
  return link
}

const pack=$('#pack'),order=$('#order'),search=$('input[type=search]'),tabs=[...$('#tabs').children]
const catalog=await fetch('/catalog.json').then(r=>r.json())
let current, watched=new Set(), filter=0, ready=false

const seen=n=>watched.has(n.key)
const info=n=>[n.year,n.type==='movie'?'Movie':'Series',n.seasons?.length?'S'+n.seasons.join(', '):'',n.group,counts[n.key]?.join(' / ')?counts[n.key].join('/')+' episodes':''].filter(Boolean).join('  ·  ')
const art=(n,type)=>'https://images.metahub.space/'+type+'/medium/'+n.imdb+'/img'
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
function render(){
  if(!ready)return
  $('main').classList.remove('loading')
  const route=current.routes[order.value]
  const entries=route.keys.map(k=>current.nodes.find(n=>n.key===k))
  const count=entries.filter(seen).length
  const next=entries.find(n=>!seen(n))
  const hero=next||entries.at(-1)
  $('#label').textContent=next?'▶   UP NEXT   /   '+String(entries.indexOf(next)+1).padStart(2,'0'):''
  $('h1').textContent=next?hero.title:current.name
  $('#meta').textContent=next?info(hero):''
  if($('#scene').src!==art(hero,'background')) $('#scene').src=art(hero,'background')
  const open=$('#open-title')
  open.replaceChildren()
  if(next)for(const name of Object.keys(links[next.key]||{}))open.append(titleLink(name,next,true))
  $('h2').textContent=current.name
  $('#summary').textContent=count+' of '+entries.length+' watched'
  $('#percent').textContent=Math.round(100*count/entries.length)+'%'
  $('progress').value=count/entries.length
  tabs.forEach((b,i)=>b.setAttribute('aria-pressed',filter===i))
  $('#list').innerHTML=entries.map((n,i)=>{
    const done=seen(n)
    if((filter===1&&done)||(filter===2&&!done)||!n.title.toLowerCase().includes(search.value.trim().toLowerCase()))return ''
    const cast=n.introduces?.map(c=>esc(c.name)+(c.actor?' · '+esc(c.actor):'')).join('<br>')
    return '<article class="'+(done?'done':n===next?'next':'')+'"><span>'+String(i+1).padStart(2,'0')+'</span>'+
      '<img alt="" loading="lazy" src="'+art(n,'poster')+'"><div><strong>'+esc(n.title)+'</strong>'+
      (n===next?' <small>UP NEXT</small>':'')+'<p>'+esc(info(n))+'</p>'+
      (cast?'<details><summary>Character debuts</summary>'+cast+'</details>':'')+
      '</div><div class="completion"><div class="sources" data-source-key="'+esc(n.key)+'"></div><span class="check" aria-label="'+(done?'Watched':'Unwatched')+'">'+(done?'✓':'')+'</span></div></article>'
  }).join('')||'<p>No titles match these filters.</p>'
  for(const holder of $('#list').querySelectorAll('.sources')){
    for(const name of sources[holder.dataset.sourceKey]||[]){
      const n=current.nodes.find(item=>item.key===holder.dataset.sourceKey)
      holder.append(titleLink(name,n))
    }
  }
}
function choose(){
  current=catalog.find(p=>p.id===pack.value)
  order.replaceChildren(...Object.entries(current.routes).map(([k,r])=>new Option(r.name,k)))
  const saved=localStorage.getItem(prefix+current.id)
  if(Object.hasOwn(current.routes,saved))order.value=saved
  else if(current.routes.release)order.value='release'
  search.value=''
  filter=0
  ready=false
  watched.clear()
  counts={}
  $('#list').replaceChildren()
  $('main').classList.add('loading')
  sync()
}
const options=new Map()
function markComplete(p,done){
  const option=options.get(p.id)
  const label=p.name+(done?'  ✓':'')
  if(option.text!==label)option.text=label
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
      if(p===current)continue
      const {complete,failed}=await api('check/'+p.id)
      if(p!==current)markComplete(p,complete)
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
order.onchange=()=>{localStorage.setItem(prefix+current.id,order.value);render()}
tabs.forEach((b,i)=>b.onclick=()=>{filter=i;render()})
search.oninput=render
let revision=0
function display(r){
  counts=r.counts
  sources=r.sources
  links=r.links
  watched=new Set(r.watched)
  markComplete(current,current.nodes.every(seen))
  ready=true
  render()
}
async function sync(){
  const token=++revision
  const error=$('#error')
  error.textContent='Refreshing '+session.connected.join(' + ')+'…'
  try{
    if(!ready){
      const cached=await api('cached/'+current.id)
      if(token!==revision)return
      if(cached.available)display(cached)
    }
    const r=await api('progress/'+current.id)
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
choose()
setInterval(()=>{if(!document.hidden)sync()},300000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
}
