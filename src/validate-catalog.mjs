import {steps} from './timing.mjs'

// A valid download can still be an incomplete or incompatible publication.
// Check the entire candidate before it can replace the active set.
function check(ok,field){
  if(!ok)throw Error('Invalid catalog '+field)
}
const text=v=>typeof v==='string'&&v.trim().length>0&&!/[\x00-\x08\x0b\x0c\x0e-\x1f<>]/.test(v)
const slug=v=>text(v)&&/^[a-z0-9][a-z0-9-]*$/.test(v)&&!Object.hasOwn(Object.prototype,v)
const number=(v,min=1,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max
const list=v=>Array.isArray(v)&&v.length>0
const unique=v=>new Set(v).size===v.length
const episode=v=>text(v)&&/^(0|[1-9]\d{0,2})\.[1-9]\d?$/.test(v)
const imdb=v=>text(v)&&/^tt\d+$/.test(v)
const colour=v=>text(v)&&/^#[\da-f]{6}$/i.test(v)
function record(v,fields){
  check(v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).every(k=>
    !Object.hasOwn(Object.prototype,k)&&(!fields||fields.includes(k))),'object')
  return v
}
function url(v,hosts){
  check(text(v)&&/^https:\/\/[^/]/.test(v)&&!/[\s\\"']/.test(v),'URL')
  const u=new URL(v)
  check(!u.username&&!u.password&&!u.port&&(!hosts||hosts.includes(u.hostname)),'URL host')
}
const photo=v=>url(v,['static.tvmaze.com','media.themoviedb.org','clip.cafe'])

function research(info,nodes,route){
  const {verified,confidence,summary,sources,notes}=record(info)
  check(verified===null||(text(verified)&&/^\d{4}-\d\d-\d\d$/.test(verified)&&
    Number.isFinite(Date.parse(verified))&&new Date(verified).toISOString().slice(0,10)===verified),'review date')
  check(['official','researched','approximate'].includes(confidence)&&text(summary)&&list(sources),'research')
  for(const s of sources){
    check(text(record(s).title),'citation')
    url(s.url)
  }
  for(const [key,note] of Object.entries(record(notes))){
    check((nodes.has(key)||steps(route).includes(key))&&text(note),'placement')
  }
}

function person(c,portraits){
  record(c,['actor','name','photo','photoFallback'])
  check(text(c.actor)&&!Object.hasOwn(Object.prototype,c.actor)&&(c.name===undefined||text(c.name)),'cast member')
  if(c.photo!==undefined)photo(c.photo)
  if(c.photoFallback!==undefined)photo(c.photoFallback)
  if(portraits)check(text(c.name)&&(c.photo||Object.hasOwn(portraits,c.actor)),'debut')
}
function ids(n){
  check(imdb(n.imdb)&&[n.tmdb,n.tvdb].every(v=>v===undefined||number(v)),'media ID')
  if(n.lastEpisode!==undefined)check(number(n.lastEpisode,1,99),'last episode')
}
function title(n,portraits){
  // Nodes are spread into playback rows. Do not allow injected UI state or links.
  const tv=['seasons','expected','posters','lastEpisode','alternate','excludeEpisodes','episodeAliases']
  record(n,['key','title','type','group','year','minutes','imdb','tmdb','tvdb','introduces',...(n.type==='tv'?tv:[])])
  ids(n)
  check(slug(n.key)&&text(n.title)&&number(n.year,1800,9999)&&number(n.minutes)&&
    (n.group===undefined||text(n.group)),'title')
  if(n.introduces!==undefined){
    check(Array.isArray(n.introduces),'debuts')
    for(const c of n.introduces)person(c,portraits)
  }
  if(n.type==='movie')return
  check(n.type==='tv'&&list(n.seasons)&&unique(n.seasons)&&n.seasons.every(s=>number(s,0,999)),'seasons')
  if(n.expected!==undefined)check(number(n.expected),'episode count')
  if(n.alternate!==undefined){
    const alt=record(n.alternate,['imdb','tmdb','tvdb','seasons','lastEpisode'])
    ids(alt)
    check(list(alt.seasons)&&alt.seasons.every(s=>number(s,0,999)),'alternate seasons')
  }
  for(const [season,path] of Object.entries(record(n.posters??{}))){
    check(n.seasons.includes(Number(season))&&text(path)&&/^\d+\/\d+\.jpg$/.test(path),'poster')
  }
  if(n.excludeEpisodes!==undefined)check(Array.isArray(n.excludeEpisodes)&&n.excludeEpisodes.every(episode),'exclusions')
  for(const [from,to] of Object.entries(record(n.episodeAliases??{})))check(episode(from)&&episode(to),'alias')
}

function order(id,r,nodes,episodes){
  record(r,['name','description','keys','tagline','steps','research'])
  check(slug(id)&&text(r.name)&&list(r.keys)&&unique(r.keys)&&r.keys.every(k=>nodes.has(k)),'order')
  for(const v of [r.tagline,r.description])check(v===undefined||text(v),'description')
  const alternate=id.startsWith('story-')||r.research!==undefined
  if(['release','chronological'].includes(id)||alternate){
    check(r.keys.length===nodes.size,'incomplete order')
  }
  if(alternate){
    check(!['release','chronological'].includes(id),'alternate order')
    research(r.research,nodes,r)
  }
  if(r.steps===undefined)return
  check(list(r.steps)&&unique(r.steps),'steps')
  const visited=new Map()
  for(const step of r.steps){
    check(text(step)&&/^[a-z0-9-]+(?:@[1-9]\d{0,4}(?:-[1-9]\d{0,4})?)?$/.test(step),'step key')
    const [key,range]=step.split('@')
    const n=nodes.get(key)
    check(n,'step title')
    if(!visited.has(key))visited.set(key,[])
    const ranges=visited.get(key)
    if(!range){
      check(!ranges.length,'repeated title')
      visited.set(key,null)
      continue
    }
    const [a,b=a]=range.split('-').map(Number)
    check(ranges&&n.type==='tv'&&a<=b&&[a,b].every(v=>v%100&&n.seasons.includes(Math.floor(v/100))),'episode range')
    ranges.push([a,b])
  }
  check(visited.size===r.keys.length&&[...visited.keys()].every((k,i)=>r.keys[i]===k),'step order')
  for(const [key,ranges] of visited){
    if(!ranges)continue
    const n=nodes.get(key)
    const numbers=Object.keys(episodes[n.imdb]||{}).filter(id=>!n.excludeEpisodes?.includes(id))
      .map(id=>id.split('.').map(Number)).filter(([s])=>n.seasons.includes(s)).map(([s,e])=>s*100+e).sort((a,b)=>a-b)
    // 99 is an open end for ongoing seasons. Every published episode must
    // belong to exactly one step, and no step may be empty.
    ranges.sort(([a],[b])=>a-b)
    let i=0,last=0
    for(const [a,b] of ranges){
      check(a>last&&numbers[i]===a,'overlapping or missing step')
      while(numbers[i]<=b)i++
      check(b%100===99||numbers[i-1]===b,'step endpoint')
      last=b
    }
    check(i===numbers.length,'missing episodes')
  }
}

function timeline(d,nodes,chrono,guide){
  record(d,['font','dates','seasons','tracks','events','episodes','credits'])
  check(slug(d.font),'font')
  for(const field of ['dates','tracks','seasons','episodes']){
    if(field!=='dates'&&d[field]===undefined)continue
    const values=record(d[field])
    check(Object.keys(values).every(key=>nodes.has(key)),'story reference')
    if(field==='dates'||field==='tracks'){
      check(Object.keys(values).length===nodes.size&&Object.values(values).every(text),'story labels')
    }
  }
  for(const n of nodes.values()){
    const seasons=d.seasons?.[n.key]
    if(n.type==='movie'){
      check(!seasons&&!d.episodes?.[n.key],'movie dates')
      continue
    }
    check(Object.keys(record(seasons)).length===n.seasons.length&&n.seasons.every(s=>number(seasons[s],1,99)),'story seasons')
    const rows=guide[n.imdb]
    if(rows){
      for(const [season,last] of Object.entries(seasons)){
        for(let i=1;i<=last;i++){
          const ep=season+'.'+i
          check(Object.hasOwn(rows,ep)||n.excludeEpisodes?.includes(ep),'missing episode')
        }
      }
    }
    const dates=d.episodes?.[n.key]??[]
    check(Array.isArray(dates),'episode dates')
    for(const row of dates){
      check(Array.isArray(row)&&row.length===3&&number(row[0])&&number(row[1],row[0])&&text(row[2])&&
        row.slice(0,2).every(v=>v%100&&v%100<=seasons[Math.floor(v/100)]),'episode dates')
    }
  }
  if(d.events!==undefined){
    check(Array.isArray(d.events),'events')
    const keys=new Set(steps(chrono))
    for(const row of d.events)check(Array.isArray(row)&&row.length===3&&keys.has(row[0])&&keys.has(row[1])&&text(row[2]),'event')
  }
  for(const [ref,type] of Object.entries(record(d.credits??{}))){
    const parts=ref.split('@'),n=nodes.get(parts[0])
    check(n&&['none','mid','after','both','audio'].includes(type),'credits')
    if(parts.length>1){
      const id=parts[1]
      check(parts.length===2&&episode(id)&&guide[n.imdb]?.[id]&&n.seasons?.includes(Number(id.split('.')[0])),'episode credits')
    }
  }
}

export function validateCatalog(data,previous){
  const {catalog,story,episodes,cast,portraits,research:notes}=record(data)
  record(episodes)
  check(list(catalog)&&unique(catalog.map(p=>p.id)),'franchises')
  for(const set of [story,notes])check(Object.keys(record(set)).length===catalog.length,'franchise count')
  for(const [actor,urls] of Object.entries(record(portraits))){
    check(text(actor)&&list(urls),'portrait')
    urls.forEach(photo)
  }
  const old=new Map(previous?.catalog.map(p=>[p.id,p]))
  const shows=new Set(),titles=new Set()
  for(const p of catalog){
    record(p,['id','name','nodes','routes','theme'])
    check(slug(p.id)&&text(p.name)&&list(p.nodes),'franchise')
    const nodes=new Map(p.nodes.map(n=>[n.key,n]))
    check(nodes.size===p.nodes.length,'duplicate key')
    const before=new Map(old.get(p.id)?.nodes.map(n=>[n.key,n]))
    const identities=new Set()
    old.delete(p.id)
    for(const n of p.nodes){
      title(n,portraits)
      for(const season of n.seasons||['film']){
        const identity=n.imdb+'/'+season
        check(!identities.has(identity),'duplicate title or season')
        identities.add(identity)
      }
      const was=before.get(n.key)
      check(!was||(was.imdb===n.imdb&&was.type===n.type&&(!was.seasons||was.seasons.some(s=>n.seasons.includes(s)))),'changed identity')
      titles.add(n.imdb)
      if(n.type==='tv')shows.add(n.imdb)
    }
    // Account snapshots are indexed by franchise ID and node key.
    if(before.size)check(p.nodes.some(n=>before.has(n.key)),'replaced franchise')
    if(p.theme!==undefined){
      const t=p.theme
      check(Array.isArray(t)&&t.length===4&&colour(t[0])&&colour(t[1])&&slug(t[2])&&p.nodes.some(n=>n.imdb===t[3]),'theme')
    }
    check(record(p.routes).release&&p.routes.chronological,'required orders')
    for(const [id,r] of Object.entries(p.routes))order(id,r,nodes,episodes)
    const {release,chronological}=p.routes
    check(steps(release).length!==steps(chronological).length||
      steps(release).some((k,i)=>steps(chronological)[i]!==k),'duplicate chronological order')
    timeline(story[p.id],nodes,p.routes.chronological,episodes)
    research(notes[p.id],nodes,p.routes.chronological)
  }
  check(!old.size,'removed franchise')
  check(Object.keys(record(cast)).length===titles.size,'cast count')
  for(const [id,people] of Object.entries(cast)){
    check(titles.has(id)&&list(people),'cast title')
    for(const c of people)person(c)
  }
  // Some series have only season counts. Preserve guides we already have.
  for(const id of Object.keys(previous?.episodes||{})){
    if(shows.has(id))check(Object.hasOwn(episodes,id),'removed episode guide')
  }
  for(const [id,rows] of Object.entries(episodes)){
    check(shows.has(id)&&Object.keys(record(rows)).length,'episode guide')
    for(const [key,row] of Object.entries(rows)){
      check(episode(key)&&Array.isArray(row)&&number(row.length,1,2)&&(row[0]===null||number(row[0]))&&
        (row[1]==null||(text(row[1])&&/^\d+\/\d+$/.test(row[1]))),'episode')
    }
  }
  return data
}
