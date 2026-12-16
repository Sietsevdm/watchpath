import {createServer} from 'node:http'
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'

const files = new Map(Object.entries({
  '/':['index.html','text/html'], '/style.css':['style.css','text/css'],
  '/app.js':['app.js','text/javascript'], '/catalog.json':['catalog.json','application/json']
}).map(([url,[file,type]])=>[url,[readFileSync(file),type]]))
const ids=new Set(JSON.parse(files.get('/catalog.json')[0]).flatMap(p=>p.nodes.map(n=>p.id+'/'+n.key)))
const path=(process.env.DATA_DIR||'.')+'/progress.json'
const saved=existsSync(path)?JSON.parse(readFileSync(path)):{profiles:[]}
let profiles=Array.isArray(saved)?[{name:'Shared',watched:saved}]:saved.profiles
function save(next){
  writeFileSync(path+'.tmp',JSON.stringify({profiles:next}))
  renameSync(path+'.tmp',path)
  profiles=next
}

createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' https:; frame-ancestors 'none'; base-uri 'none'")
  const send=(code,body='',type='text/plain')=>res.writeHead(code,{'Content-Type':type+'; charset=utf-8'}).end(body)
  if(req.method==='GET' && files.has(req.url)) return send(200,...files.get(req.url))
  const json=value=>send(200,JSON.stringify(value),'application/json')
  if(req.method==='GET' && req.url==='/health')return send(200,'ok')
  if(req.method==='GET' && req.url==='/profiles')return json(profiles.map(p=>p.name))
  if(req.method==='POST' && req.url==='/profiles' && req.headers['x-watchpath']==='1'){
    let name
    try{name=decodeURIComponent(req.headers['x-name']||'').trim().normalize()}catch{return send(400)}
    if(!name||name.length>32||/[\x00-\x1f]/.test(name))return send(400)
    if(profiles.some(p=>p.name.toLowerCase()===name.toLowerCase()))return send(409)
    try{
      save([...profiles,{name,watched:[]}])
      return json(profiles.length-1)
    }catch(error){console.error(error);return send(500)}
  }
  const index=req.headers['x-profile']
  if(!/^\d+$/.test(index)||!profiles[index])return send(400)
  const state=()=>json(profiles[index].watched)
  if(req.method==='GET' && req.url==='/progress') return state()
  const id=req.url.slice(10)
  if(req.url.startsWith('/progress/') && ids.has(id) && ['PUT','DELETE'].includes(req.method) && req.headers['x-watchpath']==='1'){
    const next=new Set(profiles[index].watched)
    if(req.method==='PUT') next.add(id)
    else next.delete(id)
    try{
      save(profiles.map((p,i)=>i===Number(index)?{...p,watched:[...next]}:p))
      return state()
    }catch(error){console.error(error);return send(500)}
  }
  send(404)
}).listen(Number(process.env.PORT||8098),process.env.HOST||'0.0.0.0')
