// A step is either a whole catalog entry or a range of episodes in it.
// S2E03 is written 203. Endpoints are inclusive, and 99 means end of season.
export const steps=route=>route.steps||route.keys

// Group before filtering. The first step identifies each chapter even if
// several chapters in the same order share a name.
export function chapters(rows,fallback){
  const blocks=[]
  for(const n of rows){
    const name=n.group||fallback
    if(blocks.at(-1)?.name!==name)blocks.push({name,key:n.key,nodes:[]})
    blocks.at(-1).nodes.push(n)
  }
  return blocks
}
const pad=v=>String(v).padStart(2,'0')
const code=v=>'S'+pad(Math.floor(v/100))+'E'+pad(v%100)
const number=id=>{const [s,e]=id.split('.');return Number(s)*100+Number(e)}
export function entry(pack,key){
  const [base,range]=key.split('@')
  const original=pack.nodes.find(n=>n.key===base)
  if(!range)return {...original}
  const [from,to=from]=range.split('-').map(Number)
  let label=code(from)
  if(from!==to)label+=to%100===99?' onwards':'–'+(Math.floor(from/100)===Math.floor(to/100)?'E'+pad(to%100):code(to))
  return {...original,key,base,from,to,title:original.title.replace(/ \(Seasons? [^)]+\)$/,'')+' · '+label}
}
function playback(item,done,estimate){
  const streams=item.streams||{}
  const sources=Object.entries(streams)
  const best=sources.filter(([,v])=>v.position>0).sort((a,b)=>b[1].position-a[1].position)[0]
  const duration=best?.[1].duration||sources.find(([,v])=>v.duration)?.[1].duration||0
  item.duration=duration||estimate||0
  item.elapsed=done?0:Math.min(item.duration||Infinity,best?.[1].position||0)
  item.resume=item.elapsed?best[0]:null
  item.left=done?0:Math.max(0,item.duration-item.elapsed)
  item.estimated=!done&&!duration&&!!estimate
  item.unknown=!done&&!item.duration
  item.done=done
}
export function poster(n,season){
  const path=n.posters?.[season]
  return path?'https://static.tvmaze.com/uploads/images/medium_portrait/'+path:null
}
export function enrich(pack,data,guide={}){
  const {watched,counts,links,sources,episodeList,movies}=data
  const states=data.states={}
  for(const key of new Set([...pack.nodes.map(n=>n.key),...Object.values(pack.routes).flatMap(steps)])){
    const n=entry(pack,key)
    const done=watched.includes(key)
    const state=states[key]=movies[key]||{}
    if(n.type==='movie'){
      playback(state,done,n.minutes*60)
      continue
    }
    const inRange=id=>n.base?number(id)>=n.from&&number(id)<=n.to:
      !n.seasons?.length||n.seasons.includes(Number(id.split('.')[0]))
    let list=episodeList[key]||[]
    if(n.base){
      list=episodeList[key]=(episodeList[n.base]||[]).filter(ep=>inRange(ep.id))
      const played=list.filter(e=>e.sources.length).length
      if(list.length)counts[key]=[played,list.length]
      sources[key]=[...new Set(list.flatMap(e=>e.sources))]
      links[key]=links[n.base]
      state.done=list.length?played===list.length:watched.includes(n.base)
    }else state.done=done
    const catalog=guide[n.imdb]||{}
    const ids=Object.keys(catalog).filter(inRange)
    const seen=new Set()
    let remaining=0
    for(const ep of list){
      seen.add(ep.id)
      const [minutes,image]=catalog[ep.id]||[]
      if(!n.base){
        playback(ep,ep.sources.length>0,(minutes||n.minutes)*60)
        if(image)ep.fallback='https://static.tvmaze.com/uploads/images/medium_landscape/'+image+'.jpg'
      }
      remaining+=ep.left
      if(ep.estimated)state.estimated=true
      if(ep.unknown)state.unknown=true
    }
    if(!state.done){
      for(const id of ids){
        if(seen.has(id))continue
        const mins=catalog[id][0]||n.minutes
        if(mins){remaining+=mins*60;state.estimated=true}
        else state.unknown=true
      }
      if(!ids.length&&!list.length){
        const expected=n.base?(n.to%100===99?0:n.to-n.from+1):n.expected
        if(expected&&n.minutes){remaining=expected*n.minutes*60;state.estimated=true}
        else state.unknown=true
      }
    }
    state.left=state.done?0:remaining
    const next=list.find(e=>!e.done)||list[0]
    const season=next?.id.split('.')[0]||(n.base?Math.floor(n.from/100):n.seasons?.[0]??1)
    state.season=season
    state.poster=next?.poster
    state.cover=poster(n,season)
    state.background=next?.background||next?.still
    const image=catalog[ids[0]]?.[1]
    state.fallback=next?.fallback||(image?'https://static.tvmaze.com/uploads/images/medium_landscape/'+image+'.jpg':null)
    const partial=list.find(e=>e.elapsed)
    if(partial)state.partial=partial
  }
  delete data.movies
  return data
}
export function remaining(keys,states){
  let time=0,estimated=false,unknown=false
  for(const k of keys){
    const s=states?.[k]
    time+=s?.left||0
    estimated ||= !!s?.estimated
    unknown ||= !s||!!s.unknown
  }
  return {time,estimated,unknown}
}

// The first playable unit belongs to the Up Next banner. When a provider has
// no episodes for a show, keep its catalog entry in the order as a fallback.
export function upcoming(rows){
  const queue=[]
  for(const n of rows){
    if(n.seen)continue
    for(const ep of n.episodes.length?n.episodes:[null]){
      if(ep?.sources.length)continue
      queue.push({n,ep})
      if(queue.length===6)return queue.slice(1)
    }
  }
  return queue.slice(1)
}

// Compare each catalog title once. Keep the actual chronological step
// numbers as well, so interleaved episode ranges can be inspected.
export function compareOrders(pack,chronological=pack.routes.chronological){
  const {release}=pack.routes
  const positions=new Map()
  for(const [i,key] of steps(chronological).entries()){
    const item=entry(pack,key),base=item.base||key
    if(!positions.has(base))positions.set(base,[])
    positions.get(base).push({pos:i+1,item})
  }
  return release.keys.map((key,i)=>({
    node:entry(pack,key),release:i+1,chronological:chronological.keys.indexOf(key)+1,
    parts:positions.get(key)
  }))
}
