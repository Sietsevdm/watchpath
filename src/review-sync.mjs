// Optional server-to-server progress sharing. This store has no access to
// Watchpath browser sessions. Only an authenticated viewer can opt in.
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
import {existsSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {bases,combine} from './providers.mjs'

const digest=value=>createHash('sha256').update(value).digest()
const mac=(secret,value)=>createHmac('sha256',secret).update(value).digest()
const endpoint='/integrations/re-view/progress'
const limit=512

function identity(a){
  const id=a.viewerId
  if(typeof id!=='string'&&!Number.isSafeInteger(id))return
  if(a.provider==='Plex')return /^[1-9]\d*$/.test(id)?String(id):undefined
  if(a.provider!=='Silo'||!/^\d+$/.test(id))return
  const profile=a.headers?.['X-Profile-Id']
  if(typeof profile!=='string'||!profile||profile==='.'||profile==='..')return
  try{return 'silo:'+id+':'+encodeURIComponent(profile)}catch{return}
}

// A partial sync replaces only the franchise that was actually refreshed.
// Store episode numbers, played flags and the existence of a resume position.
// Never serialize provider IDs, tokens, titles, URLs or resume positions.
function snapshot(data){
  const items=Object.create(null)
  let started=false
  for(const [key,value] of Object.entries(data.items)){
    if(typeof value==='boolean'){
      items[key]=value
      started ||= value||data.movies?.[key]?.position>0
    }else if(Array.isArray(value)){
      const episodes=new Map()
      for(const [id,played,,,stream] of value){
        if(!/^\d+\.\d+$/.test(id))continue
        episodes.set(id,episodes.get(id)||!!played)
        started ||= !!played||stream?.position>0
      }
      if(episodes.size)items[key]=[...episodes]
    }
  }
  return {at:data.at,items,started}
}

export function createReviewSync({
  secret=process.env.WATCHPATH_SYNC_SECRET||'',
  dir=process.env.SESSION_DIR||'.watchpath-sessions',
  servers=bases
}={}){
  secret=secret.trim()
  const enabled=secret.length>=32
  const auth=digest('Bearer '+secret)
  function file(provider,proof){
    if(!enabled||!servers[provider]||!proof)return
    const scope=mac(secret,JSON.stringify([provider,servers[provider],proof])).toString('hex')
    const path=join(dir,scope+'.review')
    const key=mac(secret,'watchpath:storage:v1:'+scope)
    return {
      enabled:()=>existsSync(path),
      revoke:()=>rmSync(path,{force:true}),
      read(){
        if(!existsSync(path))return
        const bytes=readFileSync(path)
        const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
        cipher.setAuthTag(bytes.subarray(12,28))
        return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]))
      },
      write(data){
        const iv=randomBytes(12)
        const cipher=createCipheriv('aes-256-gcm',key,iv)
        const bytes=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()])
        try{
          writeFileSync(path+'.tmp',Buffer.concat([iv,cipher.getAuthTag(),bytes]),{mode:0o600,flush:true})
          renameSync(path+'.tmp',path)
        }finally{rmSync(path+'.tmp',{force:true})}
      }
    }
  }
  function own(a){
    if(!enabled||!a)return
    const viewer=identity(a)
    if(viewer)return file(a.provider,mac(secret,'re-view:v1:'+viewer).toString('hex'))
  }
  function status(s){
    if(!enabled)return
    return Object.fromEntries([...s.accounts].map(([provider,a])=>[provider,own(a)?.enabled()??null]))
  }
  function publish(a,pack,optIn=false){
    const target=own(a)
    if(!target)return false
    const shared=target.read()
    // Re-check the file on every update. An opt-out from another session
    // must also stop work that started before the opt-out.
    if(!shared&&!optIn)return false
    const next=shared||{}
    for(const [id,data] of Object.entries(a.snapshots||{})){
      if(pack&&id!==pack)continue
      if(!data.at||next[id]?.at>data.at)continue
      next[id]=snapshot(data)
    }
    target.write(next)
    return true
  }
  function set(a,share){
    if(share)return publish(a,null,true)
    const target=own(a)
    if(!target)return false
    target.revoke()
    return true
  }
  function refreshed(a,pack){
    try{publish(a,pack)}catch{
      // The local library remains usable even on an export storage failure.
      console.warn('Could not update Re-View progress. Check the progress volume.')
    }
  }
  function progress(request,catalog){
    const providers=[],franchises=[],sessions=[]
    let syncedAt=0
    for(const provider of ['Plex','Silo']){
      const name=provider.toLowerCase()
      const shared=file(provider,request[name])?.read()
      if(!shared||!Object.keys(shared).length)continue
      providers.push(name)
      sessions.push({provider,shared})
      for(const {at} of Object.values(shared))syncedAt=Math.max(syncedAt,at)
    }
    for(const pack of catalog){
      const parts=[]
      for(const {provider,shared} of sessions){
        const data=shared[pack.id]
        if(data)parts.push({provider,items:data.items,started:data.started,links:{}})
      }
      const available=pack.nodes.filter(n=>parts.some(p=>Object.hasOwn(p.items,n.key))).map(n=>n.key)
      if(!available.length)continue
      const {watched,episodeList}=combine(pack.nodes,parts)
      const episodes={}
      for(const [key,list] of Object.entries(episodeList)){
        if(watched.includes(key))continue
        const seen=list.filter(row=>row.sources.length).map(row=>row.id)
        if(seen.length)episodes[key]=seen
      }
      franchises.push({id:pack.id,watched,started:parts.some(p=>p.started),available,episodes})
    }
    return {version:1,providers,syncedAt,franchises}
  }
  async function handle(req,catalog,send,json){
    if(!enabled||req.url!==endpoint)return send(404)
    if(req.method!=='POST')return send(405)
    if(!timingSafeEqual(auth,digest(req.headers.authorization||'')))return send(401)
    if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||''))return send(415)
    if(Number(req.headers['content-length'])>limit)return send(413)
    let size=0,body=''
    for await(const chunk of req){
      if((size+=chunk.length)>limit)return send(413)
      body+=chunk
    }
    let input
    try{input=JSON.parse(body)}catch{return send(400)}
    if(!input||typeof input!=='object'||Array.isArray(input)||!Object.keys(input).length)return send(400)
    for(const [provider,proof] of Object.entries(input)){
      if(!['plex','silo'].includes(provider)||typeof proof!=='string'||!/^[a-f0-9]{64}$/.test(proof))return send(400)
    }
    return json(progress(input,catalog))
  }
  return {endpoint,enabled,status,set,refreshed,handle}
}
