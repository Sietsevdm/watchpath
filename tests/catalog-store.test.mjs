import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createCatalogStore,bundledFiles,manifestFor} from '../src/catalog-store.mjs'
import {researchGuide,storyOrder} from '../src/research.mjs'
import {steps,entry,compareOrders} from '../src/timing.mjs'

const dir=mkdtempSync(join(tmpdir(),'watchpath-catalog-'))
try{
  const path=join(dir,'catalog-cache.json')
  let time=Date.now(),requests=[],failure=null,files=bundledFiles(),manifest
  const fetcher=async(url,options)=>{
    assert.match(url,/^https:\/\/raw\.githubusercontent\.com\/Sietsevdm\/watchpath\/main\/data\/[a-z]+\.json$/)
    assert.equal(options.method,'GET')
    assert.equal(options.headers,undefined)
    assert.equal(options.redirect,'error')
    const name=url.split('/').pop().split('.')[0]
    requests.push(name)
    if(failure==='offline')throw Error('offline')
    if(failure==='oversize')return new Response(' '.repeat(4097))
    return new Response(name==='manifest'?JSON.stringify(manifest):files[name])
  }
  const opts={dir,now:()=>time,fetcher,prepare:data=>data.research.starwars.summary}
  const store=createCatalogStore(opts)
  const {revision}=store.status()
  const original=store.current
  const {catalog,story,research}=original.data
  const guide=researchGuide(research,story,String,()=>'<svg></svg>')
  for(const p of catalog){
    const base=p.routes.chronological
    assert.equal(storyOrder(p,p.routes.release),base)
    for(const order of Object.values(p.routes).filter(r=>r===base||r.research)){
      const info=order.research||research[p.id]
      assert.equal(storyOrder(p,order),order)
      assert.ok(guide.bar(p,order).includes('Sources'))
      assert.ok(guide.guide(p,order).includes(info.sources[0].url))
      assert.deepEqual(steps(order).toSorted(),steps(base).toSorted())
      assert.deepEqual(compareOrders(p,order).toSorted((a,b)=>a.chronological-b.chronological).map(i=>i.node.key),order.keys)
      for(const key of steps(order)){
        const html=guide.placement(p,order,entry(p,key))
        assert.ok(html.includes('Why here?')&&!html.includes('undefined'),p.id+'/'+key)
      }
    }
  }
  manifest=manifestFor(files,revision)
  assert.equal((await store.check()).state,'current')
  assert.deepEqual(requests,['manifest'])
  const next=async state=>{
    time+=31000
    assert.equal((await store.check()).state,state)
  }
  const update=JSON.parse(files.research)
  update.starwars.summary='A revised editorial note.'
  files={...files,research:JSON.stringify(update)}
  manifest=manifestFor(files,revision+1)
  time+=31000
  const [a,b]=await Promise.all([store.check(),store.check()])
  assert.deepEqual(a,b)
  assert.equal(a.state,'updated')
  assert.equal(a.revision,revision+1)
  assert.equal(store.current.prepared,update.starwars.summary)
  assert.notEqual(store.current,original)
  assert.deepEqual(requests,['manifest','manifest','research'])
  assert.deepEqual(await store.check(),a)
  const saved=store.current,bytes=readFileSync(path)
  assert.deepEqual(createCatalogStore(opts).current.data,saved.data)
  failure='offline'
  await next('offline')
  failure='oversize'
  await next('offline')
  failure=null
  manifest.schema=2
  await next('incompatible')
  manifest=manifestFor(files,revision)
  await next('older')
  manifest=manifestFor(files,revision+2)
  manifest.hashes.story='f'.repeat(64)
  await next('invalid')
  manifest=manifestFor({...files,story:'{}'},revision+1)
  await next('invalid')
  files.story='{}'
  manifest=manifestFor(files,revision+2)
  await next('invalid')
  assert.equal(store.current,saved)
  assert.deepEqual(readFileSync(path),bytes)
  files=bundledFiles()
  manifest=manifestFor(files,revision+3)
  const readonly=createCatalogStore({...opts,dir:join(dir,'no-such-dir'),automatic:false})
  assert.equal(readonly.status().automatic,false)
  assert.equal((await readonly.check()).state,'storage')
  assert.equal(readonly.status().revision,revision)
  writeFileSync(path,'corrupt')
  const fallback=createCatalogStore(opts)
  assert.equal(fallback.status().state,'fallback')
  assert.deepEqual(fallback.current.data,original.data)
  await next('updated')
  assert.equal(store.status().revision,revision+3)
  console.log('Passed catalog activation, coalescing, persistence, rejection, recovery and research render checks')
}finally{
  rmSync(dir,{recursive:true,force:true})
}
