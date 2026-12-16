import {randomUUID} from 'node:crypto'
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
async function request(url,headers={},body){
  const res=await fetch(url,{headers:{Accept:'application/json',...headers,...(body?{'Content-Type':'application/json'}:{})},
    method:body===undefined?'GET':'POST',body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(20000)})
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
    a.tokens=await request(silo+'/auth/refresh',{}, {refresh_token:a.tokens.refresh_token})
    a.onRefresh?.()
    return get()
  }
}
async function plexPages(a,path,visit){
  for(let offset=0;;){
    const page=await read(a,path+'?includeGuids=1&X-Plex-Container-Start='+offset+'&X-Plex-Container-Size=200')
    const rows=page.Metadata||[]
    rows.forEach(visit)
    offset+=rows.length
    if(offset>=Number(page.totalSize??page.size))break
    if(!rows.length)throw Error()
  }
}
async function library(a){
  const index=new Map()
  function put(tv,ids,key,played){
    for(const id of ids){
      if(!/^(imdb|tmdb|tvdb):\/\//.test(id))continue
      const k=Number(tv)+id
      if(!index.has(k))index.set(k,new Map())
      index.get(k).set(key,played)
    }
  }
  if(a.provider==='Plex'){
    const sections=await read(a,'/library/sections')
    for(const dir of sections.Directory||[]){
      if(!['movie','show'].includes(dir.type))continue
      await plexPages(a,'/library/sections/'+encodeURIComponent(dir.key)+'/all',m=>{
        put(dir.type==='show',[m.guid,...(m.Guid||[]).map(g=>g.id)],m.ratingKey,m.viewCount>0)
      })
    }
  }else{
    let cursor=''
    do{
      const page=await read(a,'/catalog?type=video&limit=200'+(cursor?'&cursor='+encodeURIComponent(cursor):''))
      for(const m of page.items)put(m.type==='series',['imdb://'+m.imdb_id,'tmdb://'+m.tmdb_id,'tvdb://'+m.tvdb_id],m.content_id,m.user_state?.played===true)
      const next=page.page?.has_more?page.page.next_cursor:''
      if(page.page?.has_more&&(!next||next===cursor))throw Error()
      cursor=next
    }while(cursor)
  }
  return index
}
async function episodes(a,id,seasons){
  const rows=[]
  function add(s,n,end,done,key,title){
    if(seasons?.length&&!seasons.includes(s))return
    for(let i=Number(n);i<=Number(end||n);i++)rows.push([s+'.'+i,done,key,title])
  }
  if(a.provider==='Plex'){
    await plexPages(a,'/library/metadata/'+encodeURIComponent(id)+'/allLeaves',m=>add(m.parentIndex,m.index,m.indexEnd,m.viewCount>0,m.ratingKey,m.title))
  }else{
    const base='/catalog/series/'+encodeURIComponent(id)+'/seasons'
    const list=await read(a,base)
    for(const {season_number:s} of list.items){
      if(seasons?.length?!seasons.includes(s):!s)continue
      const page=await read(a,base+'/'+Number(s)+'/episodes')
      for(const e of page.items)add(s,e.episode_number,e.episode_number_end,e.user_data?.played===true,e.content_id,e.title)
    }
  }
  return rows
}
export async function collect(a,nodes){
  if(!a.cache||a.cache.until<Date.now())a.cache={until:Date.now()+300000,index:await library(a),shows:new Map()}
  const {index,shows}=a.cache
  const result={},links={}
  for(const n of nodes){
    const tv=n.type!=='movie'
    const ids=['imdb://'+n.imdb,'tmdb://'+n.tmdb,...(n.tvdb?['tvdb://'+n.tvdb]:[])]
    const matches=ids.map(id=>index.get(Number(tv)+id)).find(Boolean)
    if(!matches)continue
    const first=matches.keys().next().value
    links[n.key]=titleLink(a,first)
    if(!tv){
      const played=[...matches].find(([,done])=>done)
      if(played)links[n.key]=titleLink(a,played[0])
      result[n.key]=Boolean(played)
      continue
    }
    const rows=[]
    for(const key of matches.keys()){
      // Plex returns every season in a single paginated feed.
      const seasons=a.provider==='Plex'?undefined:n.seasons
      const k=JSON.stringify([key,seasons])
      if(!shows.has(k))shows.set(k,await episodes(a,key,seasons))
      for(const row of shows.get(k)){
        const season=Number(row[0].split('.')[0])
        if(n.seasons?.length?n.seasons.includes(season):season!==0){
          if(!rows.length||row[1])links[n.key]=titleLink(a,key)
          rows.push(row)
        }
      }
    }
    result[n.key]=rows
  }
  return {items:result,links}
}
export function combine(nodes,results,includeEpisodes=true){
  const watched=[],counts={},sources={},links={},episodeList={}
  results.sort((a,b)=>a.provider.localeCompare(b.provider))
  for(const n of nodes){
    links[n.key]=Object.fromEntries(results.filter(r=>r.links[n.key]).map(r=>[r.provider,r.links[n.key]]))
    const values=results.map(r=>r.items[n.key])
    const contributors=results.filter(({items})=>{
      const value=items[n.key]
      return value===true || (Array.isArray(value)&&value.some(([,played])=>played))
    })
    if(contributors.length)sources[n.key]=contributors.map(r=>r.provider)
    if(n.type==='movie'){
      if(values.includes(true))watched.push(n.key)
      continue
    }
    const all=new Set(),done=new Set(),episodesById=new Map()
    for(const {provider,items,machineIdentifier} of results){
      for(const [id,played,key,title] of items[n.key]||[]){
        all.add(id)
        if(played)done.add(id)
        if(!includeEpisodes)continue
        // Previously cached rows may lack their provider ID until refreshed.
        if(!episodesById.has(id))episodesById.set(id,{id,links:{},sources:[]})
        const episode=episodesById.get(id)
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
  return {watched,counts,sources,links,episodeList}
}
