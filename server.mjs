import {createServer} from 'node:http'
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'

const files = new Map(Object.entries({
  '/':['index.html','text/html'], '/style.css':['style.css','text/css'],
  '/app.js':['app.js','text/javascript'], '/catalog.json':['catalog.json','application/json']
}).map(([url,[file,type]])=>[url,[readFileSync(file),type]]))
const ids=new Set(JSON.parse(files.get('/catalog.json')[0]).flatMap(p=>p.nodes.map(n=>p.id+'/'+n.key)))
const path=(process.env.DATA_DIR||'.')+'/progress.json'
let watched=new Set(existsSync(path)?JSON.parse(readFileSync(path)):[])

createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' https:; frame-ancestors 'none'; base-uri 'none'")
  const send=(code,body='',type='text/plain')=>res.writeHead(code,{'Content-Type':type+'; charset=utf-8'}).end(body)
  if(req.method==='GET' && files.has(req.url)) return send(200,...files.get(req.url))
  const state=()=>send(200,JSON.stringify([...watched]),'application/json')
  if(req.method==='GET' && req.url==='/progress') return state()
  const id=req.url.slice(10)
  if(req.url.startsWith('/progress/') && ids.has(id) && ['PUT','DELETE'].includes(req.method) && req.headers['x-watchpath']==='1'){
    const next=new Set(watched)
    if(req.method==='PUT') next.add(id)
    else next.delete(id)
    try{
      writeFileSync(path+'.tmp',JSON.stringify([...next]))
      renameSync(path+'.tmp',path)
      watched=next
      return state()
    }catch(error){console.error(error);return send(500)}
  }
  send(404)
}).listen(Number(process.env.PORT||8098),process.env.HOST||'0.0.0.0')
