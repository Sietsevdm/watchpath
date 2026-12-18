import assert from 'node:assert/strict'
import {applyResearch} from '../scripts/hosted-research.mjs'
import {checkAdditions} from '../scripts/catalog-policy.mjs'

const today='2026-01-10'
const before={
  catalog:[{id:'sample',name:'Sample',nodes:[
    {key:'one',type:'movie',title:'One',group:'Sample',year:2013,imdb:'tt1000010',minutes:100},
    {key:'two',type:'tv',title:'Two',group:'Sample',year:2024,imdb:'tt1000020',minutes:60,seasons:[1],expected:1}
  ],routes:{release:{name:'Release',keys:['one','two']},chronological:{name:'Chronological',keys:['two','one']}}}],
  episodes:{tt1000020:{'1.1':[60]}},
  cast:{tt1000010:[{actor:'Amy'},{actor:'Ray'},{actor:'Mia'}],tt1000020:[{actor:'Jan'},{actor:'Eli'},{actor:'Bob'}]},
  portraits:{},story:{sample:{font:'classic',dates:{one:'2001',two:'1981'},seasons:{two:{1:1}}}},
  research:{sample:{verified:'2026-01-02',confidence:'researched',summary:'Two is a prequel.',
    notes:{one:'A later story.',two:'A prequel.'},sources:[{title:'Guide',url:'https://example.org/guide'}]}}
}
const original=structuredClone(before)
const movie={
  franchise:'sample',key:'three',type:'movie',imdb:'tt1000030',title:'Three',released:'2026-01-03',
  group:'Sample',minutes:120,season:null,episodes:[],cast:['Ana','Ben','Cas'],date:'1991',track:null,credits:null,
  orders:[{order:'release',after:'two',note:'Released after the second title.'},
    {order:'chronological',after:'two',note:'Three takes place between Two and One.'}],
  note:'Set in 1991, after Two and before One.',
  sources:[{title:'Studio guide',url:'https://example.org/studio',kind:'primary'}]
}
const first={number:1,minutes:50,released:'2026-01-03',image:null}
const season={...movie,type:'season',key:'two-2',title:'Two (Season 2)',imdb:'tt1000020',
  season:2,episodes:[first],minutes:50,cast:[]}
const extension={...season,type:'extension',key:'two',title:'Two',season:1,minutes:60,date:'1981',orders:[],
  episodes:[{...first,number:2}],note:'Episode two follows the season premiere immediately.'}
const submit=(...additions)=>applyResearch(before,{summary:'Checked the official guide.',additions},today)

assert.deepEqual(submit(),before)
const film=submit(movie)
assert.equal(checkAdditions(before,film),1)
assert.deepEqual(film.catalog[0].routes.release.keys,['one','two','three'])
assert.deepEqual(film.catalog[0].routes.chronological.keys,['two','three','one'])
assert.equal(film.story.sample.dates.three,'1991')
assert.deepEqual(film.cast.tt1000030.map(c=>c.actor),movie.cast)
assert.ok(film.research.sample.sources.some(s=>s.url===movie.sources[0].url))
assert.deepEqual(film.research.sample.sources[0],before.research.sample.sources[0])

const independent=['example.org','example.net'].map(url=>({kind:'independent',title:'Review',url:'https://'+url+'/review'}))
const prequel=submit({...movie,date:'1971',note:'Set before both existing stories.',sources:independent,
  orders:[movie.orders[0],{order:'chronological',after:null,note:'The earliest story begins in 1971.'}]})
assert.deepEqual(prequel.catalog[0].routes.chronological.keys,['three','two','one'])

const next=submit(season)
assert.equal(checkAdditions(before,next),2)
assert.deepEqual(next.story.sample.seasons['two-2'],{2:1})
assert.deepEqual(next.episodes.tt1000020,{'1.1':[60],'2.1':[50]})
assert.deepEqual(next.cast,before.cast)
const extended=submit(extension)
assert.equal(checkAdditions(before,extended),1)
assert.deepEqual(extended.catalog[0].routes,before.catalog[0].routes)
assert.deepEqual(extended.episodes.tt1000020,{'1.1':[60],'1.2':[50]})
assert.equal(extended.story.sample.seasons.two[1],2)
assert.equal(extended.catalog[0].nodes[1].expected,2)
assert.equal(extended.research.sample.notes.two,before.research.sample.notes.two)

assert.throws(()=>submit(movie,movie))
for(const change of [
  {franchise:'unknown'},{key:'one'},{imdb:'tt1000010'},{released:'2026-01-11'},{sources:[]},
  {sources:[{...movie.sources[0],url:'javascript:alert(1)'}]},
  {sources:[independent[0]]},{sources:[independent[0],{...independent[0],url:'https://example.org/other'}]},
  {orders:[movie.orders[0]]},{orders:[movie.orders[0],{...movie.orders[1],after:'missing'}]}
])assert.throws(()=>submit({...movie,...change}),JSON.stringify(change))
for(const row of [first,{...first,number:3},{...first,number:2,released:'2026-01-11'}]){
  assert.throws(()=>submit({...extension,episodes:[row]}))
}
const alternate=structuredClone(before)
const routes=alternate.catalog[0].routes
routes.chronological.steps=['two@101-199','one']
routes['story-other']={name:'Alternate',keys:['one','two'],steps:['one','two@101-199'],
  research:structuredClone(before.research.sample)}
const withAlternate=a=>applyResearch(alternate,{summary:'Checked both orders.',additions:[a]},today)
const split={...movie,orders:[movie.orders[0],{...movie.orders[1],after:'two@101-199'}]}
assert.throws(()=>withAlternate(split),/Missing full order/)
const expanded=withAlternate({...split,orders:[...split.orders,
  {order:'story-other',after:'one',note:'Use a different starting point.'}]})
assert.deepEqual(expanded.catalog[0].routes.chronological.steps,['two@101-199','three','one'])
assert.deepEqual(expanded.catalog[0].routes['story-other'].keys,['one','three','two'])
assert.equal(expanded.catalog[0].routes['story-other'].research.notes.three,'Use a different starting point.')
for(const patch of [{key:'constructor'},{key:'__proto__'},{path:'README.md'},{released:'2025-02-29'},
  {credits:'unconfirmed'},{minutes:-10},{title:'<script>'}]){
  assert.throws(()=>submit({...movie,...patch}))
}
assert.deepEqual(before,original)
console.log('Hosted research passed for movies, new seasons, extensions, evidence and rejected proposals')
