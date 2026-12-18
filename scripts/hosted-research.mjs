import assert from 'node:assert/strict'
import {appendFileSync,readFileSync,lstatSync,writeFileSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {bundledFiles} from '../src/catalog-store.mjs'
import {steps} from '../src/timing.mjs'
import {checkAdditions,parseFiles} from './catalog-policy.mjs'

// The runner accepts a small list of insertions, never a patch or a replacement
// dataset. The same schema constrains Codex output and the receiving job.
const text={type:'string'},optional={type:['string','null']},integer={type:'integer'}
const list=items=>({type:'array',items})
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false})
const schema=object({summary:text,additions:list(object({
  franchise:text,key:text,type:{type:'string',enum:['movie','season','extension']},
  imdb:text,title:text,released:text,minutes:integer,group:text,
  season:{type:['integer','null']},
  episodes:list(object({number:integer,released:text,minutes:integer,image:optional})),
  cast:list(text),date:text,track:optional,credits:optional,
  orders:list(object({order:text,after:optional,note:text})),
  note:text,sources:list(object({title:text,url:text,kind:{type:'string',enum:['primary','independent']}}))
}))})

function checkShape(value,rule){
  const type=value===null?'null':Array.isArray(value)?'array':Number.isSafeInteger(value)?'integer':typeof value
  assert.ok([rule.type].flat().includes(type),'Invalid research field type')
  if(rule.enum)assert.ok(rule.enum.includes(value),'Invalid research option')
  if(type==='object'){
    assert.deepEqual(Object.keys(value).sort(),[...rule.required].sort(),'Unexpected or missing research fields')
    for(const key of rule.required)checkShape(value[key],rule.properties[key])
  }
  if(type==='array')for(const item of value)checkShape(item,rule.items)
  if(type==='string')assert.ok(value.trim()&&value.length<=3000&&!/[\p{C}<>]/u.test(value),'Expected short plain text')
}

function released(day,today){
  assert.ok(/^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day))&&
    new Date(day).toISOString().slice(0,10)===day&&day<=today,'Invalid or future release')
}

function evidence(sources){
  const domains=new Set()
  for(const {url} of sources){
    const u=new URL(url)
    assert.ok(/^https:\/\//.test(url)&&!u.username&&!u.password&&!u.port&&!/[\s"'\\]/.test(url)&&
      /^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname)&&!u.hostname.endsWith('.local'),'Expected a public HTTPS source')
    domains.add(u.hostname.replace(/^www\./,''))
  }
  assert.ok(sources.some(s=>s.kind==='primary')||domains.size>=2,'Need a primary source or two independent sources')
}

function cite(info,a,today,note){
  assert.ok(!info.verified||info.verified<=today,'Cannot backdate a review')
  info.verified=today
  for(const {title,url} of a.sources){
    if(!info.sources.some(s=>s.url===url))info.sources.push({title,url})
  }
  if(!Object.hasOwn(info.notes,a.key))info.notes[a.key]=note
}

function insert(pack,a,today){
  const names=new Set(a.orders.map(p=>p.order))
  assert.equal(names.size,a.orders.length,'Duplicate order')
  for(const [id,r] of Object.entries(pack.routes)){
    if(id==='release'||id==='chronological'||r.research)assert.ok(names.has(id),'Missing full order')
  }
  for(const {order,after,note} of a.orders){
    assert.ok(Object.hasOwn(pack.routes,order),'Unknown order')
    const r=pack.routes[order],sequence=steps(r)
    const index=after===null?-1:sequence.indexOf(after)
    assert.ok(after===null||index>=0,'Unknown order anchor')
    sequence.splice(index+1,0,a.key)
    if(r.steps)r.keys=[...new Set(sequence.map(step=>step.split('@')[0]))]
    if(r.research)cite(r.research,a,today,note)
  }
}

function addEpisodes(data,story,node,a,today){
  const season=a.season
  assert.ok(season>=1&&season<=999&&a.episodes.length,'Supply regular, aired episodes')
  const guide=data.episodes[node.imdb]??={}
  const counts=(story.seasons??={})[node.key]??={}
  let last=counts[season]??0
  if(last){
    assert.ok(node.seasons.length===1&&node.seasons[0]===season&&!node.alternate&&!node.lastEpisode&&
      !node.excludeEpisodes&&!node.episodeAliases,'Complex season needs editorial review')
    assert.ok(guide[season+'.'+last],'Missing episode boundary')
  }
  for(const ep of a.episodes){
    released(ep.released,today)
    last++
    assert.ok(ep.released>=a.released&&ep.number===last&&last<=99&&ep.minutes>0,'Expected consecutive aired episodes')
    const code=season+'.'+last
    assert.ok(!Object.hasOwn(guide,code),'Episode already exists')
    guide[code]=ep.image?[ep.minutes,ep.image]:[ep.minutes]
  }
  counts[season]=last
  node.expected=Math.max(node.expected||0,last)
}

export function applyResearch(before,report,today){
  checkShape(report,schema)
  assert.ok(report.additions.length<=5,'Too many additions for one review')
  const data=structuredClone(before)
  for(const a of report.additions){
    const pack=data.catalog.find(p=>p.id===a.franchise)
    assert.ok(pack,'Unknown franchise')
    const story=data.story[pack.id],info=data.research[pack.id]
    const {key,imdb,title,minutes,group}=a
    assert.ok(/^[a-z0-9][a-z0-9-]*$/.test(key)&&!Object.hasOwn(Object.prototype,key)&&/^tt\d+$/.test(imdb),'Invalid identifier')
    released(a.released,today)
    evidence(a.sources)
    const existing=pack.nodes.find(n=>n.key===key)
    if(a.type==='extension'){
      assert.ok(existing?.type==='tv'&&existing.imdb===imdb&&existing.seasons.includes(a.season),'Unknown season')
      assert.ok(!a.orders.length&&!a.cast.length&&a.credits===null,'An extension cannot change existing metadata or order')
      addEpisodes(data,story,existing,a,today)
    }else{
      assert.ok(!existing,'Title key already exists')
      const movie=a.type==='movie'
      const node={key,type:movie?'movie':'tv',imdb,title,year:Number(a.released.slice(0,4)),group,minutes}
      if(movie)assert.ok(a.season===null&&!a.episodes.length,'Movie cannot include episodes')
      else{
        assert.equal(a.episodes[0]?.released,a.released,'Use the season premiere date')
        node.seasons=[a.season]
        addEpisodes(data,story,node,a,today)
      }
      if(!Object.hasOwn(data.cast,imdb)){
        assert.ok(a.cast.length>=3&&a.cast.length<=6&&new Set(a.cast).size===a.cast.length,'Supply three to six cast members')
        data.cast[imdb]=a.cast.map(actor=>({actor}))
      }else assert.ok(!a.cast.length,'Cannot replace existing cast')
      pack.nodes.push(node)
      insert(pack,a,today)
      story.dates[key]=a.date
      if(story.tracks)story.tracks[key]=a.track
      if(a.credits!==null){
        assert.ok(movie&&['mid','after','both','audio'].includes(a.credits),'Unconfirmed credits')
        story.credits??={}
        story.credits[key]=a.credits
      }
    }
    cite(info,a,today,a.note)
  }
  checkAdditions(before,data)
  return data
}

function writeCatalog(before,data){
  for(const [name,value] of Object.entries(data)){
    if(isDeepStrictEqual(before[name],value))continue
    const path='data/'+name+'.json'
    let contents
    if(name==='cast'){
      // Existing cast rows are compact, one IMDb ID per line.
      const added=Object.keys(value).filter(id=>!Object.hasOwn(before.cast,id))
      const lines=added.map(id=>'  '+JSON.stringify(id)+': '+JSON.stringify(value[id]))
      contents=readFileSync(path,'utf8').trimEnd().slice(0,-1).trimEnd()+',\n'+lines.join(',\n')+'\n}\n'
    }else contents=JSON.stringify(value,null,name==='episodes'?1:2)+'\n'
    assert.ok(Buffer.byteLength(contents)<=4*1024*1024,'Data file exceeds the feed limit')
    assert.deepEqual(JSON.parse(contents),value)
    writeFileSync(path,contents)
  }
  if(isDeepStrictEqual(before.catalog,data.catalog))return
  const total=data.catalog.reduce((sum,p)=>sum+p.nodes.length,0)
  const readme=readFileSync('README.md','utf8')
  writeFileSync('README.md',readme.replace(/\d+ catalog entries/,total+' catalog entries'))
  const counts=new Map(data.catalog.map(p=>[p.name,p.nodes.length]))
  const timelines=readFileSync('TIMELINES.md','utf8')
  writeFileSync('TIMELINES.md',timelines.replace(/^\| (.+?) \| \d+ \|/gm,
    (row,name)=>counts.has(name)?'| '+name+' | '+counts.get(name)+' |':row))
}

function run(){
  const path=process.argv[2]
  if(path==='--schema'){
    console.log(JSON.stringify(schema))
    return
  }
  const file=path&&lstatSync(path)
  assert.ok(file&&file.isFile()&&file.size<=65536,'Missing or oversized research output')
  const report=JSON.parse(readFileSync(path,'utf8'))
  const before=parseFiles(bundledFiles())
  const data=applyResearch(before,report,new Date().toISOString().slice(0,10))
  writeCatalog(before,data)
  const lines=[report.summary]
  for(const a of report.additions){
    lines.push('',a.franchise+' / '+a.key+' ('+a.type+')',a.note,...a.sources.map(s=>s.title+' — '+s.url))
  }
  if(process.env.GITHUB_STEP_SUMMARY){
    appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      '# Watchpath research\n\n'+report.additions.length+' proposed updates.\n\n~~~text\n'+
      lines.join('\n').replaceAll('~','-')+'\n~~~\n')
  }
  console.log(report.additions.length+' research proposals validated')
}

if(import.meta.main)run()
