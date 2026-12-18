import {createHash} from 'node:crypto'
import {readFileSync,renameSync,writeFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {validateCatalog} from './validate-catalog.mjs'

// A release can change only these JSON datasets. Paths, origin and code are
// part of the installed app and are never supplied by a downloaded manifest.
const names=['catalog','story','research','episodes','cast','portraits']
const source='https://raw.githubusercontent.com/Sietsevdm/watchpath/main/data/'
const maxFile=4*1024*1024, interval=6*3600000, retry=15*60000
const digest=text=>createHash('sha256').update(text).digest('hex')
const table=fn=>Object.fromEntries(names.map(name=>[name,fn(name)]))
const local=name=>readFileSync(new URL('../data/'+name+'.json',import.meta.url),'utf8').replaceAll('\r\n','\n')
export const bundledFiles=()=>table(local)
export const manifestFor=(files,revision)=>({schema:1,revision,hashes:table(name=>digest(files[name]))})

function verifyManifest(manifest){
  const {revision,hashes,schema}=manifest
  if(schema!==1||!Number.isSafeInteger(revision)||revision<1||!hashes||
    Object.keys(hashes).length!==names.length||names.some(k=>typeof hashes[k]!=='string'||!/^[a-f0-9]{64}$/.test(hashes[k]))){
    throw Error('Invalid catalog manifest')
  }
}
function unpack(manifest,files,previous,prepare){
  verifyManifest(manifest)
  const data=table(name=>{
    if(typeof files[name]!=='string'||Buffer.byteLength(files[name])>maxFile||digest(files[name])!==manifest.hashes[name]){
      throw Error('Catalog checksum or size mismatch for '+name)
    }
    return JSON.parse(files[name])
  })
  validateCatalog(data,previous)
  return {manifest,files,data,prepared:prepare(data)}
}
async function download(fetcher,name,limit){
  const response=await fetcher(source+name+'.json',{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000)})
  if(!response.ok||Number(response.headers.get('content-length'))>limit)throw Error('Catalog download failed')
  const chunks=[]
  let size=0
  for await(const chunk of response.body){
    size+=chunk.length
    if(size>limit)throw Error('Catalog download too large')
    chunks.push(chunk)
  }
  return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))
}

export function createCatalogStore({dir,prepare=()=>{},fetcher=fetch,now=Date.now,automatic=true}){
  const path=join(dir,'catalog-cache.json')
  let current=unpack(JSON.parse(local('manifest')),bundledFiles(),undefined,prepare)
  let updated=null,checked=null,state='idle',pending,timer
  try{
    if(statSync(path).size>maxFile*names.length*2)throw Error('Invalid cache size')
    const cache=JSON.parse(readFileSync(path,'utf8'))
    if(cache.manifest.revision>current.manifest.revision&&cache.manifest.schema===1){
      current=unpack(cache.manifest,cache.files,current.data,prepare)
      if(Number.isSafeInteger(cache.updated))updated=cache.updated
    }
  }catch(e){
    if(e.code!=='ENOENT'){
      state='fallback'
      console.warn('Watchpath could not load the saved catalog. Using the bundled copy.')
    }
  }
  function status(){
    return {revision:current.manifest.revision,automatic,updated,checked,state}
  }
  async function refresh(){
    let problem='offline'
    try{
      const text=await download(fetcher,'manifest',4096)
      problem='invalid'
      const manifest=JSON.parse(text)
      if(Number.isInteger(manifest?.schema)&&manifest.schema>1)return 'incompatible'
      verifyManifest(manifest)
      const installed=current.manifest
      if(manifest.revision<installed.revision)return 'older'
      if(manifest.revision===installed.revision){
        return names.every(n=>manifest.hashes[n]===installed.hashes[n])?'current':'invalid'
      }
      const files={}
      problem='offline'
      await Promise.all(names.map(async name=>{
        files[name]=installed.hashes[name]===manifest.hashes[name]?current.files[name]:await download(fetcher,name,maxFile)
      }))
      problem='invalid'
      const next=unpack(manifest,files,current.data,prepare)
      // Publish only after every file, index and the persistent copy are ready.
      problem='storage'
      const at=now()
      writeFileSync(path+'.tmp',JSON.stringify({manifest,files,updated:at}),{mode:0o600,flush:true})
      renameSync(path+'.tmp',path)
      current=next
      updated=at
      return 'updated'
    }catch{return problem}
  }
  function check(){
    if(pending)return pending
    if(checked!==null&&now()-checked<30000)return Promise.resolve(status())
    pending=refresh().then(result=>{
      state=result
      checked=now()
      return status()
    }).finally(()=>{pending=null})
    return pending
  }
  function schedule(delay=10000){
    if(!automatic)return
    clearTimeout(timer)
    timer=setTimeout(async()=>{
      const result=await check()
      schedule(['offline','invalid','storage'].includes(result.state)?retry:interval)
    },delay)
    timer.unref()
  }
  return {get current(){return current},status,check,schedule}
}
