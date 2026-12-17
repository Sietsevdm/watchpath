// Home and Franchises share the same viewer snapshot. A preview makes no
// new progress requests and never changes the active franchise or watch order.
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
export function cardStats(count,total,time){
 const compact=time.replace('At least ','≥ ').replace('Time unavailable','—').replace(/ left$/,'')
 const duration=time?'<span class="timeRemaining" aria-label="'+escape(time)+'">'+escape(compact)+(time.endsWith(' left')?'<span> left</span>':'')+'</span>':''
 return '<div class="stats"><span>'+count+' of '+total+'<span> titles</span></span>'+duration+'</div>'
}
export function peekButton(p){
 return '<button class="cardPeek" aria-label="Preview '+escape(p.name)+'" aria-expanded="false">'+
   '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20" fill="currentColor"><circle cx="4" cy="10" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="16" cy="10" r="1.6"/></svg></button>'
}

export function setupCards({get,timeLabel,episodeLabel,serviceButtons}){
 const selector='.homeCard,.collectionCard'
 const panel=document.createElement('div')
 panel.id='cardPreview'
 panel.setAttribute('role','region')
 panel.setAttribute('popover','manual')
 let active,trigger,timer,hideTimer,pinned,placedAt,room
 function close(restore=false){
   clearTimeout(timer)
   dismiss(restore)
 }
 function dismiss(restore=false){
   clearTimeout(hideTimer)
   if(!active)return
   active=null
   if(restore&&panel.contains(document.activeElement))trigger.focus({preventScroll:true})
   panel.hidePopover?.()
   panel.remove()
   trigger.setAttribute('aria-expanded','false')
   trigger.removeAttribute('aria-controls')
   pinned=false
 }
 // Don't shrink the last row back under a stationary pointer on dismissal.
 // Wait until the user scrolls out of the extra space or changes pages.
 function releaseRoom(){
   if(!room)return
   room.card.classList.remove('previewRoom')
   document.body.style.removeProperty('--preview-end')
   room=null
 }
 // Keep the preview below its card, even when an episode adds an extra line.
 function place(){
   if(!active)return
   if(!active.isConnected||!active.offsetWidth)return close()
   const r=active.getBoundingClientRect()
   const top=document.querySelector('header').getBoundingClientRect().bottom+6
   const nav=document.querySelector('#homeNav')
   const bottom=(getComputedStyle(nav).position==='fixed'?nav.getBoundingClientRect().top:innerHeight)-8
   const viewport=document.documentElement.offsetWidth
   panel.style.width=Math.max(0,Math.min(viewport-24,Math.max(306,r.width)))+'px'
   panel.style.maxHeight=Math.max(0,bottom-top)+'px'
   const {height,width}=panel.getBoundingClientRect()
   const overflow=Math.ceil(r.bottom+5+height-bottom)
   if(overflow>0){
     const end=Math.ceil(scrollY+innerHeight+overflow)
     const pageHeight=document.documentElement.scrollHeight
     if(end>pageHeight){
       const original=room?.card.isConnected?room.original:pageHeight
       releaseRoom()
       room={card:active,original}
       document.body.style.setProperty('--preview-end',end+'px')
       active.classList.add('previewRoom')
     }
     window.scrollBy({top:overflow,behavior:'instant'})
   }
   placedAt=scrollY
   panel.style.top=active.getBoundingClientRect().bottom+5+'px'
   const x=viewport<500?(viewport-width)/2:r.left+(r.width-width)/2
   panel.style.left=Math.max(12,Math.min(x,viewport-width-12))+'px'
 }
 function open(card,pin=false){
   clearTimeout(timer)
   if(!card.isConnected||!card.offsetWidth)return
   if(active===card){clearTimeout(hideTimer);pinned||=pin;return}
   close()
   const link=card.querySelector('a')
   const {p,node,data,ep,complete,state,total}=get(card.dataset.id||link.dataset.id)
   const play=ep||state
   const title=ep?node.title.split(' · S')[0].replace(/ \(Seasons? [^)]+\)$/,''):node?.title
   const status=!data?'Watch history':!node?(complete?'Complete':'Order complete'):play?.elapsed?'Resume':'Up next'
   const time=data?timeLabel(p.routes.release.keys,data.states):''
   const links=ep?ep.links:data?.links[node?.key]
   const actions=data&&node?serviceButtons(title+(ep?' '+episodeLabel(ep):''),links,[],true,data.failed,play):''
   const unavailable=data?.failed?.length?'Service unavailable':'No matching stream'
   const label=!data?'History has not synced yet':node?title:complete?total+' of '+total+' titles watched':'All titles in this order watched'
   panel.setAttribute('aria-label','Preview '+p.name)
   panel.innerHTML='<button class="closePreview" aria-label="Close preview">×</button>'+
     '<div class="previewMeta"><b>'+status+'</b><span>'+escape(time)+'</span></div>'+
     '<div class="previewTitle">'+escape(label)+'</div>'+
     (ep?'<div class="previewEpisode">'+escape(episodeLabel(ep))+'</div>':'')+
     (node&&data?'<div class="previewActions">'+(actions||'<span>'+unavailable+'</span>')+'</div>':'')
   panel.style.setProperty('--tone',getComputedStyle(link).getPropertyValue('--tone'))
   active=card
   pinned=pin
   trigger=card.querySelector('.cardPeek')
   trigger.setAttribute('aria-expanded','true')
   trigger.setAttribute('aria-controls',panel.id)
   trigger.after(panel)
   panel.showPopover?.()
   place()
 }
 function schedule(card){
   clearTimeout(timer)
   if(active!==card)timer=setTimeout(()=>{
     if(card.matches(':hover,:focus-within'))open(card)
   },450)
 }
 function leave(card){
   clearTimeout(timer)
   if(active===card&&!pinned)hideTimer=setTimeout(()=>dismiss(),150)
 }
 document.addEventListener('pointerover',e=>{
   if(active&&!active.isConnected)close()
   if(e.pointerType!=='mouse'||pinned)return
   const card=e.target.closest(selector)
   if(!card)return
   if(active===card)clearTimeout(hideTimer)
   else if(e.target.closest('a')&&!e.target.closest('a').contains(e.relatedTarget))schedule(card)
 })
 document.addEventListener('pointerout',e=>{
   if(e.pointerType!=='mouse')return
   const card=e.target.closest(selector)
   if(card&&!card.contains(e.relatedTarget)&&!card.contains(document.activeElement))leave(card)
 })
 document.addEventListener('focusin',e=>{
   const card=e.target.closest(selector)
   if(active&&active!==card)close()
   if(card&&active===card)clearTimeout(hideTimer)
   if(card&&e.target.matches('a:focus-visible')&&!panel.contains(e.target))schedule(card)
 })
 document.addEventListener('focusout',e=>{
   const card=e.target.closest(selector)
   if(card&&!card.contains(e.relatedTarget))close()
 })
 document.addEventListener('pointerdown',e=>{
   if(!panel.contains(e.target)&&!e.target.closest('.cardPeek'))close()
 },true)
 document.addEventListener('click',e=>{
   const button=e.target.closest('.cardPeek')
   if(button){
     const card=button.closest(selector)
     if(active===card&&pinned)close()
     else open(card,true)
   }else if(e.target.closest('.closePreview'))close(true)
 })
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close(true)})
 document.addEventListener('scroll',e=>{
   // The instant adjustment in place() also dispatches a scroll event.
   if(active&&e.target!==panel&&(e.target!==document||scrollY!==placedAt))close()
   if(room&&e.target===document&&scrollY+innerHeight<=room.original)releaseRoom()
 },true)
 window.addEventListener('resize',()=>{releaseRoom();place()})
 window.addEventListener('hashchange',()=>{releaseRoom();close()})
}
