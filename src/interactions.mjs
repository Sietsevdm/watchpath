// One tooltip for links that are repeatedly replaced during library updates.
export function setupTips(){
  const tip=document.createElement('div')
  tip.id='watchTip'
  tip.setAttribute('role','tooltip')
  tip.hidden=true
  let anchor,delay
  function hide(){
    clearTimeout(delay)
    if(!anchor)return
    if(anchor.getAttribute('aria-describedby')===tip.id)anchor.removeAttribute('aria-describedby')
    anchor=null
    tip.hidden=true
    tip.remove()
  }
  function show(el,keyboard){
    if(anchor===el)return
    hide()
    if(!el)return
    anchor=el
    delay=setTimeout(()=>{
      if(!el.isConnected||!el.getClientRects().length||!el.matches(':hover,:focus-within'))return hide()
      const host=el.closest('dialog')||document.body
      host.append(tip)
      tip.textContent=el.dataset.tip
      if(!el.hasAttribute('aria-describedby')&&!el.hasAttribute('aria-label'))el.setAttribute('aria-describedby',tip.id)
      tip.hidden=false
      const {top,bottom,left,width}=el.getBoundingClientRect()
      const box=tip.getBoundingClientRect()
      const x=Math.min(document.documentElement.clientWidth-box.width-8,Math.max(8,left+(width-box.width)/2))
      const y=top-box.height>10?top-box.height-8:bottom+8
      tip.style.left=x+'px'
      tip.style.top=Math.max(8,Math.min(innerHeight-box.height-8,y))+'px'
    },keyboard?100:420)
  }
  document.addEventListener('pointerover',e=>{
    if(e.pointerType==='mouse')show(e.target.closest('[data-tip]'))
  })
  document.addEventListener('pointerout',e=>{
    if(anchor&&!anchor.contains(e.relatedTarget))hide()
  })
  document.addEventListener('focusin',e=>{
    if(e.target.matches(':focus-visible'))show(e.target.closest('[data-tip]'),true)
  })
  document.addEventListener('focusout',hide)
  document.addEventListener('pointerdown',hide,true)
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()})
  // Keyboard focus or pointer targeting can scroll the control into view.
  document.addEventListener('scroll',()=>{if(!tip.hidden)hide()},true)
  document.addEventListener('close',hide,true)
  window.addEventListener('resize',hide)
  window.addEventListener('hashchange',hide)
}

// Only pull the sheet from its handle or from the very top of its scroll area.
export function setupSheet(panel){
  let start,dy=0
  function release(){
    start=null
    dy=0
    panel.classList.remove('dragging')
    panel.style.removeProperty('--pull')
  }
  panel.addEventListener('touchstart',e=>{
    release()
    if(!((panel.matches('.titlePanel:not(.wide)')&&matchMedia('(max-width:680px)').matches)||
      (panel.matches('.toolsSheet')&&matchMedia('(max-width:760px)').matches))||e.touches.length!==1)return
    if(e.target.closest('button,a,summary,input,select')||panel.scrollTop>0&&!e.target.closest('.sheetGrip'))return
    const {clientX:x,clientY:y}=e.touches[0]
    start={x,y}
  },{passive:true})
  panel.addEventListener('touchmove',e=>{
    if(!start)return
    const touch=e.touches[0]
    const y=touch.clientY-start.y
    if(!dy&&(y<0||Math.abs(touch.clientX-start.x)>Math.abs(y)))return release()
    if(e.cancelable)e.preventDefault()
    dy=Math.max(0,y)
    panel.classList.add('dragging')
    panel.style.setProperty('--pull',dy+'px')
  },{passive:false})
  panel.addEventListener('touchend',()=>{
    if(dy>Math.min(96,panel.clientHeight*.2))panel.close()
    release()
  })
  panel.addEventListener('touchcancel',release)
  panel.addEventListener('close',release)
}
