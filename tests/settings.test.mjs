import assert from 'node:assert/strict'
import {statistics,releaseStatus,checkRelease} from '../src/insights.mjs'

const movie={imdb:'tt1',type:'movie',key:'film'}
const season={imdb:'tt2',type:'tv',key:'show'}
const catalog=[{id:'one',nodes:[movie,season]},{id:'two',nodes:[movie]},{id:'three',nodes:[movie]}]
const snapshots={
  one:{watched:['film'],states:{film:{done:true,duration:5400}},episodeList:{
    show:[{id:'1.1',done:true,duration:900},{id:'1.2',done:false,elapsed:150}],
    'show@101-102':[{id:'1.1',done:true,duration:900},{id:'1.2',done:false,elapsed:150}]
  }},
  two:{watched:['film'],states:{film:{done:true,duration:5400}},episodeList:{}}
}
assert.deepEqual(statistics(catalog,p=>snapshots[p.id]),{
  movies:1,complete:1,remaining:1,seconds:6450,loaded:2,total:3
})

const {installed}=releaseStatus()
assert.match(installed,/^\d+\.\d+\.\d+$/)
const original=globalThis.fetch
try{
  let calls=0
  globalThis.fetch=async (url,options)=>{
    calls++
    assert.equal(url,'https://raw.githubusercontent.com/Sietsevdm/watchpath/main/version.json')
    assert.equal(options.method,'GET')
    assert.equal(options.redirect,'error')
    assert.equal(options.headers,undefined)
    return Response.json({version:'99.0.0'})
  }
  const [a,b]=await Promise.all([checkRelease(),checkRelease()])
  assert.equal(a.update,true)
  assert.deepEqual(a,b)
  assert.deepEqual(await checkRelease(),a)
  assert.equal(calls,1)
  for(const [sample,expected] of [[installed,false],['0.9.9',false],['not a version',undefined]]){
    globalThis.fetch=async ()=>Response.json({version:sample})
    const {checkRelease}=await import('../src/insights.mjs?sample='+encodeURIComponent(sample))
    const result=await checkRelease()
    assert.equal(result.installed,installed)
    assert.equal(result.update,expected)
    assert.equal(!!result.failed,expected===undefined)
  }
  globalThis.fetch=async ()=>{throw Error('offline')}
  const offline=await import('../src/insights.mjs?offline')
  assert.equal((await offline.checkRelease()).failed,true)
}finally{globalThis.fetch=original}
console.log('Viewer statistics, deduplication, version comparison, offline handling and update caching passed')
