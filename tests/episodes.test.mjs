import assert from 'node:assert/strict'
import {checkAdditions} from '../scripts/catalog-policy.mjs'
import {scanEpisodes} from '../scripts/episodes.mjs'
import {validateCatalog} from '../src/validate-catalog.mjs'

const now=new Date('2025-01-15T12:00:00Z')
const base='https://api.tvmaze.com'
const imdb='tt1234567'
const lookup=base+'/lookup/shows?imdb='+imdb
const record=base+'/shows/91'
const page='https://www.tvmaze.com/shows/91/series'
const series={key:'show',type:'tv',title:'Series (Season 1)',year:2025,minutes:41,expected:1,seasons:[1],imdb,tvdb:99}
const pack={id:'sample',name:'Sample',nodes:[series,{key:'film',type:'movie',title:'Film',year:2021,minutes:118,imdb:'tt10001'}],
  routes:{release:{name:'Release',keys:['film','show']},chronological:{name:'Chronological',keys:['show','film']}}}
const initial={
  catalog:[pack],
  story:{sample:{font:'bold',dates:{show:'1981',film:'1984'},seasons:{show:{1:1}}}},
  episodes:{[imdb]:{'1.1':[41,'10/1001']}},
  cast:{[imdb]:[{actor:'Alice'}],tt10001:[{actor:'Chris'}]},portraits:{},
  research:{sample:{verified:'2025-01-02',confidence:'researched',summary:'Series starts before Film.',
    sources:[{title:'Guide',url:'https://example.com/guide'}],notes:{show:'Set in 1981.'}}}
}
validateCatalog(initial)
function ep(number,day){
  const airdate='2025-01-'+day.padStart(2,'0')
  return {id:1000+number,season:1,number,type:'regular',name:'Chapter '+number,runtime:40+number,
    airdate,airstamp:airdate+'T11:00:00+00:00',_links:{show:{href:record}},
    image:{medium:'https://static.tvmaze.com/uploads/images/medium_landscape/10/'+(1000+number)+'.jpg'}}
}
const show={id:91,name:'Series',url:page,type:'Scripted',language:'English',externals:{imdb,thetvdb:99},
  _embedded:{episodes:[ep(1,'01'),ep(2,'08'),ep(3,'15'),ep(4,'22')]}}
const redirect=(path=record)=>new Response(null,{status:301,headers:{location:path}})

async function run(data,listing=show,override){
  const calls=[],waits=[]
  const result=await scanEpisodes(data,{
    now,pause:async ms=>waits.push(ms),
    fetcher:async(url,options)=>{
      calls.push(url)
      assert.equal(options.redirect,'manual')
      assert.equal(options.method,'GET')
      assert.ok(options.signal instanceof AbortSignal)
      assert.deepEqual(Object.keys(options.headers).sort(),['Accept','User-Agent'])
      return override?.(url,calls.length)??(url===lookup?redirect():Response.json(listing))
    }
  })
  return {...result,calls,waits}
}

const data=structuredClone(initial)
const result=await run(data)
assert.deepEqual(result.calls,[lookup,record+'?embed=episodes'])
assert.ok(result.waits[0]>0)
assert.deepEqual(result.errors,[])
assert.deepEqual(result.review,[])
assert.equal(result.changes.length,1)
assert.ok(result.changes[0].includes('S01E02–03'))
assert.ok(result.changes[0].includes(page+'/episodes'))
const expected=structuredClone(initial)
expected.episodes[imdb]['1.2']=[42,'10/1002']
expected.episodes[imdb]['1.3']=[43,'10/1003']
expected.catalog[0].nodes[0].expected=3
expected.story.sample.seasons.show[1]=3
expected.research.sample.sources.push({title:'TVmaze · Series episodes',url:page+'/episodes'})
assert.deepEqual(data,expected)
assert.equal(checkAdditions(initial,data,{episodesOnly:true}),2)
validateCatalog(data,initial)
assert.deepEqual((await run(data)).changes,[])
assert.deepEqual(data,expected)

// Subsequent extensions preserve the verified date, all orders, existing
// guide rows and the original source entry. Artwork is never a remote URL.
const later=structuredClone(show)
Object.assign(later._embedded.episodes[3],ep(4,'15'),{image:{medium:'https://other.invalid/image.jpg'}})
assert.equal((await run(data,later)).changes.length,1)
assert.deepEqual(data.episodes[imdb]['1.4'],[44])
assert.deepEqual(data.research,expected.research)
validateCatalog(data,initial)

async function held(edit){
  const d=structuredClone(initial),s=structuredClone(show)
  edit(s,s._embedded.episodes,d,d.catalog[0].nodes[0],d.catalog[0])
  const prior=structuredClone(d)
  const report=await run(d,s)
  assert.deepEqual(d,prior,String(edit))
  assert.deepEqual(report.changes,[])
  assert.equal(report.review.length+report.errors.length>0,true,String(edit))
}

for(const edit of [
  s=>s.externals.imdb='tt0000001',
  s=>s.externals.thetvdb=22,
  s=>s.id=92,
  s=>s.type='Animation',
  s=>s.genres=['Anime'],
  s=>s.url='https://untrusted.invalid/shows/91/series',
  s=>s.language='Japanese',
  s=>delete s.type,
  s=>s.summary='The episodes follow a different anthology each week.',
  s=>delete s._embedded,
  (_,eps)=>eps[1].type='significant_special',
  (_,eps)=>eps[1]._links.show.href=base+'/shows/1000',
  (_,eps)=>eps[1].id=eps[0].id,
  (_,eps)=>eps.splice(1,1),
  (_,eps)=>eps[2].number=2,
  (_,eps)=>eps.reverse(),
  (_,eps)=>eps[1].name='TBA',
  (_,eps)=>eps[2].summary='A crossover between shows.',
  (_,eps)=>eps[1].runtime=null,
  (_,eps)=>eps[1].airstamp=null,
  (_,eps)=>eps[1].airstamp='2025-02-05T00:00:00Z',
  (_,eps)=>eps[1].airdate='2025-02-31',
  (_,eps)=>eps[0].image.medium='https://static.tvmaze.com/uploads/images/medium_landscape/10/1999.jpg',
  (_,eps)=>eps.forEach(e=>e.season=2),
  (_,eps,d)=>delete d.episodes[imdb],
  (_,eps,d)=>d.episodes[imdb]['1.3']=[40],
  (_,eps,d)=>d.story.sample.events=[['show','film','A crossover']],
  (_,eps,d)=>d.story.sample.episodes={show:[[101,101,'1981']]},
  (_,eps,d)=>d.research.sample.verified=null,
  (_,eps,d)=>d.research.sample.confidence='approximate',
  (_,eps,d,n)=>n.excludeEpisodes=['1.2'],
  (_,eps,d,n)=>n.episodeAliases={'1.2':'1.4'},
  (_,eps,d,n)=>n.lastEpisode=1,
  (_,eps,d,n)=>n.alternate={imdb:'tt10002'},
  (_,eps,d,n,p)=>p.routes.chronological.steps=['show@101-199','film'],
  (_,eps,d,n,p)=>p.routes.other={keys:['show','film'],research:{}}
])await held(edit)

const notYet=structuredClone(show)
notYet._embedded.episodes[1]=ep(2,'15')
notYet._embedded.episodes[1].runtime=90
assert.deepEqual((await run(structuredClone(initial),notYet)).changes,[])
const multiple=structuredClone(initial)
multiple.catalog[0].nodes.push({...series,key:'show2',seasons:[2]})
multiple.story.sample.seasons.show2={2:3}
const newer=await run(multiple)
assert.equal(newer.calls.length,2)
assert.ok(newer.review.some(s=>s.includes('season missing')))
assert.equal(newer.changes.length,0)

for(const status of [429,503]){
  const retry=await run(structuredClone(initial),show,(_,i)=>i===1?new Response(null,{status}):null)
  assert.deepEqual(retry.calls,[lookup,lookup,record+'?embed=episodes'])
  assert.ok(retry.waits.some(ms=>ms>=5000))
  assert.equal(retry.changes.length,1)
}
for(const reply of [()=>redirect('https://other.invalid/shows/91'),()=>new Response(null,{status:404}),
    ()=>new Response('bad json'),()=>{throw Error('offline')} ]){
  const d=structuredClone(initial)
  const blocked=await run(d,show,reply)
  assert.deepEqual(blocked.calls,[lookup])
  assert.deepEqual(d,initial)
  assert.equal(blocked.review.length+blocked.errors.length,1)
}
const outage=structuredClone(initial)
outage.catalog[0].nodes=Array.from({length:10},(_,i)=>({...series,imdb:'tt100'+i}))
const partial=await run(outage,show,()=>{throw Error('unreachable')})
assert.equal(partial.calls.length,5)
assert.equal(partial.changes.length,0)
assert.match(partial.errors.at(-1),/Stopped/)
console.log('Passed TVmaze episode discovery, verified season extension, holds, rate limiting, outage and origin checks')
