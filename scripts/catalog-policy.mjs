import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {isDeepStrictEqual} from 'node:util'
import {bundledFiles,manifestFor} from '../src/catalog-store.mjs'
import {validateCatalog} from '../src/validate-catalog.mjs'
import {steps} from '../src/timing.mjs'

export function parseFiles(files){
  return Object.fromEntries(Object.entries(files).map(([name,value])=>[name,JSON.parse(value)]))
}

// A scheduled scan is allowed to extend seasons, never to move or drop titles.
// Research can insert a new title between existing anchors in each full order.
export function checkAdditions(before,after,{episodesOnly=false}={}){
  validateCatalog(after,before)
  assert.deepEqual(after.catalog.map(p=>p.id),before.catalog.map(p=>p.id),'Keep the same franchises')
  const eligible=new Set()
  let added=0
  for(const [index,pack] of after.catalog.entries()){
    const prior=before.catalog[index],id=pack.id
    assert.equal(pack.name,prior.name)
    const oldKeys=new Set(prior.nodes.map(n=>n.key))
    const oldRoutes=Object.keys(prior.routes)
    assert.deepEqual(Object.keys(pack.routes),oldRoutes,'Keep existing orders for '+id)
    assert.ok(prior.nodes.every(n=>pack.nodes.some(x=>x.key===n.key)),'Missing entry in '+id)
    for(const key of oldRoutes){
      const r=pack.routes[key],old=prior.routes[key]
      const existing=r.keys.filter(k=>oldKeys.has(k))
      assert.deepEqual(existing,old.keys,'Unexpected change to existing order '+id+'/'+key)
      if(episodesOnly)assert.deepEqual(r,old,'Episode scan cannot edit a watch order')
      if(key.startsWith('story-')){
        assert.deepEqual(steps(r).toSorted(),steps(pack.routes.chronological).toSorted(),'Alternate coverage '+id+'/'+key)
      }
    }
    const research=after.research[id],old=before.research[id]
    for(const n of pack.nodes){
      if(oldKeys.has(n.key))continue
      assert.ok(!episodesOnly,'Unexpected title from the episode scan')
      assert.ok(research.notes[n.key],'Missing placement note for '+n.key)
      assert.ok(research.sources.length>0&&research.verified,'Missing dated research for '+n.key)
      assert.ok(research.sources.some(source=>!old.sources.some(s=>s.url===source.url))||
        research.verified>old.verified,'Record new evidence for '+n.key)
      for(const r of Object.values(pack.routes)){
        if(r.research)assert.ok(r.research.notes[n.key],'Missing alternative placement for '+n.key)
      }
      added++
    }
    if(episodesOnly){
      assert.deepEqual(research.verified,old.verified,'Discovery is not a chronology review')
      assert.deepEqual(research.confidence,old.confidence)
      assert.deepEqual(research.summary,old.summary)
      assert.deepEqual(research.notes,old.notes)
      for(const source of old.sources)assert.ok(research.sources.some(s=>isDeepStrictEqual(s,source)))
      for(const source of research.sources){
        if(!old.sources.some(s=>s.url===source.url))assert.equal(new URL(source.url).hostname.replace(/^www\./,''),'tvmaze.com')
      }
      const strip=p=>({...p,nodes:p.nodes.map(({expected,...fields})=>fields)})
      assert.deepEqual(strip(pack),strip(prior),'Unexpected change to an existing title')
      const {seasons,...fields}=after.story[id],{seasons:oldSeasons,...oldFields}=before.story[id]
      assert.deepEqual(fields,oldFields,'Unexpected change to story information')
      for(const [i,node] of pack.nodes.entries()){
        const previous=prior.nodes[i]
        let expected=previous.expected
        for(const [season,n] of Object.entries(oldSeasons?.[node.key]||{})){
          const last=seasons[node.key][season]
          assert.ok(last>=n)
          if(n===last)continue
          assert.equal(node.seasons.length,1)
          assert.ok(research.sources.some(s=>new URL(s.url).hostname==='www.tvmaze.com'))
          expected=Math.max(expected||0,last)
          for(let ep=n+1;ep<=last;ep++)eligible.add(node.imdb+'/'+season+'.'+ep)
        }
        assert.equal(node.expected,expected)
      }
    }
  }
  for(const [imdb,guide] of Object.entries(before.episodes)){
    for(const [code,row] of Object.entries(guide)){
      // Some old imports included placeholder runtimes for unaired episodes
      // before a season ever had a watchlist entry. Drop only unused placeholders
      // beyond the researched end when adding that season for the first time.
      if(!episodesOnly&&!after.episodes[imdb][code]&&!row[1]){
        const [season,number]=code.split('.').map(Number)
        const covers=n=>n.imdb===imdb&&n.seasons?.includes(season)
        const newlyListed=!before.catalog.some(p=>p.nodes.some(covers))
        if(newlyListed&&after.catalog.some(p=>p.nodes.some(n=>covers(n)&&after.story[p.id].seasons[n.key][season]<number)))continue
      }
      assert.deepEqual(after.episodes[imdb][code],row,'Existing episode changed '+imdb+' '+code)
    }
  }
  for(const [id,rows] of Object.entries(after.episodes)){
    for(const code of Object.keys(rows))if(!before.episodes[id]?.[code]){
      if(episodesOnly)assert.ok(eligible.delete(id+'/'+code),'Episode outside the verified season')
      added++
    }
  }
  if(episodesOnly){
    assert.equal(eligible.size,0,'Missing new episode metadata')
    assert.deepEqual(after.cast,before.cast)
    assert.deepEqual(after.portraits,before.portraits)
  }
  if(!added)assert.deepEqual(after,before,'No new titles or episodes to publish')
  return added
}

export function checkPublication(episodesOnly){
  const files=bundledFiles()
  const atHead=name=>execFileSync('git',['show','HEAD:data/'+name+'.json'],{encoding:'utf8',maxBuffer:5*1024*1024})
  const base=Object.fromEntries(Object.keys(files).map(k=>[k,atHead(k)]))
  const prior=JSON.parse(atHead('manifest'))
  assert.deepEqual(prior,manifestFor(base,prior.revision),'Invalid starting revision')
  const added=checkAdditions(parseFiles(base),parseFiles(files),{episodesOnly})
  const next=JSON.parse(readFileSync('data/manifest.json'))
  assert.deepEqual(next,manifestFor(files,prior.revision+(added?1:0)),'Generate one release manifest for these changes')
  console.log(added+' additions verified against the previous release')
}

if(import.meta.main)checkPublication(process.argv.includes('--episodes-only'))
