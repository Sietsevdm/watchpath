import {chapters,entry,enrich,steps} from './src/timing.mjs'
import {statistics,releaseStatus,checkRelease} from './src/insights.mjs'
import {ratingSources,lookupRatings} from './src/rating-lookup.mjs'
import {createCatalogStore} from './src/catalog-store.mjs'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {bases,begin,poll,select,collect,combine,picture,freshCache} from './src/providers.mjs'
import {createReviewSync} from './src/review-sync.mjs'
const review=createReviewSync()

const files=new Map(Object.entries({
  '/':['public/index.html','text/html'], '/style.css':['public/style.css','text/css'],
  '/watchpath.webmanifest':['public/watchpath.webmanifest','application/manifest+json'],
  '/watchpath-192.png':['public/assets/watchpath-192.png','image/png'], '/watchpath-512.png':['public/assets/watchpath-512.png','image/png'],
  '/sw.js':['src/sw.js','text/javascript'], '/offline.html':['public/offline.html','text/html'],
  '/settings.css':['public/settings.css','text/css'], '/settings.mjs':['src/settings.mjs','text/javascript'],
  '/cards.css':['public/cards.css','text/css'], '/cards.mjs':['src/cards.mjs','text/javascript'],
  '/chapters.css':['public/chapters.css','text/css'], '/navigation.css':['public/navigation.css','text/css'],
  '/navigation.mjs':['src/navigation.mjs','text/javascript'],
  '/atlas.mjs':['src/atlas.mjs','text/javascript'],
  '/interactions.mjs':['src/interactions.mjs','text/javascript'],
  '/contrast.mjs':['src/contrast.mjs','text/javascript'],
  '/scroll.mjs':['src/scroll.mjs','text/javascript'],
  '/research.mjs':['src/research.mjs','text/javascript'], '/research.css':['public/research.css','text/css'],
  '/cinzel.woff2':['public/assets/cinzel.woff2','font/woff2'],
  '/orbitron.woff2':['public/assets/orbitron.woff2','font/woff2'],
  '/barlowcondensed.woff2':['public/assets/barlowcondensed.woff2','font/woff2'],
  '/timing.mjs':['src/timing.mjs','text/javascript'],
  '/title.woff2':['public/assets/title.woff2','font/woff2'], '/OFL.txt':['public/assets/OFL.txt','text/plain'],
  '/favicon.png':['public/assets/favicon.png','image/png'],
  '/apple-touch-icon.png':['public/assets/apple-touch-icon.png','image/png'],
  '/marvel.svg':['public/assets/marvel.svg','image/svg+xml'], '/dc.svg':['public/assets/dc.svg','image/svg+xml'],
  '/wizarding-world.svg':['public/assets/wizarding-world.svg','image/svg+xml'],
  '/indiana-jones.svg':['public/assets/indiana-jones.svg','image/svg+xml'],
  '/kingsman.svg':['public/assets/kingsman.svg','image/svg+xml'],
  '/lotr.svg':['public/assets/lotr.svg','image/svg+xml'], '/monsterverse.png':['public/assets/monsterverse.png','image/png'],
  '/tmdb.svg':['public/assets/tmdb.svg','image/svg+xml'], '/imdb.svg':['public/assets/imdb.svg','image/svg+xml'],
  '/plex.svg':['public/assets/plex.svg','image/svg+xml'], '/silo.webp':['public/assets/silo.webp','image/webp'],
  '/app.js':['src/app.js','text/javascript']
}).map(([url,[file,type]])=>[url,[readFileSync(file),type]]))
// New manifest URLs refresh installed icons while older shortcuts still work.
for(const size of [192,512])files.set('/icons/watchpath-'+size+'.png',files.get('/watchpath-'+size+'.png'))
const providers=Object.keys(bases).filter(k=>bases[k])
import {session,save,logout,connect,preferences,setPreference,setSections} from './src/sessions.mjs'

function prepareCatalog({catalog,story,research,portraits,cast}){
  // The client takes one snapshot. It never mixes two releases during a refresh.
  const client=JSON.stringify({catalog,story,research,portraits,cast})
  // Only accept section IDs that can be built from this catalog.
  const sectionKeys=new Set()
  for(const pack of catalog){
    sectionKeys.add(pack.id+'/queue')
    sectionKeys.add(pack.id+'/branches')
    for(const [order,route] of Object.entries(pack.routes)){
      const rows=steps(route).map(key=>entry(pack,key))
      for(const block of chapters(rows,pack.name))sectionKeys.add(pack.id+'/'+order+'/'+block.key)
    }
    for(const n of pack.nodes){
      const key=pack.id+'/title/'+n.key+'/'
      sectionKeys.add(key+'cast')
      sectionKeys.add(key+'placement')
      if(n.type!=='movie')sectionKeys.add(key+'episodes')
      if(n.introduces?.length)sectionKeys.add(key+'debuts')
    }
  }
  return {sectionKeys,client}
}
const store=createCatalogStore({
  dir:process.env.SESSION_DIR||'.watchpath-sessions',
  automatic:process.env.CATALOG_AUTO_UPDATE!=='false',
  prepare:prepareCatalog
})
store.schedule()

// Return only the next unplayed episode per entry for the home carousel.
function summary({watched,counts,links,episodeList,states},failed=[]){
  const episodes={}
  for(const [key,list] of Object.entries(episodeList)){
    episodes[key]=list.find(e=>!e.sources.length)
  }
  return {watched,counts,links,episodes,failed,states}
}
function snapshot(s,pack,guide){
  const results=[]
  for(const [provider,a] of s.accounts){
    const data=a.snapshots?.[pack.id]
    if(data)results.push({provider,machineIdentifier:a.machineIdentifier,...data})
  }
  if(results.length)return enrich(pack,combine(pack.nodes,results),guide)
}
function library(s,{catalog,episodes:guide},failed=[]){
  const data={}
  for(const pack of catalog){
    const result=snapshot(s,pack,guide)
    if(result)data[pack.id]=summary(result,failed)
  }
  return data
}

function synced(s){
  return Object.fromEntries([...s.accounts].map(([name,a])=>[name,a.synced??null]))
}
// All reads for an account share one queue, including token refreshes. The
// two services can still run concurrently and fail independently.
function enqueue(s,a,task){
  a.onRefresh=()=>save(s)
  const job=(a.queue||Promise.resolve()).then(task)
  a.queue=job.then(()=>{},()=>{})
  return job
}
async function syncAll(s,generation){
  const {catalog}=generation.data
  const {version}=s
  const failures=await Promise.all([...s.accounts].map(async([name,a])=>{
    try{
      await enqueue(s,a,async()=>{
        if(s.version!==version)return
        // Stage a complete generation per provider. A failed series lookup
        // must never replace good snapshots with a half-finished scan.
        a.cache=null
        const cache=await freshCache(a)
        const snapshots={}
        for(const pack of catalog){
          if(s.version!==version)return
          const data=await collect(a,pack.nodes,cache)
          snapshots[pack.id]={...data,at:cache.at,revision:generation.manifest.revision}
        }
        if(s.version!==version||generation!==store.current)return
        a.snapshots=snapshots
        a.cache=cache
        a.libraries=cache.libraries
        a.synced=Date.now()
        review.refreshed(a)
      })
    }catch{return name}
  }))
  if(s.version===version)save(s)
  return failures.filter(Boolean)
}

async function handle(req,res){
  res.setHeader('Cache-Control','no-store')
  if(req.url!=='/offline.html')res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' https:; frame-ancestors 'none'; base-uri 'none'")
  res.setHeader('Referrer-Policy','no-referrer')
  const send=(code,body='',type='text/plain')=>res.writeHead(code,{'Content-Type':type+'; charset=utf-8'}).end(body)
  const json=value=>send(200,JSON.stringify(value),'application/json')
  const generation=store.current
  const {catalog,episodes:guide}=generation.data
  const {sectionKeys,client}=generation.prepared
  res.setHeader('X-Watchpath-Catalog',String(generation.manifest.revision))
  if(req.url.startsWith(review.endpoint))return review.handle(req,catalog,send,json)
  if(req.method==='GET'&&req.url==='/watch-data')return send(200,client,'application/json')
  const dataset=req.url.match(/^\/(catalog|story|cast|research|portraits)\.json$/)
  if(req.method==='GET'&&dataset)return send(200,generation.files[dataset[1]],'application/json')
  if(req.method==='GET'&&(req.url==='/favicon.svg'||req.url==='/favicon.ico')){
    return res.writeHead(302,{Location:'/favicon.png'}).end()
  }
  if(req.method==='GET'&&files.has(req.url))return send(200,...files.get(req.url))
  if(req.method==='GET'&&req.url==='/health')return send(200,'ok')
  const image=req.method==='GET'&&req.url.match(/^\/art\/(Plex|Silo)\/([a-f0-9]{32})$/)
  if(image){
    const a=session(req,res)?.accounts.get(image[1])
    if(!a)return send(401)
    const result=await picture(a,image[2]).catch(()=>null)
    if(!result)return send(404)
    return res.writeHead(200,{'Content-Type':result.type,'X-Content-Type-Options':'nosniff'}).end(result.data)
  }
  if(req.method!=='POST'||req.headers['x-watchpath']!=='1'||req.headers['sec-fetch-site']==='cross-site')return send(403)
  const s=session(req,res)
  if(!s)return send(401)
  if(req.url==='/session'){
    const {view,service,order,hideDone,hidden,favourites,routes,collapsed}=preferences(s)
    return json({providers,ratingSources,order:order||'release',hideDone:!!hideDone,hidden:hidden||[],favourites:favourites||[],routes:routes||{},collapsed:collapsed||{},view:view||'map',service:service||null,library:library(s,generation.data),synced:synced(s),connected:[...s.accounts.keys()],version:s.version})
  }
  if(req.headers['x-version']!==s.version)return send(401)
  const [,action,name,route]=req.url.split('/')
  if(action==='ratings'){
    if(!s.accounts.size)return send(401)
    const pack=catalog.find(p=>p.id===name)
    const node=pack?.nodes.find(n=>n.key===route)
    const parts=req.url.split('/')
    const movie=node?.type==='movie'
    const episodeId=movie?null:parts[4]
    if(!node||parts.length!==(movie?4:5))return send(400)
    // Resolve only catalog movies and actual episodes in this viewer's library.
    // The browser cannot supply external IDs, API endpoints or arbitrary seasons.
    const data=snapshot(s,pack,guide)
    const target=movie?data?.states[route]:data?.episodeList[route]?.find(e=>e.id===episodeId)
    if(!target)return send(400)
    const missing=ratingSources.filter(key=>!target.ratings?.[key])
    const scores=await lookupRatings(node,episodeId,missing)
    if(req.headers['x-version']!==s.version)return send(401)
    return json({...scores,...target.ratings})
  }
  if(action==='collapse'||action==='expand'){
    const keys=req.url.slice(action.length+2).split(',')
    if(!s.accounts.size||keys.some(key=>!sectionKeys.has(key)))return send(400)
    return setSections(s,keys,action==='collapse')?json({ok:true}):send(400)
  }
  if(['view','service','order','hideDone','hide','show','favourite','unfavourite','route'].includes(action)){
    const pack=catalog.find(p=>p.id===name)
    return setPreference(s,action,name,pack,route)?json({[action]:name}):send(400)
  }
  if(action==='logout'){logout(s,res);return json({})}
  if(req.url==='/dashboard'){
    if(!s.accounts.size)return send(401)
    const connections=Object.fromEntries(providers.map(name=>{
      const a=s.accounts.get(name)
      return [name,a?{synced:a.synced??null,libraries:a.libraries??null}:null]
    }))
    return json({connections,review:review.status(s),stats:statistics(catalog,pack=>snapshot(s,pack,guide)),release:releaseStatus(),catalog:store.status()})
  }
  if(req.url==='/catalog-update'){
    if(!s.accounts.size)return send(401)
    const result=await store.check()
    res.setHeader('X-Watchpath-Catalog',String(result.revision))
    return json(result)
  }
  if(req.url==='/updates'){
    if(!s.accounts.size)return send(401)
    return json(await checkRelease())
  }
  if(req.url==='/sync'){
    if(!s.accounts.size)return send(400)
    // A second tab requesting a refresh can join the in-flight scan.
    if(s.manual?.version!==s.version||s.manual.generation!==generation)s.manual={version:s.version,generation,job:syncAll(s,generation)}
    const scan=s.manual
    try{
      const failed=await scan.job
      if(s.version!==scan.version)return send(401)
      return json({library:library(s,generation.data,failed),failed,synced:synced(s)})
    }finally{if(s.manual===scan)delete s.manual}
  }
  if(['progress','cached','check'].includes(action)){
    const pack=catalog.find(p=>p.id===name)
    if(!pack||!s.accounts.size)return send(400)
    const failed=[],results=[],stale=[]
    let updated=false
    await Promise.all([...s.accounts].map(async([provider,a])=>{
      a.snapshots??={}
      if(action!=='cached'){
        try{
          await enqueue(s,a,async()=>{
            if(req.headers['x-version']!==s.version)return
            if(a.cache?.until>Date.now()&&a.snapshots[name]?.at===a.cache.at&&a.snapshots[name].revision===generation.manifest.revision)return
            const data=await collect(a,pack.nodes)
            if(generation!==store.current||req.headers['x-version']!==s.version)return
            a.libraries=a.cache.libraries
            const at=a.cache.at
            a.snapshots[name]={...data,at,revision:generation.manifest.revision}
            review.refreshed(a,name)
            if(catalog.every(p=>a.snapshots[p.id]?.at===at&&a.snapshots[p.id].revision===generation.manifest.revision))a.synced=Date.now()
            updated=true
          })
        }catch{failed.push(provider)}
      }
      const snapshot=a.snapshots[name]
      if(snapshot){
        results.push({provider,machineIdentifier:a.machineIdentifier,...snapshot})
        if(failed.includes(provider))stale.push({provider,at:snapshot.at})
      }
    }))
    if(req.headers['x-version']!==s.version)return send(401)
    if(updated)save(s)
    const data=enrich(pack,combine(pack.nodes,results),guide)
    if(action==='check')return json({summary:summary(data,failed),available:results.length,failed,synced:synced(s)})
    return json({...data,available:results.length,failed,stale,synced:synced(s)})
  }
  if(!providers.includes(name))return send(400)
  if(action==='review'){
    if(!review.enabled)return send(404)
    if(!['enable','disable'].includes(route)||req.url!=='/review/'+name+'/'+route)return send(400)
    if(!review.set(s.accounts.get(name),route==='enable'))return send(403)
    return json({review:review.status(s)})
  }
  if(action==='disconnect'){
    review.set(s.accounts.get(name),false)
    s.accounts.delete(name)
    s.pending=null
    s.version=randomUUID()
    save(s)
    return json({})
  }
  if(s.busy)return send(409)
  s.busy=true
  try{
    if(action==='start'){
      const data=await begin(name)
      s.pending={name,data,until:Date.now()+900000}
      return json(data.public)
    }
    const p=s.pending
    if(!p||p.name!==name||p.until<Date.now())return send(410)
    if(action==='poll'){
      p.account??=await poll(p.data)
      if(!p.account)return json({delay:p.data.public.delay||5})
      if(p.account.choices){
        if(p.account.choices.length>1||p.account.choices[0].has_pin)return json({choices:p.account.choices.map(({name,has_pin})=>({name,has_pin}))})
        await select(p.account,0)
      }
    }else if(action==='select'&&p.account?.choices){
      await select(p.account,Number(req.headers['x-choice']),req.headers['x-pin']||'')
    }else return send(400)
    if(p!==s.pending)return send(409)
    connect(s,p.account,res)
    return json({ok:true})
  }catch{return send(502)}
  finally{s.busy=false}
}
createServer((req,res)=>handle(req,res).catch(()=>{
  console.error('Watchpath request failed. Check session storage permissions.')
  res.writeHead(500).end()
})).listen(Number(process.env.PORT||8098),process.env.HOST||'0.0.0.0')
