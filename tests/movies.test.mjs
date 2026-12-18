import assert from 'node:assert/strict'
import {scanMovies} from '../scripts/movies.mjs'

const pack=(id,...ids)=>({id,nodes:ids.map(imdb=>({imdb}))})
const data={catalog:[
  pack('mcu','tt1000001','tt1000002'),pack('xmen','tt1000002'),
  pack('witcher','tt1000003'),pack('dceu','tt1000004')
]}
const before=structuredClone(data)
const now=new Date('2026-03-11T00:00:00Z')
const entity=id=>({value:'http://www.wikidata.org/entity/'+id})
const link=(id,group)=>({known:{value:id},collection:entity(group)})
const groups=[link('tt1000001','Q1'),link('tt1000002','Q1'),link('tt1000002','Q2'),
  link('tt1000003','Q3'),link('tt1000004','Q116545465'),link('tt1000001','Q1 } INVALID')]
const film=(imdb,date,group='Q1',title='Sequel',description='',precision=11)=>({
  collection:entity(group),movie:entity('Q123'),imdb:{value:imdb},title:{value:title},
  groupName:{value:'Film universe'},description:{value:description},
  date:{value:date+'T00:00:00Z'},precision:{value:String(precision)}
})
const films=[
  film('tt2000001','2026-03-10'),film('tt2000001','2026-03-04','Q2'),
  film('tt2000001','2026-01-01','Q1','Sequel','',9),
  film('tt2000002','2025-01-01','Q3','Prequel','',9),
  film('tt1000002','2026-01-01'),film('tt2000003','2026-03-12'),
  film('tt2000004','2024-01-01','Q1','Cartoon','animated film'),
  film('tt2000005','2025-01-01','Q116545465'),film('tt2000006','2023-02-02'),
  film('tt2000007','2025-01-01','Q1','Behind the scenes','Documentary'),
  film('tt2000008','2026-02-31'),film('tt2000009','2026-01-01','Q999'),
  film('tt2012345/extra','2026-01-02')
]
const reply=bindings=>Response.json({results:{bindings}})
let calls=0
const result=await scanMovies(data,{now,fetcher:async(url,request)=>{
  assert.equal(url,'https://query.wikidata.org/sparql')
  assert.equal(request.method,'POST')
  assert.equal(request.redirect,'error')
  assert.deepEqual(Object.keys(request.headers).sort(),['Accept','User-Agent'])
  const q=request.body.get('query')
  if(++calls===1){
    assert.ok(q.includes('"tt1000001"')&&q.includes('wdt:P345'))
    return reply(groups)
  }
  assert.ok(q.includes('wdt:P364 wd:Q1860')&&q.includes('wd:Q202866')&&q.includes('wd:Q93204'))
  assert.ok(!q.includes('INVALID')&&!q.includes('Q116545465'))
  return reply(films)
}})
assert.equal(calls,2)
assert.deepEqual(data,before)
assert.deepEqual(result.errors,[])
assert.deepEqual(result.changes,[])
assert.equal(result.review.length,2)
assert.match(result.review[0],/^mcu · Sequel · Listed 2026-03-04 · tt2000001/)
assert.ok(result.review[0].includes('https://www.wikidata.org/wiki/Q123'))
assert.match(result.review[1],/^witcher · Prequel · Listed 2025 · tt2000002/)

for(const transient of [()=>{throw new DOMException('timeout','TimeoutError')},()=>new Response(null,{status:503})]){
  let count=0
  const report=await scanMovies(data,{now,pause:async()=>{},fetcher:async()=>++count===1?transient():reply([])})
  assert.equal(count,2)
  assert.deepEqual(report,{review:[],changes:[],errors:[]})
}
for(const [failure,expected] of [
  [()=>new Response(null,{status:429}),1],
  [()=>new Response(null,{status:503,headers:{'Retry-After':'60'}}),1],
  [()=>new Response('x'.repeat(4*1024*1024+1)),1],
  [()=>{throw new DOMException('timeout','TimeoutError')},2],
  [()=>{throw Error('offline')},1],
  [()=>Response.json({}),1]
]){
  let count=0
  const report=await scanMovies(data,{now,pause:async()=>{},fetcher:async()=>{count++;return failure()}})
  assert.equal(count,expected)
  assert.equal(report.errors.length,1)
  assert.deepEqual(report.review,[])
  assert.deepEqual(report.changes,[])
}
console.log('Movie discovery, franchise matching, date precision, exclusions and bounded retries passed')
