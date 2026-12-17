// Only an opaque key goes in history. Positions and filters live in this
// page, so a change of viewer (which reloads Watchpath) starts fresh.
export function scrollMemory(readFilters){
  history.scrollRestoration='manual'
  const entries=new Map()
  const rails=['#upcoming','#routes','#branchMap .railWindow','#timelineGraph .railWindow',
    '#current .tray','#done .tray','#favourites .tray']
  let page,pending=false,serial=0

  function remember(){
    // A native fragment can scroll before the hashchange event arrives.
    if(!pending&&page?.url===location.href)page.top=scrollY
  }
  window.addEventListener('scroll',remember,{passive:true})
  for(const type of ['wheel','touchmove','keydown']){
    window.addEventListener(type,()=>{
      if(pending&&page.url===location.href){pending=false;remember()}
    },{passive:true})
  }
  document.addEventListener('click',e=>{
    remember()
    // Use real Back for return links only when they lead to the prior entry.
    const link=e.target.closest('#back,#returnOrder,#pick,#mobilePick')
    if(!link||link.href!==page?.from||e.defaultPrevented||e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
    e.preventDefault()
    history.back()
  })

  function enter(){
    if(page&&!pending){
      page.filters=readFilters()
      page.offsets=rails.map(selector=>document.querySelector(selector)?.scrollLeft)
      page.episodes=[...document.querySelectorAll('#timeRows details')].map(el=>el.open)
    }
    const prior=page
    page=entries.get(history.state?.watchpathEntry)
    if(!page||page.url!==location.href){
      const key=performance.timeOrigin+'-'+(++serial)
      history.replaceState({...history.state,watchpathEntry:key},'')
      page={url:location.href,from:prior?.url,top:0}
      entries.set(key,page)
    }
    pending=true
    window.scrollTo({top:0,behavior:'instant'})
    return page.filters
  }
  function restore(){
    // Cached and fresh progress can both render. Only restore once.
    if(!pending||page.url!==location.href)return
    pending=false
    if(page.filters){
      document.querySelectorAll('#timeRows details').forEach((el,i)=>el.open=page.episodes[i]??el.open)
      rails.forEach((selector,i)=>{
        const left=page.offsets[i]
        if(left!=null)document.querySelector(selector)?.scrollTo({left,behavior:'instant'})
      })
      window.scrollTo({top:page.top,behavior:'instant'})
    }else if(['#current','#explore','#done'].includes(location.hash)){
      const target=document.querySelector(location.hash)
      if(target&&!target.hidden)target.scrollIntoView()
    }
    remember()
  }
  return {enter,restore}
}
