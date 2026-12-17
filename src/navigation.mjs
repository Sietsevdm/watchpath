// The minimap follows the rendered watch order, including filtered or collapsed chapters.
export function setupNavigation({read,jump,pop,svg,escape}){
 const $=s=>document.querySelector(s)
 const header=$('header'),stage=$('#mapStage'),mini=$('#pathMini'),range=$('#miniPosition')
 const strip=$('#miniStrip'),caption=$('.miniReadout'),panel=$('#panel')
 const focus=$('#focusToggle'),back=$('#backCurrent'),options=$('#mobileOptions')
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 let items=[],markers=[],current=-1,shown=-1,frame=0,focused=false,previewing=false
 const number=n=>String(n).padStart(2,'0')
 const watchOpen=()=>!$('#top').hidden&&!$('#watchlist').hidden&&!$('#top').classList.contains('loading')
 const motion=new IntersectionObserver(entries=>{
   for(const {target,isIntersecting} of entries)if(isIntersecting){
     motion.unobserve(target)
     if(!reduced.matches)target.classList.add('sectionReveal')
   }
 },{rootMargin:'0px 0px 20px'})
 function observe(){
   if(reduced.matches)return
   for(const el of document.querySelectorAll('#home>section.wrap,#queue,#branchMap,.phase,#settings .settingBlock,#timelineGraph,#timeRows')){
     if(!el.classList.contains('sectionReveal'))motion.observe(el)
   }
 }
 function enter(){
   motion.disconnect()
   observe()
   back.hidden=true
   update()
 }
 function update(){
   frame=0
   const cinematic=!$('#home').hidden||watchOpen()
   const ratio=cinematic?Math.min(1,Math.max(0,scrollY/175)):1
   header.style.setProperty('--nav-opacity',(.18+.8*ratio).toFixed(2))
   header.style.setProperty('--nav-blur',Math.round(3+ratio*16)+'px')
   if(!watchOpen()||!items.length){back.hidden=true;return}
   const {next,zoom,mode}=read()
   const stageBox=stage.getBoundingClientRect()
   const top=$('.bar').getBoundingClientRect().bottom
   const mapVisible=stageBox.top<innerHeight&&stageBox.bottom>top
   const node=next&&$('#n'+next.pos)
   const rect=node?.getBoundingClientRect()
   const distance=innerHeight*.45
   const above=rect?.height?rect.bottom<top-distance:next&&items[0].n.pos>next.pos
   const below=rect?.height?rect.top>innerHeight+distance:true
   const show=!!next&&mapVisible&&(mode!=='road'||zoom!==0)&&stageBox.top<top+80&&(above||below)
   back.hidden=!show
   if(show)back.classList.toggle('up',!!above)
   if(mini.hidden||!mapVisible)return
   // Find the first item crossing the centre of the usable viewport. Folded
   // chapters occupy just their heading, so the pointer stays on that chapter.
   const middle=(Math.max(top,$('#mapDock').getBoundingClientRect().bottom)+innerHeight)/2
   let lo=0,hi=items.length-1
   while(lo<hi){
     const m=(lo+hi)>>1
     const item=items[m]
     const box=(item.trail.hidden?item.phase:item.el).getBoundingClientRect()
     if(box.bottom<middle)lo=m+1
     else hi=m
   }
   if(current!==lo){
     markers[current]?.classList.remove('here')
     current=lo
     markers[lo].classList.add('here')
   }
   if(!previewing)describe(current)
 }
 function queue(){if(!frame)frame=requestAnimationFrame(update)}
 window.addEventListener('scroll',queue,{passive:true})
 window.addEventListener('resize',queue)
 new ResizeObserver(queue).observe(stage)
 function describe(i){
   if(shown===i||!items[i])return
   markers[shown]?.classList.remove('previewing')
   const {n,chapter,phase}=items[i]
   const status=n.seen?'Watched':n===read().next?'Up next':'Unwatched'
   shown=i
   if(i!==current)markers[i].classList.add('previewing')
   range.value=i+1
   const label='Chapter '+chapter+(phase.classList.contains('complete')?' complete':'')
   range.setAttribute('aria-valuetext',label+', '+n.title+', '+status)
   caption.firstElementChild.textContent='Ch '+number(chapter)+(phase.classList.contains('complete')?' ✓':'')
   caption.querySelector('span').textContent=n.title
   caption.lastElementChild.textContent=(n.seen?'✓ ':n===read().next?'Up next · ':'')+number(i+1)+' / '+number(items.length)
 }
 function resetPreview(){
   previewing=false
   describe(current)
 }
 function scrub(i){
   previewing=true
   describe(Math.max(0,Math.min(items.length-1,i)))
 }
 // Native sliders inset the thumb and ignore chapter gaps. Use the actual
 // marker centres so a tap or drag always selects the title under the pointer.
 function markerAt(x){
   let lo=0,hi=markers.length-1
   while(lo<hi){
     const m=(lo+hi)>>1
     const left=markers[m].getBoundingClientRect()
     const right=markers[m+1].getBoundingClientRect()
     if(x<(left.left+left.right+right.left+right.right)/4)hi=m
     else lo=m+1
   }
   return lo
 }
 range.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return
   e.preventDefault()
   range.focus({preventScroll:true})
   range.setPointerCapture(e.pointerId)
   scrub(markerAt(e.clientX))
 }
 range.onpointermove=e=>{
   if(range.hasPointerCapture(e.pointerId)||(!e.buttons&&e.pointerType==='mouse'))scrub(markerAt(e.clientX))
 }
 range.onpointerleave=e=>{if(!range.hasPointerCapture(e.pointerId))resetPreview()}
 range.oninput=()=>scrub(range.valueAsNumber-1)
 function go(i){
   const item=items[i]
   if(!item)return
   resetPreview()
   jump(item.n.pos)
 }
 range.onpointerup=e=>{
   if(range.hasPointerCapture(e.pointerId))go(markerAt(e.clientX))
 }
 range.onpointercancel=range.onblur=resetPreview
 range.onkeydown=e=>{
   if(e.key==='Escape')resetPreview()
   if(e.key==='Enter'||e.key===' '){e.preventDefault();go(range.valueAsNumber-1)}
 }
 range.onkeyup=e=>{if(/^(Arrow|Page|Home|End)/.test(e.key))go(range.valueAsNumber-1)}
 $('#miniList').onclick=()=>{
   let markup=''
   for(const [i,{n,phase,chapter}] of items.entries()){
     if(phase!==items[i-1]?.phase){
       const name=phase.querySelector('.phaseName button').textContent
       const completed=phase.classList.contains('complete')?' ✓':''
       markup+='<h3>Chapter '+number(chapter)+' · '+escape(name)+completed+'</h3>'
     }
     const status=n.seen?'Watched':n===read().next?'Up next':'Upcoming'
     markup+='<button data-jump="'+n.pos+'"'+(i===current?' aria-current="location"':'')+'><b>'+number(n.pos)+'</b><span>'+escape(n.title)+'</span><small>'+status+'</small></button>'
   }
   pop('Map overview','<div id="miniChapters">'+markup+'</div>')
   const active=$('#miniChapters [aria-current]')
   active?.focus({preventScroll:true})
   active?.scrollIntoView({block:'center',behavior:'instant'})
 }
 function highlight(){
   const {rows,next,filter}=read()
   const enabled=!!next&&filter!=='Watched'
   focus.disabled=!enabled
   const on=enabled&&focused
   focus.setAttribute('aria-pressed',String(on))
   stage.classList.toggle('focusMode',on)
   const selected=new Set(on?rows.filter(n=>!n.seen).slice(0,6).map(n=>n.pos):[])
   for(const el of stage.querySelectorAll('.node,.miniMap button')){
     el.classList.toggle('inFocus',selected.has(Number(el.dataset.pos||el.dataset.jump)))
   }
 }
 function toggleFocus(){
   focused=!focused
   highlight()
   if(focused)jump(read().next.pos)
 }
 focus.onclick=toggleFocus
 back.onclick=()=>{if(read().next)jump(read().next.pos)}
 function render(){
   const {rows,mode,route,filter,zoom}=read()
   highlight()
   const button=$('#routes .active')
   options.querySelector('span').textContent=button?.firstChild?.textContent||route.name
   options.classList.toggle('filtered',filter!=='All titles'||focus.getAttribute('aria-pressed')==='true')
   options.setAttribute('aria-label','Watchlist options, '+route.name+', '+filter)
   const phases=[...stage.querySelectorAll('.phase')]
   items=phases.flatMap(phase=>{
     const trail=phase.querySelector('.trail')
     const chapter=Number(phase.dataset.chapter)+1
     return [...trail.querySelectorAll('.node')].map(el=>({el,phase,chapter,trail,n:rows[el.dataset.pos-1]}))
   })
   current=shown=-1
   previewing=false
   mini.hidden=!items.length||mode!=='road'||!zoom
   if(!mini.hidden){
     range.max=items.length
     markers=items.map(({n,phase},i)=>{
       const marker=document.createElement('i')
       marker.classList.toggle('watched',!!n.seen)
       marker.classList.toggle('complete',phase.classList.contains('complete'))
       marker.classList.toggle('upcoming',n===read().next)
       marker.classList.toggle('boundary',i>0&&items[i-1].phase!==phase)
       return marker
     })
     strip.replaceChildren(...markers)
     describe(0)
   }
   observe()
   queue()
 }
 options.onclick=()=>{
   const {mode,filter}=read()
   const orders=[...document.querySelectorAll('#routes button')].map(b=>{
     const active=b.classList.contains('active')
     return '<button data-pick-route="'+b.dataset.route+'" aria-pressed="'+active+'"><span>'+escape(b.firstChild.textContent)+'</span><small>'+b.querySelector('small').textContent+' titles</small>'+svg(active?'check':'right',16)+'</button>'
   }).join('')
   const filters=['All titles','Unwatched','Watched'].map(f=>'<button data-filter="'+f+'" aria-pressed="'+(filter===f)+'">'+f+'</button>').join('')
   pop('Watchlist options','<div id="watchOptions"><h3>Watch order</h3>'+orders+
     '<h3>Show</h3><div class="optionRow">'+filters+'</div><h3>Layout</h3><div class="optionRow">'+
     '<button data-layout="road" aria-pressed="'+(mode==='road')+'">'+svg('route')+' Map</button>'+
     '<button data-layout="shelf" aria-pressed="'+(mode==='shelf')+'">'+svg('grid')+' Grid</button></div>'+
     '<button id="sheetFocus" aria-pressed="'+focus.getAttribute('aria-pressed')+'" '+(focus.disabled?'disabled':'')+'>'+svg('focus')+
     '<span>Focus mode<small>Highlight Up Next and five more unwatched titles</small></span><i></i></button></div>')
   $('#watchOptions').onclick=e=>{
     const b=e.target.closest('button')
     if(!b||b.dataset.filter)return
     panel.close()
     if(b.dataset.pickRoute)$('#routes [data-route="'+b.dataset.pickRoute+'"]').click()
     if(b.dataset.layout)$('#'+b.dataset.layout).click()
     if(b.id==='sheetFocus')focus.click()
   }
 }
 return {enter,render,highlight,focused:()=>focused,restore:value=>{focused=!!value;items=[];back.hidden=true}}
}
