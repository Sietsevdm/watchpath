import {steps,entry} from './timing.mjs'
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const num=n=>String(n).padStart(2,'0')
const base=n=>n.base||n.key
const lane=(d,n)=>d.tracks?.[base(n)]||'Main story'
const palette=['var(--accent)','#71d7c7','#a993fc','#ffa467','#79bafa','#f39eba','#ccdb86','#afc6d9']
export function period(d,n,id){
 const [s,e]=id?.split('.').map(Number)||[]
 const start=id?s*100+e:n.from
 const end=id?start:n.to
 return d.episodes?.[base(n)]?.find(([a,b])=>start>=a&&end<=b)?.[2]||d.dates[base(n)]
}
export function credit(d,n,id){
 const key=base(n)+(id?'@'+id:'')
 const kind=d.credits?.[key]
 const label={both:'During & after credits',mid:'During credits',after:'After credits',audio:'Audio after credits'}[kind]
 if(!label)return ''
 return '<span class="extra '+kind+'" data-tip="Stay for the credits"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 4v4l3 1.5"/></svg>'+label+'</span>'
}
export function events(d,n){
 return [...new Set((d.events||[]).filter(([a,b])=>[a,b].some(k=>k===n.key||(!n.base&&k.split('@')[0]===n.key))).map(x=>x[2]))]
}
export function timelineRows(p,progress,order=p.routes.chronological){
 return steps(order).map((key,i)=>({
   ...entry(p,key),pos:i+1,state:progress.states[key],seen:progress.states[key].done,
   episodes:progress.episodeList[key]||[],counts:progress.counts[key],services:progress.sources[key]||[],links:progress.links[key]||{}
 }))
}
// A 29px stop needs room on each side for its glow and focus ring.
export const storyInset=32
// Each column is a chronological watch step. Independent tracks remain
// separate unless the catalog explicitly identifies a crossover or fork.
export function diagram(d,list,selected,full){
 const tracks=[...new Set(list.map(n=>lane(d,n)))]
 if(!full&&tracks.length<2)return ''
 const gap=39,row=37,x=i=>gap*i+storyInset,y=i=>row*i+20
 const w=gap*(list.length-1)+2*storyInset,h=tracks.length*row+4
 const coords=list.map((n,i)=>[x(i),y(tracks.indexOf(lane(d,n)))])
 const path=(a,b,color,cls='')=>{
   const [x1,y1]=coords[a],[x2,y2]=coords[b],mid=(x1+x2)/2
   return '<path class="'+cls+'" d="M'+x1+' '+y1+' C'+mid+' '+y1+' '+mid+' '+y2+' '+x2+' '+y2+'" stroke="'+color+'"/>'
 }
 let lines='',labels='',points=''
 tracks.forEach((name,i)=>{
   let prev=-1
   const c=palette[i%palette.length]
   list.forEach((n,j)=>{
     if(lane(d,n)!==name)return
     if(prev!==-1)lines+=path(prev,j,c,list[prev].seen?'traced':'')
     prev=j
   })
   labels+='<button data-lane="'+esc(name)+'" aria-pressed="'+(selected===name)+'"><i class="swatch lane'+i+'"></i>'+esc(name)+'</button>'
 })
 for(const [a,b] of d.events||[]){
   const i=list.findIndex(n=>n.key===a),j=list.findIndex(n=>n.key===b)
   if(i>=0&&j>=0)lines+=path(i,j,'currentColor','fork')
 }
 list.forEach((n,j)=>{
   const i=tracks.indexOf(lane(d,n)),title=num(n.pos)+' · '+n.title+' · '+period(d,n)
   points+='<button class="stop lane'+i+(n.seen?' filled':'')+(selected&&lane(d,n)!==selected?' dim':'')+'" data-story="'+j+'" data-tip="'+esc(title)+'" aria-label="'+esc(title)+'" data-x="'+coords[j][0]+'" data-y="'+coords[j][1]+'" >'+(n.seen?'✓':n.pos)+'</button>'
 })
 const controls='<div class="pan"><button data-pan="-1" aria-label="Scroll paths left">‹</button><button data-pan="1" aria-label="Scroll paths right">›</button></div>'
 const milestones=(d.events||[]).map(([a,b,label])=>{
   const i=list.findIndex(n=>n.key===a),j=list.findIndex(n=>n.key===b)
   if(i<0||j<0)return ''
   return '<button data-start="'+i+'" data-end="'+j+'">'+esc(label)+' · '+(i+1)+' ↔ '+(j+1)+'</button>'
 }).join('')
 const labelsHead=full?'<button data-lane="" aria-pressed="'+!selected+'">All stories</button>':'<button data-timeline>Full timeline ↗</button>'
 return '<section class="diagram"><div class="diagramHead"><b>Story paths</b>'+controls+labelsHead+'</div>'+
 '<div class="storyRail"><div class="labels">'+labels+'</div><div class="railWindow">'+
 '<div class="plot"><svg width="'+w+'" height="'+h+'" fill="none" aria-hidden="true">'+lines+'</svg>'+points+'</div></div></div>'+
 '<p>Numbered in story order'+(d.events?.length?' · Dashed lines connect shared events and branches':'')+'</p>'+(milestones?'<div class="milestones">'+milestones+'</div>':'')+'</section>'
}
function episodes(d,n){
 if(n.type==='movie')return []
 const guide=d.seasons?.[base(n)]||{}
 const ids=new Map(n.episodes.map(ep=>[ep.id,ep]))
 for(const [season,last] of Object.entries(guide)){
   for(let i=1;i<=last;i++){
     const code=Number(season)*100+i
     if(n.base&&(code<n.from||code>n.to))continue
     const id=season+'.'+i
     if(n.excludeEpisodes?.includes(id))continue
     if(!ids.has(id))ids.set(id,{id})
   }
 }
 return [...ids.values()].sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}))
}
export function storyList(d,list,query,selected){
 const q=query.toLowerCase().trim()
 const match=text=>text.toLowerCase().includes(q)
 return list.map((n,i)=>{
   const name=lane(d,n)
   if(selected&&name!==selected)return ''
   const when=period(d,n),links=events(d,n).join(' · ')
   const show=match([when,n.title,name,links].join(' '))
   const eps=episodes(d,n).map(ep=>{
     const [season,no]=ep.id.split('.'),title='S'+num(season)+'E'+num(no)+(ep.title?' · '+ep.title:'')
     const date=period(d,n,ep.id)
     if(!show&&!match(title+' '+date))return ''
     const inner='<time>'+esc(date)+'</time><span>'+(ep.done?'✓ ':'')+esc(title)+'</span>'+credit(d,n,ep.id)
     return ep.links?'<button data-story="'+i+'" data-ep="'+esc(ep.id)+'">'+inner+'</button>':'<div>'+inner+'</div>'
   }).join('')
   if(!show&&!eps)return ''
   return '<div class="storyRow"><button data-story="'+i+'"><time>'+esc(when)+'</time><span><small>'+esc(name)+(links?' · '+esc(links):'')+'</small><strong>'+(n.seen?'✓ ':'')+esc(n.title)+'</strong></span>'+credit(d,n)+'<b>›</b></button>'+
    (eps?'<details'+(q&&!show?' open':'')+'><summary>Episode timeline</summary>'+eps+'</details>':'')+'</div>'
 }).join('')||'<p>No matching timeline entries.</p>'
}
