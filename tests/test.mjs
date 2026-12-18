import {period,credit,timelineRows,diagram,storyList} from '../src/atlas.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {steps,entry,chapters,enrich,remaining,compareOrders,upcoming} from '../src/timing.mjs'
import {collect,combine,mediaRatings} from '../src/providers.mjs'

assert.deepEqual(mediaRatings('Plex',{
  ratingImage:'rottentomatoes://image.rating.ripe',rating:9.1,userRating:2,
  audienceRatingImage:'imdb://image.rating',audienceRating:'7.4',
  Rating:[{value:6.7,image:'themoviedb://image.rating'}]
}),{tmdb:6.7,imdb:7.4})
assert.equal(mediaRatings('Plex',{rating:9,audienceRating:6.4,userRating:7}),undefined)
assert.deepEqual(mediaRatings('Silo',{rating_tmdb:8.4,rating_imdb:7.9}),{tmdb:8.4,imdb:7.9})
assert.deepEqual(mediaRatings('Silo',{ratings:[
  {source:'imdb',score:83},{source:'tmdb',score:10},{source:'rt_critic',score:95}
]}),{imdb:8.3,tmdb:1})
assert.equal(mediaRatings('Silo',{rating_imdb:0,rating_tmdb:'N/A',ratings:[null,{source:'tmdb',score:110}]}),undefined)
const catalog=JSON.parse(readFileSync('data/catalog.json'))
const film=catalog[0].nodes.find(n=>n.type==='movie')
const copies=new Map([[1,{stream:{position:90,ratings:{imdb:7.7}}}],
  [2,{stream:{position:0,ratings:{imdb:7.4,tmdb:7.6}}}]])
const editions=await collect({provider:'Plex',machineIdentifier:'server'},[film],{
  index:new Map([['0imdb://'+film.imdb,copies]])
})
assert.deepEqual(editions.movies[film.key],{position:90,ratings:{imdb:7.7,tmdb:7.6}})
assert.match(editions.links[film.key],/metadata%2F1$/)
assert.deepEqual(copies.get(1).stream.ratings,{imdb:7.7})
const cast=JSON.parse(readFileSync('data/cast.json'))
// Cast and title fields are plain text. Encoded entities display literally after escaping.
for(const data of [catalog,cast])assert.equal(JSON.stringify(data).match(/&(?:apos|amp|quot|lt|gt|#\d+);/g),null)
assert.deepEqual(new Set(Object.keys(cast)),new Set(catalog.flatMap(p=>p.nodes.map(n=>n.imdb))))
for(const [id,actors] of Object.entries(cast)){
  assert(actors.length>=3&&actors.length<=6,id)
  assert(actors.every(c=>c.actor?.trim()&&(!c.photo||c.photo.startsWith('https://static.tvmaze.com/'))),id)
}
const portraits=JSON.parse(readFileSync('data/portraits.json'))
const photoUrl=url=>/^https:\/\/(?:static\.tvmaze\.com|media\.themoviedb\.org|clip\.cafe)\/[^\s]+$/.test(url)
for(const [actor,urls] of Object.entries(portraits)){
  assert(Array.isArray(urls)&&urls.length&&urls.every(photoUrl),actor)
}
const debuts=catalog.flatMap(p=>p.nodes.flatMap(n=>n.introduces||[]))
for(const {actor,name,photo,photoFallback} of debuts){
  assert(photo||portraits[actor]?.length,'Missing debut photo for '+name+' · '+actor)
  if(photo)assert(photoUrl(photo),name)
  if(photoFallback)assert(photo&&photoUrl(photoFallback),name)
}
const twins=debuts.filter(c=>c.actor==='Amandla Stenberg'&&['Osha','Mae'].includes(c.name))
assert.equal(new Set(twins.map(c=>c.photo).filter(Boolean)).size,2)
console.log(debuts.length+' Character Debuts credits have photos')
const guide=JSON.parse(readFileSync('data/episodes.json'))
let split=0,covered=0
for(const p of catalog){
  const {chronological,release}=p.routes
  const keys=p.nodes.map(n=>n.key)
  assert.equal(new Set(keys).size,keys.length,p.name)
  const comparison=compareOrders(p)
  assert.deepEqual(comparison.map(i=>i.node.key),release.keys,p.name)
  assert.deepEqual(comparison.toSorted((a,b)=>a.chronological-b.chronological).map(i=>i.node.key),chronological.keys,p.name)
  assert.deepEqual(comparison.flatMap(i=>i.parts).sort((a,b)=>a.pos-b.pos).map(part=>part.item.key),steps(chronological),p.name)
  assert.deepEqual([...new Set(steps(chronological).map(k=>k.split('@')[0]))],chronological.keys,p.name)
  for(const order of [chronological,release])assert.deepEqual([...order.keys].sort(),[...keys].sort(),p.name)
  assert.notDeepEqual(chronological.keys,release.keys,p.name)
  for(const r of Object.values(p.routes)){
    assert.equal(new Set(r.keys).size,r.keys.length,p.name)
    assert(r.keys.every(k=>keys.includes(k)),p.name)
    const blocks=chapters(steps(r).map(k=>entry(p,k)),p.name)
    assert.equal(new Set(blocks.map(b=>b.key)).size,blocks.length,p.name)
    assert.deepEqual(blocks.flatMap(b=>b.nodes.map(n=>n.key)),steps(r),p.name)
  }
  if(!chronological.steps)continue
  split++
  const parts=steps(chronological).map(k=>entry(p,k))
  for(const part of parts)assert(keys.includes(part.base||part.key),part.key)
  for(const n of p.nodes){
    const ranges=parts.filter(s=>(s.base||s.key)===n.key)
    if(ranges.length===1&&!ranges[0].base)continue
    assert(ranges.length&&ranges.every(r=>r.base&&r.from<=r.to),n.key)
    const numbers=Object.keys(guide[n.imdb]||{}).map(id=>id.split('.').map(Number))
      .filter(([s])=>!n.seasons?.length||n.seasons.includes(s)).map(([s,e])=>s*100+e)
    for(const ep of numbers){
      assert.equal(ranges.filter(r=>ep>=r.from&&ep<=r.to).length,1,n.key+' '+ep)
      covered++
    }
    for(const r of ranges)assert(numbers.some(ep=>ep>=r.from&&ep<=r.to),r.key)
  }
}
console.log(catalog.length+' franchises, '+split+' split timelines, '+covered+' episodes covered exactly once')

const nodes=[{key:'film',type:'movie'},{key:'show',title:'Show',type:'tv',seasons:[1]}]
const order={keys:['film','show'],steps:['show@101','film','show@102-103']}
const pack={nodes,routes:{chronological:order}}
const streams=(position)=>({duration:3600,position})
function result(provider,position,watched){
  const show=[1,2,3].map(e=>['1.'+e,watched===e,e,'Episode '+e,streams(position)])
  return {provider,machineIdentifier:'test',links:{},items:{film:false,show},movies:{film:streams(position)}}
}
const plex=result('Plex',900,1),silo=result('Silo',600,3)
const read=()=>enrich(pack,combine(nodes,[plex,silo]))
const data=read()
assert.deepEqual(data.counts.show,[2,3])
assert.equal(data.states['show@101'].done,true)
assert.equal(data.states['show@102-103'].partial.id,'1.2')
assert.equal(data.states.show.partial.resume,'Plex')
assert.equal(data.states.film.left,2700)
assert.deepEqual(remaining(order.keys,data.states),{time:5400,estimated:false,unknown:false})
assert.deepEqual(remaining(steps(order),data.states),remaining(order.keys,data.states))
silo.items.film=true
plex.items.show[1][1]=true
assert.equal(remaining(order.keys,read().states).time,0)
assert.equal(read().states.film.resume,null)
console.log('Playback positions, cross-service completion and watch time passed')

// The banner owns the first unwatched item. The queue skips completed items,
// including episodes finished on the other provider, and respects split steps.
const storyRows=timelineRows(pack,data)
assert.deepEqual(upcoming(storyRows).map(({n,ep})=>[n.key,ep?.id]),[['show@102-103','1.2']])
const queueRows=Array.from({length:10},(_,i)=>({key:i,episodes:[],seen:i===2}))
assert.deepEqual(upcoming(queueRows).map(({n})=>n.key),[1,3,4,5,6])
assert.deepEqual(upcoming(queueRows.slice(0,1)),[])
assert.deepEqual(upcoming([]),[])
console.log('Order comparison and upcoming episodes passed')

const stories=JSON.parse(readFileSync('data/story.json'))
assert.deepEqual(new Set(Object.keys(stories)),new Set(catalog.map(p=>p.id)))
const shows=new Set(catalog.flatMap(p=>p.nodes.filter(n=>n.type==='tv').map(n=>n.imdb)))
for(const imdb of Object.keys(guide))assert(shows.has(imdb),imdb)
for(const p of catalog){
  const story=stories[p.id]
  for(const field of ['tracks','dates','seasons','episodes']){
    for(const key of Object.keys(story[field]||{}))assert(p.nodes.some(n=>n.key===key),p.id+' '+field+' '+key)
  }
  const data=enrich(p,combine(p.nodes,[]),guide)
  const timeline=timelineRows(p,data)
  const chrono=steps(p.routes.chronological)
  for(const [a,b] of story.events||[]){
    assert(chrono.includes(a)&&chrono.includes(b),p.id+' '+a+' '+b)
  }
  for(const n of timeline){
    assert(period(story,n),n.key)
    if(story.tracks)assert(story.tracks[n.base||n.key],n.key)
  }
  for(const [k,value] of Object.entries(story.credits||{})){
    const [key,ep]=k.split('@')
    const n=p.nodes.find(n=>n.key===key)
    assert(n&&(!ep||guide[n.imdb]?.[ep]),k)
    assert(['none','mid','after','both','audio'].includes(value))
    assert.equal(Boolean(credit(story,n,ep)),value!=='none',k)
  }
  const graph=diagram(story,timeline,'',true)
  assert.equal(graph.match(/data-story=/g)?.length,timeline.length,p.name)
  const html=storyList(story,timeline,'','')
  assert(!html.includes('undefined'),p.id)
  assert(!/No bonus reported|Credits unverified/.test(html),p.id)
  assert.equal(html.match(/class="storyRow"/g)?.length,timeline.length,p.name)
}
assert.equal(period(stories.starwars,{key:'andor'},'2.9'),'2 BBY')
assert.equal(period(stories['walking-dead'],{key:'twd-9'},'9.6'),'c. 2020')
console.log('Story dates, credit references and graph nodes passed for every franchise')

const findNode=(id,key)=>catalog.find(p=>p.id===id).nodes.find(n=>n.key===key)
const cachedShow=async(provider,n,source,ids)=>{
  const cache={
    until:Date.now()+60000,
    index:new Map([['1imdb://'+source.imdb,new Map([['show',{}]])]]),
    shows:new Map([[JSON.stringify(['show',provider==='Plex'?undefined:source.seasons]),
      ids.map(id=>[id,true,'play-'+id,'Title',{}])]])
  }
  return {provider,...await collect({provider,cache},[n])}
}
const prequel=findNode('spartacus','tt1758429-1')
const specials=await cachedShow('Plex',prequel,prequel.alternate,['0.1','0.6','0.7','1.1'])
const standalone=await cachedShow('Silo',prequel,prequel,['1.1','1.2'])
const linked=combine([prequel],[specials,standalone])
assert.deepEqual(linked.episodeList[prequel.key].map(e=>e.id),['1.1','1.2','1.6'])
assert.match(linked.episodeList[prequel.key][0].links.Plex,/play-0\.1$/)
assert.match(linked.episodeList[prequel.key][0].links.Silo,/play-1\.1$/)
const pilot=findNode('inspector-morse','tt2701582-0')
const pilotRows=await cachedShow('Silo',pilot,pilot,['0.1','0.2','1.1'])
assert.deepEqual(pilotRows.items[pilot.key].map(row=>row[0]),['0.1'])
for(const p of catalog){
  for(const n of p.nodes.filter(n=>n.alternate)){
    const [season]=n.alternate.seasons
    const fallback=await cachedShow('Silo',n,n.alternate,[season+'.1',season+'.'+(n.alternate.lastEpisode+1)])
    assert.deepEqual(fallback.items[n.key].map(row=>row[0]),[n.seasons[0]+'.1'],n.title)
  }
}
const shorts=findNode('startrek','short-treks')
const ids=['1.1','1.2','1.3','1.4','2.1','2.2','2.3','2.6']
const recent=await cachedShow('Plex',shorts,shorts,[...ids,'2.4','2.5'])
assert.deepEqual(recent.items[shorts.key].map(row=>row[0]),ids)
const saved={provider:'Silo',links:{},items:{[shorts.key]:[['1.8',true],['1.9',true],['2.4',false],['2.5',false]]}}
const cleaned=combine([shorts],[saved,recent])
assert.deepEqual(cleaned.counts[shorts.key],[8,8])
assert.deepEqual(cleaned.sources[shorts.key],['Plex'])
assert.deepEqual(cleaned.watched,[shorts.key])
const oneSeason=await cachedShow('Silo',shorts,shorts,Array.from({length:10},(_,i)=>'1.'+(i+1)))
assert.deepEqual(oneSeason.items[shorts.key].map(row=>row[0]),ids)
const both=combine([shorts],[oneSeason,recent])
assert.deepEqual(both.counts[shorts.key],[8,8])
assert.match(both.episodeList[shorts.key].at(-1).links.Silo,/play-1\.10$/)
const shortHtml=storyList(stories.startrek,[{...shorts,episodes:[],pos:1}],'','')
assert.doesNotMatch(shortHtml,/S02E0[45]/)
assert.match(shortHtml,/S02E06/)
console.log('Live-action episode filters, saved progress and special numbering passed')
