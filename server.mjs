import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {bases,begin,poll,select,collect,combine} from './providers.mjs'

const files=new Map(Object.entries({
  '/':['index.html','text/html'], '/style.css':['style.css','text/css'],
  '/favicon.svg':['favicon.svg','image/svg+xml'],
  '/plex.svg':['plex.svg','image/svg+xml'], '/silo.webp':['silo.webp','image/webp'],
  '/app.js':['app.js','text/javascript'], '/catalog.json':['catalog.json','application/json']
}).map(([url,[file,type]])=>[url,[readFileSync(file),type]]))
const catalog=JSON.parse(files.get('/catalog.json')[0])
const providers=Object.keys(bases).filter(k=>bases[k])
const sessions=new Map()
setInterval(()=>{
  for(const [key,s] of sessions)if(s.until<Date.now())sessions.delete(key)
},60000).unref()

createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' https:; frame-ancestors 'none'; base-uri 'none'")
  res.setHeader('Referrer-Policy','no-referrer')
  const send=(code,body='',type='text/plain')=>res.writeHead(code,{'Content-Type':type+'; charset=utf-8'}).end(body)
  const json=value=>send(200,JSON.stringify(value),'application/json')
  if(req.method==='GET'&&files.has(req.url))return send(200,...files.get(req.url))
  if(req.method==='GET'&&req.url==='/health')return send(200,'ok')
  if(req.method!=='POST'||req.headers['x-watchpath']!=='1'||req.headers['sec-fetch-site']==='cross-site')return send(403)
  let key=req.headers.cookie?.match(/(?:^|; *)watchpath=([a-f0-9-]+)/)?.[1]
  let s=sessions.get(key)
  if(!s||s.until<Date.now()){
    if(req.url!=='/session')return send(401)
    key=randomUUID()
    s={accounts:new Map(),version:randomUUID(),until:Date.now()+86400000}
    sessions.set(key,s)
    res.setHeader('Set-Cookie','watchpath='+key+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400'+(process.env.SECURE_COOKIE==='true'?'; Secure':''))
  }
  if(req.url==='/session')return json({providers,connected:[...s.accounts.keys()],version:s.version})
  if(req.headers['x-version']!==s.version)return send(401)
  const [,action,name]=req.url.split('/')
  if(action==='logout'){sessions.delete(key);return json({})}
  if(action==='progress'){
    const pack=catalog.find(p=>p.id===name)
    if(!pack||!s.accounts.size)return send(400)
    const failed=[],results=[]
    await Promise.all([...s.accounts].map(async([provider,a])=>{
      try{
        const job=(a.queue||Promise.resolve()).then(()=>collect(a,pack.nodes))
        a.queue=job.then(()=>{},()=>{})
        results.push({provider,items:await job})
      }catch{failed.push(provider)}
    }))
    return json({...combine(pack.nodes,results),failed})
  }
  if(!providers.includes(name))return send(400)
  if(action==='disconnect'){
    s.accounts.delete(name)
    s.pending=null
    s.version=randomUUID()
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
    s.accounts.set(name,p.account)
    s.pending=null
    s.version=randomUUID()
    return json({ok:true})
  }catch{return send(502)}
  finally{s.busy=false}
}).listen(Number(process.env.PORT||8098),process.env.HOST||'0.0.0.0')
