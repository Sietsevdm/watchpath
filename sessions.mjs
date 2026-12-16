import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,readdirSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {bases} from './providers.mjs'

const dir=process.env.SESSION_DIR||'.watchpath-sessions'
mkdirSync(dir,{recursive:true,mode:0o700})
const lifetime=90*86400
const active=new Map()
const cookieFlags='; Path=/; HttpOnly; SameSite=Strict'+(process.env.SECURE_COOKIE==='true'?'; Secure':'')
const filename=key=>join(dir,createHash('sha256').update(key).digest('hex')+'.session')

// The random browser cookie is the decryption key. Only its hash is used on disk.
function restore(key){
  const file=filename(key)
  let bytes
  try{bytes=readFileSync(file)}catch(e){if(e.code==='ENOENT')return;throw e}
  try{
    const cipher=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),bytes.subarray(0,12))
    cipher.setAuthTag(bytes.subarray(12,28))
    const data=JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]))
    const accounts=new Map()
    for(const {base,...a} of data.accounts){
      if(base&&base===bases[a.provider])accounts.set(a.provider,a)
    }
    return {accounts,version:data.version,until:data.until}
  }catch{return undefined}
}

export function save(s){
  if(active.get(s.key)!==s)return
  const path=filename(s.key)
  if(!s.accounts.size){rmSync(path,{force:true});return}
  const accounts=[...s.accounts.values()].map(({provider,headers,tokens,machineIdentifier,snapshots,viewerId})=>({
    provider,base:bases[provider],headers,machineIdentifier,snapshots,viewerId,
    tokens:tokens&&{access_token:tokens.access_token,refresh_token:tokens.refresh_token}
  }))
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',Buffer.from(s.key,'hex'),iv)
  const payload=cipher.update(JSON.stringify({accounts,version:s.version,until:s.until}))
  const tail=cipher.final()
  writeFileSync(path+'.tmp',Buffer.concat([iv,cipher.getAuthTag(),payload,tail]),{mode:0o600,flush:true})
  renameSync(path+'.tmp',path)
}

export function session(req,res){
  let key=req.headers.cookie?.match(/(?:^|; *)watchpath=([a-f0-9]{64})(?:;|$)/)?.[1]
  let s=key&&(active.get(key)||restore(key))
  if(!s||s.until<=Date.now()){
    if(req.url!=='/session')return
    key=randomBytes(32).toString('hex')
    s={accounts:new Map(),version:randomUUID(),until:Date.now()+lifetime*1000}
    res.setHeader('Set-Cookie','watchpath='+key+'; Max-Age='+lifetime+cookieFlags)
  }
  s.key=key
  s.last=Date.now()
  active.set(key,s)
  return s
}

// Scope a combined session to the selected Silo household member. Never
// key preferences by server alone, since a server has multiple viewers.
function preferencePath(s){
  const a=s.accounts.get('Silo')||s.accounts.get('Plex')
  if(!a)return
  const viewer=a.provider==='Silo'?a.headers['X-Profile-Id']:a.viewerId||a.headers['X-Plex-Client-Identifier']
  if(!viewer)return
  const id=JSON.stringify([a.provider,bases[a.provider],String(viewer)])
  return join(dir,createHash('sha256').update(id).digest('hex')+'.view')
}
export function preference(s){
  const file=preferencePath(s)
  if(!file)return
  try{
    const view=readFileSync(file,'utf8')
    if(view==='map'||view==='grid')return view
  }catch(e){if(e.code!=='ENOENT')throw e}
}
export function setPreference(s,view){
  const file=preferencePath(s)
  if(!file||!['map','grid'].includes(view))return false
  writeFileSync(file+'.tmp',view,{mode:0o600})
  renameSync(file+'.tmp',file)
  return true
}

export function connect(s,a,res){
  if(active.get(s.key)!==s)throw Error('Session ended')
  if(!s.accounts.size){
    active.delete(s.key)
    s.key=randomBytes(32).toString('hex')
    active.set(s.key,s)
  }
  s.until=Date.now()+lifetime*1000
  s.version=randomUUID()
  const previous=preference(s)
  s.accounts.set(a.provider,a)
  if(previous&&!preference(s))setPreference(s,previous)
  s.pending=null
  save(s)
  res.setHeader('Set-Cookie','watchpath='+s.key+'; Max-Age='+lifetime+cookieFlags)
}

export function logout(s,res){
  rmSync(filename(s.key),{force:true})
  active.delete(s.key)
  res.setHeader('Set-Cookie','watchpath=; Max-Age=0'+cookieFlags)
}

setInterval(()=>{
  for(const [key,s] of active)if(s.last<Date.now()-3600000||s.until<=Date.now())active.delete(key)
},60000).unref()
function clean(){
  try{
    for(const name of readdirSync(dir)){
      if(!/^[a-f0-9]{64}\.session(\.tmp)?$/.test(name))continue
      const path=join(dir,name)
      if(statSync(path).mtimeMs<Date.now()-lifetime*1000)rmSync(path,{force:true})
    }
  }catch{console.warn('Session cleanup failed')}
}
clean()
setInterval(clean,86400000).unref()
