import {createHash,randomUUID} from 'node:crypto'
export const bases={Plex:process.env.PLEX_URL,Silo:process.env.SILO_URL}
for(const [k,v] of Object.entries(bases)){
  if(!v)continue
  const u=new URL(v)
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw Error('Invalid '+k+' URL')
  bases[k]=v.replace(/\/+$/,'')
}
const siloWeb=(process.env.SILO_WEB_URL||bases.Silo||'').replace(/\/+$/,'')
if(siloWeb){
  const u=new URL(siloWeb)
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw Error('Invalid SILO_WEB_URL')
}
function titleLink(a,key){
  if(a.provider==='Plex'){
    const path=encodeURIComponent('/library/metadata/'+key)
    return 'https://app.plex.tv/desktop/#!/server/'+encodeURIComponent(a.machineIdentifier)+'/details?key='+path
  }
  return siloWeb+'/item/'+encodeURIComponent(key)
}
const plex='https://plex.tv/api/v2'
const silo=bases.Silo+'/api/v2'
async function request(url,headers={},body,timeout=20000){
  const res=await fetch(url,{headers:{Accept:'application/json',...headers,...(body?{'Content-Type':'application/json'}:{})},
    method:body===undefined?'GET':'POST',body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(timeout)})
  if(!res.ok)throw Error('Provider HTTP '+res.status)
  return res.json()
}
export async function begin(provider){
  if(provider==='Plex'){
    const client=randomUUID()
    const headers={'X-Plex-Product':'Watchpath','X-Plex-Client-Identifier':client,'X-Plex-Version':'1.0','X-Plex-Platform':'Web'}
    const pin=await request(plex+'/pins?strong=true',headers,null)
    const params=new URLSearchParams({clientID:client,code:pin.code,'context[device][product]':'Watchpath'})
    return {headers,pin,public:{url:'https://app.plex.tv/auth#?'+params,delay:3}}
  }
  const d=await request(silo+'/auth/device/start',{}, {device_name:'Watchpath',device_platform:'Web'})
  const url=new URL(d.verification_uri_complete)
  if(!['https:','http:'].includes(url.protocol))throw Error()
  return {code:d.device_code,public:{url:url.href,code:d.user_code,delay:d.interval}}
}
export async function poll(p){
  if(p.pin){
    const pin=await request(plex+'/pins/'+p.pin.id+'?code='+encodeURIComponent(p.pin.code),p.headers)
    if(!pin.authToken)return null
    const headers={...p.headers,'X-Plex-Token':pin.authToken}
    const {machineIdentifier}= (await request(bases.Plex+'/identity',p.headers)).MediaContainer
    const resources=await request(plex+'/resources?includeHttps=1',headers)
    const server=resources.find(r=>machineIdentifier&&r.clientIdentifier===machineIdentifier)
    if(!server?.accessToken)throw Error('Server unavailable')
    // The global account ID persists across browser sessions. Older servers
    // can still sign in when the account endpoint is temporarily unavailable.
    let viewerId=pin.userId
    if(!viewerId){
      const user=await request(plex+'/user',headers).catch(()=>null)
      viewerId=user?.id
    }
    return {provider:'Plex',machineIdentifier,viewerId,headers:{...p.headers,'X-Plex-Token':server.accessToken}}
  }
  const d=await request(silo+'/auth/device/poll',{}, {device_code:p.code})
  if(d.status==='pending'){p.public.delay=d.poll_after;return null}
  if(d.status!=='approved')throw Error()
  const a={provider:'Silo',tokens:d.tokens}
  // A household can reuse another household's profile ID. Keep the approved
  // Silo account ID with the profile across token refreshes and restarts.
  if(!d.temporary&&!d.profile_id)a.viewerId=d.tokens.user?.id
  const {items}=await request(silo+'/profiles',{Authorization:'Bearer '+d.tokens.access_token})
  if(!items.length)throw Error()
  a.choices=items.map(({name,id,has_pin})=>({name,id,has_pin}))
  return a
}
export async function select(a,index,pin){
  const viewer=a.choices[index]
  if(!viewer)throw Error()
  a.headers={'X-Profile-Id':viewer.id}
  if(viewer.has_pin){
    const v=await request(silo+'/profiles/'+encodeURIComponent(viewer.id)+'/verify-pin',
      {Authorization:'Bearer '+a.tokens.access_token},{pin})
    if(!v.valid||!v.profile_token)throw Error()
    a.headers['X-Profile-Token']=v.profile_token
  }
  delete a.choices
  return a
}
async function read(a,path){
  if(a.provider==='Plex')return (await request(bases.Plex+path,a.headers)).MediaContainer
  const get=()=>request(silo+path,{...a.headers,Authorization:'Bearer '+a.tokens.access_token})
  try{return await get()}catch(e){
    if(e.message!=='Provider HTTP 401')throw e
    const tokens=await request(silo+'/auth/refresh',{}, {refresh_token:a.tokens.refresh_token})
    if(a.viewerId!=null&&tokens.user?.id!=null&&String(tokens.user.id)!==String(a.viewerId))throw Error('Silo account changed')
    a.tokens=tokens
    a.onRefresh?.()
    return get()
  }
}
async function plexPages(a,path,visit){
  for(let offset=0;;){
    const page=await read(a,path+'?includeGuids=1&includeOptionalElements=Rating&X-Plex-Container-Start='+offset+'&X-Plex-Container-Size=200')
    const rows=page.Metadata||[]
    rows.forEach(visit)
    offset+=rows.length
    if(offset>=Number(page.totalSize??page.size))break
    if(!rows.length)throw Error()
  }
}
// Only attributed community ratings belong on the banner. A Plex userRating,
// an unlabelled critic score and a parent series rating are all different data.
export function mediaRatings(provider,item){
  const ratings={}
  function add(name,value,scale=10){
    if(name!=='tmdb'&&name!=='imdb')return
    if(typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value))value=Number(value)
    if(Number.isFinite(value)&&value>0&&value<=scale)ratings[name]=value/(scale/10)
  }
  if(provider==='Plex'){
    function plexScore(image,value){
      const source=typeof image==='string'&&image.split('://')[0]
      add(source==='themoviedb'?'tmdb':source,value)
    }
    plexScore(item.ratingImage,item.rating)
    plexScore(item.audienceRatingImage,item.audienceRating)
    if(Array.isArray(item.Rating)){
      for(const row of item.Rating)plexScore(row?.image,row?.value)
    }
  }else if(provider==='Silo'){
    add('tmdb',item.rating_tmdb)
    add('imdb',item.rating_imdb)
    // Silo v2 uses a 100-point scale for structured episode ratings.
    if(Array.isArray(item.ratings)){
      for(const row of item.ratings)add(row?.source,row?.score,100)
    }
  }
  if(Object.keys(ratings).length)return ratings
}

// Media positions are seconds inside Watchpath. Provider URLs and signed
// artwork stay in the encrypted snapshot, never in the browser response.
function playback(a,item){
  const plex=a.provider==='Plex'
  const state=item.user_data||item
  const duration=Number(plex?item.duration/1000:state.duration_seconds||item.runtime*60)||0
  const position=Number(plex?item.viewOffset/1000:state.position_seconds)||0
  return {duration,ratings:mediaRatings(a.provider,item),position:position>0&&(!duration||position<duration)?position:0,
    at:(plex?Number(item.lastViewedAt)*1000:Date.parse(item.progress_updated_at))||0}
}
function artwork(a,images,path){
  if(!path||typeof path!=='string')return
  let url
  try{url=new URL(path,bases[a.provider]+'/')}catch{return}
  if(url.origin!==new URL(bases[a.provider]).origin||url.username||url.password)return
  if(a.provider==='Plex'&&!/^\/library\/metadata\/\d+\/(thumb|art)(\/\d+)?$/.test(url.pathname))return
  const id=createHash('sha256').update(url.href).digest('hex').slice(0,32)
  images[id]=url.href
  return '/art/'+a.provider+'/'+id
}
export async function picture(a,id){
  const url=Object.values(a.snapshots||{}).map(s=>s.images?.[id]).find(Boolean)
  if(!url||new URL(url).origin!==new URL(bases[a.provider]).origin)return
  const res=await fetch(url,{headers:a.provider==='Plex'?a.headers:{},method:'GET',redirect:'error',signal:AbortSignal.timeout(9000)})
  const type=res.headers.get('content-type')?.split(';')[0]
  if(!res.ok||!['image/jpeg','image/webp','image/png','image/avif'].includes(type))return
  const pieces=[]
  let size=0
  for await(const piece of res.body){
    size+=piece.length
    if(size>10*1024*1024)return
    pieces.push(piece)
  }
  return {type,data:Buffer.concat(pieces)}
}
function mergeStream(item,provider,source){
  if(!source)return
  const {ratings,...stream}=source
  // Keep the first known value per source, independently of resume position.
  if(ratings)item.ratings={...ratings,...item.ratings}
  item.streams??={}
  const existing=item.streams[provider]
  if(!existing||stream.position>existing.position)item.streams[provider]=stream
  if(stream.poster)item.poster ||= stream.poster
  if(stream.still)item.still ||= stream.still
  if(stream.background)item.background ||= stream.background
}
async function library(a){
  const index=new Map()
  let libraries=[]
  function put(tv,ids,key,played,m){
    const record={played,stream:playback(a,m)}
    for(const id of ids){
      if(!/^(imdb|tmdb|tvdb):\/\//.test(id))continue
      const k=Number(tv)+id
      if(!index.has(k))index.set(k,new Map())
      index.get(k).set(key,record)
    }
  }
  if(a.provider==='Plex'){
    const sections=await read(a,'/library/sections')
    for(const dir of sections.Directory||[]){
      if(!['movie','show'].includes(dir.type))continue
      libraries.push(dir.title||(dir.type==='show'?'TV shows':'Movies'))
      await plexPages(a,'/library/sections/'+encodeURIComponent(dir.key)+'/all',m=>{
        put(dir.type==='show',[m.guid,...(m.Guid||[]).map(g=>g.id)],m.ratingKey,m.viewCount>0,m)
      })
    }
  }else{
    let cursor=''
    do{
      const page=await read(a,'/catalog?type=video&limit=200'+(cursor?'&cursor='+encodeURIComponent(cursor):''))
      for(const m of page.items)put(m.type==='series',['imdb://'+m.imdb_id,'tmdb://'+m.tmdb_id,'tvdb://'+m.tvdb_id],m.content_id,m.user_state?.played===true,m)
      const next=page.page?.has_more?page.page.next_cursor:''
      if(page.page?.has_more&&(!next||next===cursor))throw Error()
      cursor=next
    }while(cursor)
    // Only the signed-in viewer's library list. Discovery is optional on older servers.
    try{
      const data=await request(silo+'/user/libraries',{...a.headers,Authorization:'Bearer '+a.tokens.access_token},undefined,3500)
      libraries=data.items.map(item=>item.name)
    }catch{libraries=null}
  }
  return {index,libraries:libraries?.filter(label=>typeof label==='string'&&label.trim())??null}
}
async function episodes(a,id,seasons,seasonLists){
  const rows=[]
  function add(s,n,end,done,key,title,stream){
    if(seasons?.length&&!seasons.includes(s))return
    const span=Number(end||n)-Number(n)+1
    if(!Number.isInteger(span)||span<1||span>500)return
    for(let i=0;i<span;i++){
      const duration=stream.duration/span
      const position=Math.max(0,Math.min(duration||Infinity,stream.position-i*duration))
      // A file spanning multiple episodes has only one metadata record.
      const part={...stream,duration,position}
      if(span>1)delete part.ratings
      rows.push([s+'.'+(Number(n)+i),done,key,title,part])
    }
  }
  if(a.provider==='Plex'){
    await plexPages(a,'/library/metadata/'+encodeURIComponent(id)+'/allLeaves',m=>add(m.parentIndex,m.index,m.indexEnd,m.viewCount>0,m.ratingKey,m.title,{
      ...playback(a,m),poster:m.parentThumb||(m.parentRatingKey?'/library/metadata/'+m.parentRatingKey+'/thumb':null),
      background:m.parentArt,still:m.thumb
    }))
  }else{
    const base='/catalog/series/'+encodeURIComponent(id)+'/seasons'
    // A series can span many separate season entries in the catalog.
    if(!seasonLists.has(id))seasonLists.set(id,await read(a,base))
    const list=seasonLists.get(id)
    for(const {season_number:s,poster_url} of list.items){
      if(seasons?.length?!seasons.includes(s):!s)continue
      const page=await read(a,base+'/'+Number(s)+'/episodes')
      for(const e of page.items)add(s,e.episode_number,e.episode_number_end,e.user_data?.played===true,e.content_id,e.title,{...playback(a,e),poster:poster_url,still:e.still_url})
    }
  }
  return rows
}
function catalogEpisode(n,id){
  const canonical=n.episodeAliases?.[id]||id
  return n.excludeEpisodes?.includes(canonical)?null:canonical
}
export async function freshCache(a){
  const {index,libraries}=await library(a)
  const at=Date.now()
  return {at,until:at+300000,index,libraries,shows:new Map(),seasonLists:new Map()}
}
export async function collect(a,nodes,cache){
  if(!cache){
    if(!a.cache||a.cache.until<=Date.now())a.cache=await freshCache(a)
    cache=a.cache
  }
  const {index,shows,seasonLists}=cache
  const result={},links={},movies={},images={}
  for(const n of nodes){
    const tv=n.type!=='movie'
    // Some libraries file a standalone prequel as specials of the main show.
    const lookup=source=>['imdb','tmdb','tvdb'].filter(k=>source[k])
      .map(k=>index.get(Number(tv)+k+'://'+source[k])).find(Boolean)
    const direct=lookup(n)
    const source=direct?n:n.alternate
    const matches=direct||(source&&lookup(source))
    if(!matches)continue
    if(direct)links[n.key]=titleLink(a,matches.keys().next().value)
    if(!tv){
      const versions=[...matches].sort((a,b)=>b[1].stream.position-a[1].stream.position)
      const played=versions.find(([,m])=>m.played)
      const [key,chosen]=played||versions[0]
      const movie=movies[n.key]={...chosen.stream}
      // Different editions can carry complementary ratings for the same film.
      for(const [,copy] of versions){
        if(copy!==chosen&&copy.stream.ratings)movie.ratings={...copy.stream.ratings,...movie.ratings}
      }
      links[n.key]=titleLink(a,key)
      result[n.key]=Boolean(played)
      continue
    }
    const rows=[]
    for(const key of matches.keys()){
      // Plex returns every season in a single paginated feed.
      const seasons=a.provider==='Plex'?undefined:source.seasons
      const k=JSON.stringify([key,seasons])
      if(!shows.has(k))shows.set(k,await episodes(a,key,seasons,seasonLists))
      for(const row of shows.get(k)){
        const [season,episode]=row[0].split('.').map(Number)
        if(source.seasons?.length?!source.seasons.includes(season):season===0)continue
        if(source.lastEpisode&&(episode<1||episode>source.lastEpisode))continue
        const id=catalogEpisode(n,direct?row[0]:n.seasons[0]+'.'+episode)
        if(!id)continue
        if(!rows.length||row[1])links[n.key]=titleLink(a,key)
        const stream={...row[4]}
        for(const field of ['poster','still','background'])stream[field]=artwork(a,images,stream[field])
        rows.push([id,...row.slice(1,4),stream])
      }
    }
    result[n.key]=rows
  }
  return {items:result,links,movies,images}
}
export function combine(nodes,results){
  const movies={}
  const watched=[],counts={},sources={},links={},episodeList={}
  results.sort((a,b)=>a.provider.localeCompare(b.provider))
  for(const n of nodes){
    links[n.key]=Object.fromEntries(results.filter(r=>r.links[n.key]).map(r=>[r.provider,r.links[n.key]]))
    // A saved snapshot can predate an episode's removal from the catalog.
    const values=results.map(r=>{
      const value=r.items[n.key]
      if(!Array.isArray(value)||(!n.excludeEpisodes&&!n.episodeAliases))return value
      return value.map(([id,...rest])=>[catalogEpisode(n,id),...rest]).filter(([id])=>id)
    })
    const contributors=results.filter((_,i)=>{
      const value=values[i]
      return value===true || (Array.isArray(value)&&value.some(([,played])=>played))
    })
    if(contributors.length)sources[n.key]=contributors.map(r=>r.provider)
    if(n.type==='movie'){
      if(values.includes(true))watched.push(n.key)
      const movie=movies[n.key]={}
      for(const r of results)mergeStream(movie,r.provider,r.movies?.[n.key])
      continue
    }
    const all=new Set(),done=new Set(),episodesById=new Map()
    for(const [i,{provider,machineIdentifier}] of results.entries()){
      for(const [id,played,key,title,stream] of values[i]||[]){
        all.add(id)
        if(played)done.add(id)
        // Previously cached rows may lack their provider ID until refreshed.
        if(!episodesById.has(id))episodesById.set(id,{id,links:{},sources:[]})
        const episode=episodesById.get(id)
        mergeStream(episode,provider,stream)
        if(typeof title==='string'&&title)episode.title ||= title
        if(key!=null&&(played||!episode.links[provider])){
          episode.links[provider]=titleLink({provider,machineIdentifier},key)
        }
        if(played&&!episode.sources.includes(provider))episode.sources.push(provider)
      }
    }
    if(episodesById.size){
      episodeList[n.key]=[...episodesById.values()].sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}))
    }
    if(all.size)counts[n.key]=[done.size,all.size]
    if(all.size&&done.size===all.size&&n.seasons?.every(s=>[...all].some(id=>id.startsWith(s+'.')))!==false)watched.push(n.key)
  }
  return {watched,counts,sources,links,episodeList,movies}
}
