const $=s=>document.querySelector(s)
const dialog=$('dialog')
const profile=localStorage.getItem('watchpath.viewer')
const prefix='viewer.'+profile+'.'
const response=await fetch('/profiles')
if(!response.ok)throw Error('Cannot load profiles')
const people=await response.json()
function selectProfile(i){
  localStorage.setItem('watchpath.viewer',i)
  location.reload()
}
people.forEach((name,i)=>{
  const button=document.createElement('button')
  button.textContent=name
  button.onclick=()=>selectProfile(i)
  $('#people').append(button)
})
$('#viewer').onclick=()=>dialog.showModal()
$('form').onsubmit=async e=>{
  e.preventDefault()
  $('#create').disabled=true
  try{
    const r=await fetch('/profiles',{method:'POST',headers:{'X-Watchpath':'1','X-Name':encodeURIComponent($('#person').value.trim())}})
    if(r.ok)return selectProfile(await r.json())
    $('#notice').textContent=r.status===409?'Name in use. Refresh to see all profiles.':'Choose a valid name or try again.'
  }catch{$('#notice').textContent='Connection failed. Try again.'}
  finally{$('#create').disabled=false}
}
if(!Object.hasOwn(people,profile)){
  dialog.oncancel=e=>e.preventDefault()
  dialog.showModal()
  $('#viewer').hidden=true
  $('#pack').hidden=true
}else{
  $('#viewer').textContent=people[profile]
  $('main').hidden=false
  start()
}
async function start(){
const pack=$('#pack'),order=$('#order'),search=$('input[type=search]'),tabs=[...$('#tabs').children]
const catalog=await fetch('/catalog.json').then(r=>r.json())
let current, watched=new Set(), filter=0, busy=false, ready=false
const id=n=>current.id+'/'+n.key
const seen=n=>watched.has(id(n))
const info=n=>[n.year,n.type==='movie'?'Movie':'Series',n.seasons?.length?'S'+n.seasons.join(', '):'',n.group].filter(Boolean).join('  ·  ')
const art=(n,type)=>'https://images.metahub.space/'+type+'/medium/'+n.imdb+'/img'
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
function render(){
  const route=current.routes[order.value]
  const entries=route.keys.map(k=>current.nodes.find(n=>n.key===k))
  const count=entries.filter(seen).length
  const next=entries.find(n=>!seen(n))
  const hero=next||entries.at(-1)
  $('#label').textContent=next?'▶   UP NEXT   /   '+String(entries.indexOf(next)+1).padStart(2,'0'):'✓   ORDER COMPLETE'
  $('h1').textContent=next?hero.title:'All caught up'
  $('#meta').textContent=next?info(hero):current.name
  if($('#scene').src!==art(hero,'background')) $('#scene').src=art(hero,'background')
  $('#mark').hidden=!next
  $('#mark').onclick=()=>toggle(id(hero),true)
  $('h2').textContent=current.name
  $('#summary').textContent=count+' of '+entries.length+' watched'
  $('#percent').textContent=Math.round(100*count/entries.length)+'%'
  $('progress').value=count/entries.length
  tabs.forEach((b,i)=>b.setAttribute('aria-pressed',filter===i))
  const focus=document.activeElement.dataset.key
  $('#list').innerHTML=entries.map((n,i)=>{
    const done=seen(n)
    if((filter===1&&done)||(filter===2&&!done)||!n.title.toLowerCase().includes(search.value.trim().toLowerCase()))return ''
    const cast=n.introduces?.map(c=>esc(c.name)+(c.actor?' · '+esc(c.actor):'')).join('<br>')
    return '<article class="'+(done?'done':n===next?'next':'')+'"><span>'+String(i+1).padStart(2,'0')+'</span>'+
      '<img alt="" loading="lazy" src="'+art(n,'poster')+'"><div><strong>'+esc(n.title)+'</strong>'+
      (n===next?' <small>UP NEXT</small>':'')+'<p>'+esc(info(n))+'</p>'+
      (cast?'<details><summary>Character debuts</summary>'+cast+'</details>':'')+
      '</div><button data-key="'+id(n)+'" aria-label="Watched '+esc(n.title)+'" aria-pressed="'+done+'">'+(done?'✓':'')+'</button></article>'
  }).join('')||'<p>No titles match these filters.</p>'
  if(focus) [...document.querySelectorAll('[data-key]')].find(b=>b.dataset.key===focus)?.focus({preventScroll:true})
}
function choose(){
  current=catalog.find(p=>p.id===pack.value)
  order.replaceChildren(...Object.entries(current.routes).map(([k,r])=>new Option(r.name,k)))
  const saved=localStorage.getItem(prefix+current.id)
  if(Object.hasOwn(current.routes,saved))order.value=saved
  else if(current.routes.release)order.value='release'
  search.value=''
  filter=0
  if(ready)render()
}
for(const p of catalog)pack.add(new Option(p.name,p.id))
if(catalog.some(p=>p.id===localStorage[prefix+'pack']))pack.value=localStorage[prefix+'pack']
pack.onchange=()=>{localStorage[prefix+'pack']=pack.value;choose()}
order.onchange=()=>{localStorage.setItem(prefix+current.id,order.value);render()}
tabs.forEach((b,i)=>b.onclick=()=>{filter=i;render()})
search.oninput=render
$('#list').onclick=e=>{
  const key=e.target.dataset.key
  if(key)toggle(key,!watched.has(key))
}
let revision=0
async function sync(key,add){
  const token=++revision
  try{
    const res=await fetch('/progress'+(key?'/'+key:''),{method:key?(add?'PUT':'DELETE'):'GET',headers:{'X-Watchpath':'1','X-Profile':profile},signal:AbortSignal.timeout(8000)})
    if(!res.ok)throw Error()
    const ids=await res.json()
    if(token!==revision)return
    $('#error').textContent=''
    if(!ready||ids.length!==watched.size||ids.some(i=>!watched.has(i))){
      watched=new Set(ids)
      ready=true
      render()
    }
  }catch{
    if(token===revision)$('#error').textContent=key?'Save failed. Check your connection and try again.':'Unable to refresh progress. Retrying…'
  }
}
async function toggle(key,add){
  if(busy)return
  busy=true
  await sync(key,add)
  busy=false
}
choose()
await sync()
setInterval(()=>{if(!busy&&!document.hidden)sync()},10000)
}
