import assert from 'node:assert/strict'
import {checkAdditions} from '../scripts/catalog-policy.mjs'

const before={
  catalog:[{id:'sample',name:'Sample',nodes:[
    {key:'one',type:'movie',title:'One',year:2013,imdb:'tt1000010',minutes:100},
    {key:'two',type:'tv',title:'Two',year:2024,imdb:'tt1000020',minutes:60,seasons:[1],expected:1}
  ],routes:{release:{name:'Release',keys:['one','two']},chronological:{name:'Chronological',keys:['two','one']}}}],
  episodes:{tt1000020:{'1.1':[60]}},
  cast:{tt1000010:[{actor:'Amy'}],tt1000020:[{actor:'Jan'}]},portraits:{},
  research:{sample:{verified:'2026-01-02',confidence:'researched',summary:'Two is a prequel.',
    notes:{one:'A later story.',two:'A prequel.'},sources:[{title:'Guide',url:'https://example.org/guide'}]}},
  story:{sample:{font:'classic',dates:{one:'2001',two:'1981'},seasons:{two:{1:1}}}}
}
const auto={episodesOnly:true}
assert.equal(checkAdditions(before,structuredClone(before),auto),0)
const next=structuredClone(before)
next.catalog[0].nodes.push({key:'three',type:'movie',title:'Three',year:2026,minutes:120,imdb:'tt1000030'})
next.catalog[0].routes.release.keys.push('three')
next.catalog[0].routes.chronological.keys.splice(1,0,'three')
next.story.sample.dates.three='1991'
next.cast.tt1000030=[{actor:'Anna'}]
assert.throws(()=>checkAdditions(before,next),/placement note/)
next.research.sample.notes.three='Set in 1991, after Two and before One.'
assert.throws(()=>checkAdditions(before,next),/evidence/)
next.research.sample.sources.push({title:'Interview',url:'https://example.org/interview'})
assert.equal(checkAdditions(before,next),1)
assert.throws(()=>checkAdditions(before,next,auto))
next.catalog[0].routes.chronological.keys=['one','three','two']
assert.throws(()=>checkAdditions(before,next),/existing order/)
const extend=structuredClone(before)
extend.catalog[0].nodes[1].expected=2
extend.story.sample.seasons.two[1]=2
extend.episodes.tt1000020['1.2']=[48]
extend.research.sample.sources.push({title:'Episodes',url:'https://www.tvmaze.com/shows/123/example/episodes'})
assert.equal(checkAdditions(before,extend,auto),1)
for(const fn of [
  data=>data.story.sample.dates.two='1982',
  data=>data.episodes.tt1000020['1.1']=[48],
  data=>data.catalog[0].nodes[0].title='Changed',
  data=>data.catalog[0].nodes[1].expected=4,
  data=>data.episodes.tt1000020['2.1']=[30],
  data=>data.research.sample.verified='2026-01-03',
  data=>data.research.sample.sources[1].url='https://example.org/anything'
]){
  const broken=structuredClone(extend)
  fn(broken)
  assert.throws(()=>checkAdditions(before,broken,auto))
}
console.log('Catalog release policy passed for a prequel, aired episodes, evidence and preservation of existing entries')
