import {steps,entry} from './timing.mjs'
import {period} from './atlas.mjs'

const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'})
const levels={
  official:['Official','A studio or rights holder documents the story order.'],
  researched:['Researched','Published guides and story events support this sequence.'],
  approximate:['Approximate','Some dates overlap or are uncertain. Watchpath chose practical places to switch.']
}

export function storyOrder(pack,route){
  return route?.research?route:pack.routes.chronological
}

export function researchGuide(research,story,escape,svg){
  const metadata=(pack,order)=>order.research||research[pack.id]
  function stamp(info){
    const [label,meaning]=levels[info.confidence]
    return '<span class="evidence '+info.confidence+'" data-tip="'+meaning+'"><i></i>'+label+'</span>'+
      (info.verified?'<span class="reviewDate">Verified <time datetime="'+info.verified+'">'+date.format(new Date(info.verified))+'</time></span>':'<span class="reviewDate">Awaiting review</span>')
  }
  function bar(pack,order){
    const info=metadata(pack,order)
    return '<button class="guideBar" aria-haspopup="dialog" data-guide>'+
      '<span class="guideName">'+svg('timeline',16)+escape(order.research?order.name:'Story order')+'</span>'+stamp(info)+
      '<span class="guideAction">Sources &amp; notes '+svg('right',15)+'</span></button>'
  }
  function sources(info){
    return '<div class="guideLinks">'+info.sources.map(({title,url})=>
      '<a href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">'+escape(title)+' <span aria-hidden="true">↗</span></a>').join('')+'</div>'
  }
  function guide(pack,route){
    const order=storyOrder(pack,route)
    const options=Object.entries(pack.routes).filter(([key,r])=>key==='chronological'||r.research)
    return '<section id="orderGuide"><p class="guideIntro">'+escape(pack.name)+' · Story order</p>'+
      '<p class="guideWarning">Placement notes and linked guides may contain spoilers.</p>'+
      options.map(([key,r])=>{
        const info=metadata(pack,r)
        return '<article'+(r===order?' class="chosenGuide"':'')+'><div class="guideTop"><h3>'+escape(r.name)+'</h3>'+
          (route===r?'<span class="usingGuide">✓ Selected</span>':'<button data-route="'+escape(key)+'">Use this order</button>')+
          '</div><div class="guideFacts">'+stamp(info)+'</div><p>'+escape(info.summary)+'</p>'+
          '<small>'+levels[info.confidence][1]+'</small>'+sources(info)+'</article>'
      }).join('')+
      '<small>Verification dates show when the sequence was last checked against the documented research. Open a title and select “Why here?” for its placement.</small></section>'
  }
  function placement(pack,order,node,open=false){
    const base=node.base||node.key
    const info=metadata(pack,order)
    const original=research[pack.id]
    const list=steps(order)
    let keys=list.filter(key=>key.split('@')[0]===base)
    if(node.base&&keys.includes(node.key))keys=[node.key]
    const parts=keys.map(key=>{
      const item=entry(pack,key),index=list.indexOf(key)
      const note=info.notes[key]||info.notes[base]||original.notes[key]||original.notes[base]
      const setting=period(story[pack.id],item)
      const reason=note||('The main story takes place in '+setting+'. '+info.summary)
      return '<div class="placement"><b>Step '+(index+1)+' of '+list.length+' · '+escape(setting)+'</b>'+
        (item.base?'<small>'+escape(item.title.split(' · ').at(-1))+'</small>':'')+'<p>'+escape(reason)+'</p></div>'
    }).join('')
    const key=pack.id+'/title/'+base+'/placement'
    return '<details class="detailGroup placementGroup" data-section="'+escape(key)+'" data-open="'+open+'"'+(open?' open':'')+'><summary>Why here?'+svg('down',17)+'</summary>'+
      '<div class="guideFacts"><strong>'+escape(order.name)+'</strong>'+stamp(info)+'</div>'+parts+
      '<button class="guideMore" data-guide>Sources &amp; order notes '+svg('right',15)+'</button></details>'
  }
  return {bar,guide,placement}
}
