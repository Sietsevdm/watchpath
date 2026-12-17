import {chapters,entry,enrich,steps} from './timing.mjs'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {bases,begin,poll,select,collect,combine,picture} from './providers.mjs'

const files=new Map(Object.entries({
  '/':['index.html','text/html'], '/style.css':['style.css','text/css'],
  '/watchpath.webmanifest':['watchpath.webmanifest','application/manifest+json'],
  '/watchpath-192.png':['watchpath-192.png','image/png'], '/watchpath-512.png':['watchpath-512.png','image/png'],
  '/sw.js':['sw.js','text/javascript'], '/offline.html':['offline.html','text/html'],
  '/atlas.mjs':['atlas.mjs','text/javascript'],
  '/story.json':['story.json','application/json'],
  '/cinzel.woff2':['cinzel.woff2','font/woff2'],
  '/orbitron.woff2':['orbitron.woff2','font/woff2'],
  '/barlowcondensed.woff2':['barlowcondensed.woff2','font/woff2'],
  '/timing.mjs':['timing.mjs','text/javascript'],
  '/title.woff2':['title.woff2','font/woff2'], '/OFL.txt':['OFL.txt','text/plain'],
  '/cast.json':['cast.json','application/json'],
  '/portraits.json':['portraits.json','application/json'],
  '/favicon.svg':['favicon.svg','image/svg+xml'],
  '/plex.svg':['plex.svg','image/svg+xml'], '/silo.webp':['silo.webp','image/webp'],
  '/app.js':['app.js','text/javascript'], '/catalog.json':['catalog.json','application/json']
}).map(([url,[file,type]])=>[url,[readFileSync(file),type]]))
const guide=JSON.parse(readFileSync('episodes.json','utf8'))
const catalog=JSON.parse(files.get('/catalog.json')[0])
const providers=Object.keys(bases).filter(k=>bases[k])
import {session,save,logout,connect,preferences,setPreference,setSections} from './sessions.mjs'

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
    if(n.type!=='movie')sectionKeys.add(key+'episodes')
    if(n.introduces?.length)sectionKeys.add(key+'debuts')
  }
}

// Return only the next unplayed episode per entry for the home carousel.
function summary({watched,counts,links,episodeList,states},failed=[]){
  const episodes={}
  for(const [key,list] of Object.entries(episodeList)){
    episodes[key]=list.find(e=>!e.sources.length)
  }
  return {watched,counts,links,episodes,failed,states}
}
function library(s){
  const data={}
  for(const pack of catalog){
    const results=[]
    for(const [provider,a] of s.accounts){
      const snapshot=a.snapshots?.[pack.id]
      if(snapshot)results.push({provider,machineIdentifier:a.machineIdentifier,...snapshot})
    }
    if(results.length)data[pack.id]=summary(enrich(pack,combine(pack.nodes,results),guide))
  }
  return data
}

async function handle(req,res){
  res.setHeader('Cache-Control','no-store')
  if(req.url!=='/offline.html')res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' https:; frame-ancestors 'none'; base-uri 'none'")
  res.setHeader('Referrer-Policy','no-referrer')
  const send=(code,body='',type='text/plain')=>res.writeHead(code,{'Content-Type':type+'; charset=utf-8'}).end(body)
  const json=value=>send(200,JSON.stringify(value),'application/json')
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
    return json({providers,order:order||'release',hideDone:!!hideDone,hidden:hidden||[],favourites:favourites||[],routes:routes||{},collapsed:collapsed||{},view:view||'map',service:service||null,library:library(s),connected:[...s.accounts.keys()],version:s.version})
  }
  if(req.headers['x-version']!==s.version)return send(401)
  const [,action,name,route]=req.url.split('/')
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
  if(['progress','cached','check'].includes(action)){
    const pack=catalog.find(p=>p.id===name)
    if(!pack||!s.accounts.size)return send(400)
    const failed=[],results=[],stale=[]
    let updated=false
    await Promise.all([...s.accounts].map(async([provider,a])=>{
      a.snapshots??={}
      if(action!=='cached'&&!(a.cache?.until>Date.now()&&a.snapshots[name]?.at===a.cache.until-300000)){
        try{
          a.onRefresh=()=>save(s)
          const job=(a.queue||Promise.resolve()).then(()=>collect(a,pack.nodes))
          a.queue=job.then(()=>{},()=>{})
          const data=await job
          const at=a.cache.until-300000
          if(a.snapshots[name]?.at!==at){
            a.snapshots[name]={...data,at}
            updated=true
          }
        }catch{failed.push(provider)}
      }
      const snapshot=a.snapshots[name]
      if(snapshot){
        results.push({provider,machineIdentifier:a.machineIdentifier,...snapshot})
        if(failed.includes(provider))stale.push({provider,at:snapshot.at})
      }
    }))
    if(updated)save(s)
    const data=enrich(pack,combine(pack.nodes,results),guide)
    if(action==='check')return json({summary:summary(data,failed),available:results.length,failed})
    return json({...data,available:results.length,failed,stale})
  }
  if(!providers.includes(name))return send(400)
  if(action==='disconnect'){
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
