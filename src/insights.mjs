import {readFileSync} from 'node:fs'

// The browser only needs totals. Count the merged, unsplit library once, even
// for shared movies, episodes with two providers or alternate viewing orders.
export function statistics(catalog,snapshot){
  let complete=0,loaded=0
  const titles=new Map()
  function record(key,play,movie){
    const previous=titles.get(key)
    const seconds=play.done?play.duration:play.elapsed
    if(!previous||(!previous.done&&play.done)||(previous.done===play.done&&seconds>previous.seconds)){
      titles.set(key,{movie,done:play.done,seconds:seconds||0})
    }
  }
  for(const pack of catalog){
    const data=snapshot(pack)
    if(!data)continue
    loaded++
    if(data.watched.length===pack.nodes.length)complete++
    for(const n of pack.nodes){
      if(n.type==='movie')record(n.imdb,data.states[n.key],true)
      else for(const ep of data.episodeList[n.key]||[])record(n.imdb+'/'+ep.id,ep,false)
    }
  }
  let seconds=0,movies=0,remaining=0
  for(const title of titles.values()){
    seconds+=title.seconds
    if(title.movie&&title.done)movies++
    if(!title.movie&&!title.done)remaining++
  }
  return {complete,loaded,total:catalog.length,seconds,movies,remaining}
}

const installed=JSON.parse(readFileSync(new URL('../version.json',import.meta.url))).version
const upstream='https://raw.githubusercontent.com/Sietsevdm/watchpath/main/version.json'
const format=/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/
if(!format.test(installed))throw Error('Use a numeric major.minor.patch in version.json')

let lastCheck,pending
export function releaseStatus(){
  return {installed,...lastCheck}
}
async function readRelease(){
  try{
    const response=await fetch(upstream,{method:'GET',redirect:'error',signal:AbortSignal.timeout(4500)})
    if(!response.ok)throw Error()
    let content=''
    for await(const part of response.body){
      if(content.length+part.length>1024)throw Error()
      content+=Buffer.from(part).toString('utf8')
    }
    const {version}=JSON.parse(content)
    if(typeof version!=='string'||!format.test(version))throw Error()
    const base=installed.split('.').map(Number)
    const delta=version.split('.').map((n,i)=>Number(n)-base[i]).find(n=>n!==0)
    lastCheck={latest:version,update:delta>0,checked:Date.now()}
  }catch{
    lastCheck={failed:true,checked:Date.now()}
  }
  return releaseStatus()
}
// Only an explicit click triggers a check. Share the result across tabs and users.
export function checkRelease(){
  if(lastCheck&&Date.now()-lastCheck.checked<(lastCheck.failed?30000:300000))return releaseStatus()
  return pending??=readRelease().finally(()=>{pending=null})
}
