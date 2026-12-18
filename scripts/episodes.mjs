import {setTimeout as delay} from 'node:timers/promises'

const origin='https://api.tvmaze.com'
const link=id=>origin+'/lookup/shows?imdb='+id
const pad=n=>String(n).padStart(2,'0')
const positive=n=>Number.isSafeInteger(n)&&n>0
const still=episode=>episode.image?.medium?.match?.(/^https:\/\/static\.tvmaze\.com\/uploads\/images\/medium_landscape\/(\d+\/\d+)\.jpg$/)?.[1]

// TVmaze documents at least 20 requests per 10 s. Resolve the 301 manually
// so we can count both calls and never follow a third-party redirect.
function reader(fetcher,pause){
  let next=0
  return async function read(url){
    for(let attempt=0;;attempt++){
      if(next>Date.now())await pause(next-Date.now())
      next=Date.now()+550
      const r=await fetcher(url,{
        method:'GET',redirect:'manual',signal:AbortSignal.timeout(15000),
        headers:{'User-Agent':'Watchpath catalog (+https://github.com/Sietsevdm/watchpath)',Accept:'application/json'}
      })
      if(r.status===200){
        const chunks=[]
        let size=0
        for await(const part of r.body){
          size+=part.length
          if(size>8*1024*1024)throw Error('Oversized TVmaze listing')
          chunks.push(part)
        }
        return JSON.parse(Buffer.concat(chunks).toString('utf8'))
      }
      await r.body?.cancel()
      if(r.status===404)return null
      if(r.status===301){
        const target=new URL(r.headers.get('location'),origin)
        const id=target.pathname.match(/^\/shows\/(\d+)$/)?.[1]
        if(target.origin!==origin||!id||target.username||target.password)throw Error('Invalid TVmaze redirect')
        return {id:Number(id)}
      }
      if(!attempt&&(r.status===429||r.status>=500)){
        const seconds=Number(r.headers.get('retry-after'))||6
        if(seconds<=60){await pause(Math.max(5,seconds)*1000);continue}
      }
      throw Error('TVmaze HTTP '+r.status)
    }
  }
}

function airTime(ep){
  if(!/^\d{4}-\d\d-\d\d$/.test(ep.airdate)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(ep.airstamp))return NaN
  const stamp=Date.parse(ep.airstamp),day=Date.parse(ep.airdate)
  if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==ep.airdate)return NaN
  // The local broadcast date and the UTC timestamp can differ by one day.
  return Math.abs(stamp-day)<=38*3600000?stamp:NaN
}

// Episode numbers can extend an already researched, linear season. They
// provide no evidence for placing a new season, prequel, or crossover.
function needsResearch(pack,node,story,info,show,added){
  if(show.type!=='Scripted'||show.language!=='English'||show.genres?.some(g=>/^(?:animation|anime)$/i.test(g)))return 'unconfirmed English live-action classification'
  if(node.seasons.length!==1||node.lastEpisode||node.alternate||node.excludeEpisodes||node.episodeAliases)return 'custom numbering or grouped seasons'
  if(Object.values(pack.routes).some(r=>r.research||r.steps?.some(step=>step.startsWith(node.key+'@'))))return 'alternate order or episode split'
  if(story.events?.length||story.episodes?.[node.key]?.length)return 'crossover or episode-specific timeline'
  if(!info.verified||!['official','researched'].includes(info.confidence)||!info.notes[node.key])return 'unverified or approximate placement'
  const context=[pack.name,node.title,info.summary,info.notes[node.key],story.dates[node.key],show.summary,...added.flatMap(ep=>[ep.name,ep.summary])].join(' ')
  if(/\b(?:antholog\w*|non[- ]?linear|cross[- ]?over\w*|parallel|multiverse|alternate (?:realit\w+|timelines?|universes?)|flashback\w*|time (?:jumps?|travel\w*)|two periods|animated|animation|anime)\b/i.test(context))return 'complex story or format'
  if(added.some(ep=>typeof ep.name!=='string'||!ep.name.trim()||/^(?:tba|tbd|tbc|untitled|special|to be (?:announced|determined))\b/i.test(ep.name)))return 'unconfirmed episode title'
}

function evaluate(data,imdb,refs,show,now,report){
  const first=refs[0].node
  const name=first.title.replace(/ \(Seasons? [^)]+\)$/,'')
  const label=name+' ('+imdb+')'
  const guide=data.episodes[imdb]
  const records=show._embedded?.episodes
  if(show.externals?.imdb!==imdb||refs.some(({node})=>node.tvdb&&show.externals?.thetvdb&&show.externals.thetvdb!==node.tvdb)){
    report.review.push(label+' · conflicting series identifiers · '+link(imdb))
    return
  }
  if(!Array.isArray(records)||!records.length)throw Error('Missing TVmaze episode list')
  if(show.url?.match?.(/^https:\/\/www\.tvmaze\.com\/shows\/(\d+)\/[\w-]+$/)?.[1]!==String(show.id)){
    report.review.push(label+' · no verified TVmaze source page · '+link(imdb))
    return
  }
  const url=show.url+'/episodes'
  const review=(season,reason)=>report.review.push(label+' S'+pad(season)+' · '+reason+' · '+url)
  const seasons=new Map(),ids=new Set()
  for(const ep of records){
    // By default /shows/:id?embed=episodes omits specials. Do not mix
    // other types, duplicate episode IDs or unknown show IDs into a run.
    if(!ep||ep.type!=='regular'||!positive(ep.season)||!positive(ep.number)||!positive(ep.id)||ids.has(ep.id)||
        (ep._links?.show?.href&&ep._links.show.href!==origin+'/shows/'+show.id)){
      report.review.push(label+' · ambiguous episode list or special · '+url)
      return
    }
    ids.add(ep.id)
    if(!seasons.has(ep.season))seasons.set(ep.season,[])
    seasons.get(ep.season).push(ep)
  }
  let incomplete=false
  for(const {node,pack} of refs)for(const season of node.seasons){
    const rows=seasons.get(season)
    const last=data.story[pack.id].seasons[node.key][season]
    if(!rows)review(season,'season missing from TVmaze')
    else if(rows.length<last)review(season,'TVmaze lists '+rows.length+' episodes, catalog covers '+last)
    else if(rows.length>99||rows.some((ep,i)=>ep.number!==i+1))review(season,'missing, duplicated or out-of-order episode numbers')
    else continue
    incomplete=true
  }
  for(const [season,rows] of seasons){
    const matches=refs.filter(({node})=>node.seasons.includes(season))
    if(!matches.length){
      if(rows.some(ep=>airTime(ep)<=now))review(season,'new or unlisted season needs story placement')
      continue
    }
    if(matches.length>1){review(season,'shared between catalog entries');continue}
    const [{pack,node}]=matches
    const story=data.story[pack.id],info=data.research[pack.id],last=story.seasons[node.key][season]
    if(incomplete||rows.length===last)continue
    const extra=rows.slice(last)
    if(extra.every(ep=>airTime(ep)>now))continue
    if(rows.some((ep,i)=>!Number.isFinite(airTime(ep))||(i>0&&airTime(ep)<airTime(rows[i-1])))){
      review(season,'ambiguous or missing air dates')
      continue
    }
    const added=extra.filter(ep=>airTime(ep)<=now)
    if(added.some(ep=>!positive(ep.runtime)||ep.runtime>360)){
      review(season,'missing or invalid runtime')
      continue
    }
    if(added.some(ep=>airTime(ep)+ep.runtime*60000>now))continue
    if(added.some(ep=>Number(ep.airdate.slice(0,4))<node.year-1)){
      review(season,'episode date predates the catalog season')
      continue
    }
    const end=added.at(-1).number
    const code='E'+pad(last+1)+(end>last+1?'–'+pad(end):'')
    const issue=needsResearch(pack,node,story,info,show,added)
    if(issue){review(season,code+' · '+issue);continue}
    const older=refs.some(r=>r.node.seasons.some(s=>s>season))
    if(older||!guide||!positive(last)||Object.keys(guide).filter(k=>k.startsWith(season+'.')).length!==last||
      rows.slice(0,last).some(ep=>!guide[season+'.'+ep.number])||
      (guide[season+'.'+last]?.[1]&&still(rows[last-1])&&guide[season+'.'+last][1]!==still(rows[last-1]))){
      review(season,'catalog boundary needs verification')
      continue
    }
    for(const ep of added){
      const image=still(ep)
      guide[season+'.'+ep.number]=image?[ep.runtime,image]:[ep.runtime]
    }
    story.seasons[node.key][season]=end
    node.expected=Math.max(node.expected||0,end)
    if(!info.sources.some(s=>s.url===url))info.sources.push({title:'TVmaze · '+name+' episodes',url})
    report.changes.push(label+' S'+pad(season)+code+' · '+url)
  }
}

export async function scanEpisodes(data,{fetcher=fetch,now=new Date(),pause=delay,onlyImdb}={}){
  const report={changes:[],review:[],errors:[]}
  const timestamp=+now
  if(!Number.isFinite(timestamp))throw Error('Invalid scan time')
  const refs=new Map()
  for(const pack of data.catalog)for(const node of pack.nodes){
    if(node.type!=='tv'||(onlyImdb&&!onlyImdb.includes(node.imdb)))continue
    if(!refs.has(node.imdb))refs.set(node.imdb,[])
    refs.get(node.imdb).push({pack,node})
  }
  const read=reader(fetcher,pause)
  let failures=0
  for(const [imdb,entries] of refs){
    try{
      const match=await read(link(imdb))
      if(!match){
        report.review.push(imdb+' · no TVmaze match · '+link(imdb))
      }else{
        if(!positive(match.id))throw Error('Invalid TVmaze ID')
        const show=await read(origin+'/shows/'+match.id+'?embed=episodes')
        if(show?.id!==match.id)throw Error('Missing or inconsistent TVmaze record')
        evaluate(data,imdb,entries,show,timestamp,report)
      }
      failures=0
    }catch(error){
      const message=/^(?:TVmaze HTTP \d{3}|(?:Invalid|Missing|Oversized) [A-Za-z ]+)$/.test(error.message)?error.message:'TVmaze request or response failed'
      report.errors.push(imdb+' · '+message+' · '+link(imdb))
      if(++failures>=5){
        report.errors.push('Stopped TVmaze scan after five consecutive failures.')
        break
      }
    }
  }
  return report
}
