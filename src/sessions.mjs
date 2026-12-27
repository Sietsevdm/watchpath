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
  const accounts=[...s.accounts.values()].map(({provider,headers,tokens,machineIdentifier,snapshots,synced,libraries,viewerId})=>({
    provider,base:bases[provider],headers,machineIdentifier,snapshots,synced,libraries,viewerId,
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
export function preferences(s){
  const file=preferencePath(s)
  if(!file)return {}
  try{
    const text=readFileSync(file,'utf8')
    // Earlier installations stored only the layout as plain text.
    if(text==='map'||text==='grid')return {view:text}
    const {view,service,order,hideDone,hidden,favourites,routes,collapsed}=JSON.parse(text)
    return {view,service,order,hideDone,hidden,favourites,routes,collapsed}
  }catch(e){
    if(e.code==='ENOENT'||e instanceof SyntaxError)return {}
    throw e
  }
}
function writePreferences(s,prefs){
  const file=preferencePath(s)
  if(!file)return false
  writeFileSync(file+'.tmp',JSON.stringify(prefs),{mode:0o600})
  renameSync(file+'.tmp',file)
  return true
}
export function setSections(s,keys,closed){
  const prefs=preferences(s)
  const collapsed={...prefs.collapsed}
  for(const key of keys)collapsed[key]=closed
  return writePreferences(s,{...prefs,collapsed})
}
export function setPreference(s,field,value,pack,route){
  const prefs=preferences(s)
  if(field==='order'&&['chronological','release'].includes(value)){
    return writePreferences(s,{...prefs,order:value,routes:{}})
  }
  if(field==='hideDone'&&['yes','no'].includes(value)){
    return writePreferences(s,{...prefs,hideDone:value==='yes'})
  }
  if(field==='route'&&pack&&Object.hasOwn(pack.routes,route)){
    return writePreferences(s,{...prefs,routes:{...prefs.routes,[pack.id]:route}})
  }
  if((field==='favourite'||field==='unfavourite')&&pack){
    const favourites=new Set(prefs.favourites)
    if(field==='favourite')favourites.add(pack.id)
    else favourites.delete(pack.id)
    return writePreferences(s,{...prefs,favourites:[...favourites]})
  }
  if((field==='hide'||field==='show')&&pack){
    const hidden=new Set(prefs.hidden)
    if(field==='hide')hidden.add(pack.id)
    else hidden.delete(pack.id)
    return writePreferences(s,{...prefs,hidden:[...hidden]})
  }
  if(field==='view'&&!['map','grid'].includes(value))return false
  if(field==='service'&&(!['Plex','Silo'].includes(value)||!bases[value]))return false
  if(field!=='view'&&field!=='service')return false
  return writePreferences(s,{...prefs,[field]:value})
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
  const previous=preferences(s)
  s.accounts.set(a.provider,a)
  if(Object.keys(previous).length&&!Object.keys(preferences(s)).length){
    // Keep each viewer's hidden franchises, favourites and section choices separate.
    writePreferences(s,{...previous,hidden:[],favourites:[],collapsed:{}})
  }
  s.pending=null
  save(s)
  res.setHeader('Set-Cookie','watchpath='+s.key+'; Max-Age='+lifetime+cookieFlags)
}

export function logout(s,res){
  rmSync(filename(s.key),{force:true})
  s.version=randomUUID()
  active.delete(s.key)
  res.setHeader('Set-Cookie','watchpath=; Max-Age=0'+cookieFlags)
}

setInterval(()=>{
  for(const [key,s] of active)if(s.last<Date.now()-3600000||s.until<=Date.now())active.delete(key)
},60000).unref()
function clean(upgrading=false){
  try{
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      if(!entry.isFile())continue
      const {name}=entry
      // Version 2.4 kept a separate encrypted export for each shared account.
      // Retire only those files on startup. Keep sessions and viewer preferences.
      if(upgrading&&/^[a-f0-9]{64}\.review(\.tmp)?$/.test(name)){
        try{rmSync(join(dir,name),{force:true})}
        catch{console.warn('Could not remove a retired progress export. Check the progress volume.')}
        continue
      }
      if(!/^[a-f0-9]{64}\.session(\.tmp)?$/.test(name))continue
      const path=join(dir,name)
      if(statSync(path).mtimeMs<Date.now()-lifetime*1000)rmSync(path,{force:true})
    }
  }catch{console.warn('Session cleanup failed')}
}
clean(true)
setInterval(clean,86400000).unref()
