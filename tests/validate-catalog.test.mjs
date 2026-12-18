import assert from 'node:assert/strict'
import {validateCatalog} from '../src/validate-catalog.mjs'

const source={title:'Viewing guide',url:'https://example.com/guide'}
const review={verified:'2026-03-20',confidence:'approximate',summary:'The events overlap.',sources:[source]}
const data={
  catalog:[{id:'sample',name:'Sample',nodes:[
    {key:'film',title:'Film',type:'movie',year:2022,imdb:'tt1000010',minutes:93,
      introduces:[{name:'Hero',actor:'Taylor'}]},
    {key:'show',title:'Show',type:'tv',year:2023,imdb:'tt1000011',minutes:42,
      seasons:[1],posters:{1:'1/120.jpg'}}
  ],routes:{
    release:{name:'Release',keys:['film','show']},
    chronological:{name:'Story',keys:['show','film'],steps:['show@101-102','film','show@103-199']},
    'story-other':{name:'Alternate',keys:['show','film'],steps:['show@101','film','show@102-103'],
      research:{...review,notes:{'show@101':'Stop after the pilot.'}}}
  }}],
  story:{sample:{font:'bold',dates:{film:'2020',show:'2019–2022'},seasons:{show:{1:3}},
    events:[['show@101-102','film','Crossover']],credits:{'show@1.2':'after'}}},
  episodes:{tt1000011:{'1.1':[42,'1/234'],'1.2':[41],'1.3':[null,null]}},
  cast:{tt1000010:[{actor:'Taylor'}],tt1000011:[{actor:'Morgan'}]},
  portraits:{Taylor:['https://static.tvmaze.com/example.jpg']},
  research:{sample:{...review,notes:{'show@101-102':'Watch the opening episodes first.'}}}
}
assert.equal(validateCatalog(data),data)
const changed=structuredClone(data)
changed.catalog[0].name='Updated name'
changed.catalog[0].nodes[0].year=2021
changed.research.sample.verified=null
assert.equal(validateCatalog(changed,data),changed)

// Additional titles may arrive without any application change.
const expanded=structuredClone(data)
expanded.catalog[0].nodes.push({key:'new-film',title:'Sequel',type:'movie',year:2026,imdb:'tt1000012',minutes:100})
for(const r of Object.values(expanded.catalog[0].routes)){
  r.keys.push('new-film')
  r.steps?.push('new-film')
}
expanded.story.sample.dates['new-film']='2026'
expanded.cast.tt1000012=[{actor:'Alex'}]
assert.equal(validateCatalog(expanded,data),expanded)

// Every case starts with a complete publication and changes one relationship.
function reject(change){
  const copy=structuredClone(data)
  const p=copy.catalog[0]
  change(copy,p,p.routes.chronological,p.routes['story-other'])
  assert.throws(()=>validateCatalog(copy,data),/Invalid catalog/,String(change))
}
reject(d=>d.catalog.push(d.catalog[0]))
reject((d,p)=>p.nodes.push(p.nodes[0]))
reject((d,p)=>p.nodes[0].year='2020')
reject((d,p)=>p.nodes[0].key='__proto__')
reject((d,p)=>p.nodes[1].posters[1]='../../redirect.jpg')
reject((d,p)=>p.nodes[0].links={Plex:'https://example.com'})
reject((d,p)=>p.nodes[0].introduces[0].actor='Unknown')
reject((d,p)=>p.routes.release.keys.pop())
reject((d,p)=>p.routes.release.keys[0]='missing')
reject((d,p)=>p.routes['bad"route']=p.routes.release)
reject((d,p,r)=>r.steps[2]='show@102-199')
reject((d,p,r)=>r.steps[2]='show@104-199')
reject((d,p,r)=>r.steps[1]='film@101')
reject((d,p,r)=>r.steps.unshift('show'))
reject((d,p,r)=>r.keys.reverse())
reject((d,p,r,a)=>a.steps.pop())
reject((d,p,r,a)=>delete a.research)
reject((d,p,r,a)=>a.research.notes['show@105']='Wrong step')
reject(d=>d.story.sample.events[0][0]='absent')
reject(d=>d.story.sample.credits['show@1.9']='mid')
reject(d=>d.story.sample.seasons.show[1]=1000000)
reject(d=>delete d.story.sample.dates.film)
reject(d=>d.episodes.tt1000011['1.1'][1]='../image')
reject(d=>delete d.episodes.tt1000011['1.3'])
reject(d=>delete d.episodes.tt1000011['1.2'])
reject(d=>delete d.cast.tt1000010)
reject(d=>d.portraits.Taylor[0]='https://static.tvmaze.com@other.example.com/1.jpg')
reject(d=>d.research.sample.verified='2026-02-30')
reject(d=>d.research.sample.confidence='unreviewed')
reject(d=>d.research.sample.sources[0].url='javascript:alert(1)')
reject(d=>d.research.sample.sources[0].url='https://example.com/"onclick="bad')
reject(d=>d.research.sample.summary='<script>')
reject(d=>d.research.sample.notes.missing='No matching title')

// The data is internally coherent, but an installed node key cannot become
// another movie because persisted viewer history is indexed by that key.
const replaced=structuredClone(data)
replaced.catalog[0].nodes[0].imdb='tt1000099'
replaced.cast.tt1000099=replaced.cast.tt1000010
delete replaced.cast.tt1000010
validateCatalog(replaced)
assert.throws(()=>validateCatalog(replaced,data),/changed identity/)
assert.throws(()=>validateCatalog(data,{catalog:[{id:'retired'}]}),/removed franchise/)
console.log('Catalog validation, timeline references and identity checks passed')
