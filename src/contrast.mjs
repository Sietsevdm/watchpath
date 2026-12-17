// Only inspect the three large backdrops. Use the already displayed image
// and sample the part of its object-fit crop underneath the title and metadata.
const artwork='#scene,.hero>.backdrop,.detailHeader>img'

function measure(image){
  if(!image.complete||!image.naturalWidth||!image.currentSrc||!image.isConnected)return
  image.style.removeProperty('--copy-opacity')
  if(!image.crossOrigin&&new URL(image.currentSrc).origin!==location.origin)return
  const {naturalWidth:w,naturalHeight:h,clientWidth:width,clientHeight:height}=image
  if(!width||!height)return
  const scale=Math.max(width/w,height/h)
  const [x,y]=getComputedStyle(image).objectPosition.split(' ').map(v=>parseFloat(v)/100)
  const sw=width/scale,sh=height/scale
  const lower=image.closest('.detailHeader')||innerWidth<=(image.id==='scene'?740:760)
  const canvas=document.createElement('canvas')
  canvas.width=16
  canvas.height=10
  try{
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(image,(w-sw)*x,(h-sh)*y+sh*(lower ? .35 : .18),
      sw*(lower ? .92 : .52),sh*.6,0,0,16,10)
    const pixels=ctx.getImageData(0,0,16,10).data
    const light=[]
    for(let i=0;i<pixels.length;i+=4){
      light.push(.213*pixels[i]+.715*pixels[i+1]+.072*pixels[i+2])
    }
    // Protect bright patches without darkening a scene for one specular point.
    const bright=light.sort((a,b)=>a-b)[Math.floor(light.length*.85)]
    const opacity=1-.62*Math.max(0,(bright-85)/170)
    image.style.setProperty('--copy-opacity',opacity.toFixed(2))
  }catch{
    // Browsers that restrict canvas reads keep the CSS contrast fallback.
  }
}

export function setupContrast(){
  for(const image of document.querySelectorAll(artwork))image.crossOrigin='anonymous'
  // Some artwork hosts disallow pixel access. Retry once as a regular
  // image before the app's normal fallback chain advances to the next URL.
  document.addEventListener('error',event=>{
    const image=event.target
    if(!image.matches?.(artwork)||!image.crossOrigin)return
    event.stopImmediatePropagation()
    image.style.removeProperty('--copy-opacity')
    image.removeAttribute('crossorigin')
    image.src=image.src
  },true)
  document.addEventListener('load',event=>{
    const image=event.target
    if(image.matches?.(artwork))requestAnimationFrame(()=>measure(image))
  },true)
  let resize
  window.addEventListener('resize',()=>{
    clearTimeout(resize)
    resize=setTimeout(()=>document.querySelectorAll(artwork).forEach(measure),150)
  })
}
