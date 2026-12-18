import {appendFileSync,writeFileSync} from 'node:fs'
import {bundledFiles} from '../src/catalog-store.mjs'
import {validateCatalog} from '../src/validate-catalog.mjs'
import {checkAdditions,parseFiles} from './catalog-policy.mjs'
import {scanEpisodes} from './episodes.mjs'
import {scanMovies} from './movies.mjs'

const files=bundledFiles()
const original=parseFiles(files)
validateCatalog(original)
const data=structuredClone(original)
const writing=process.argv.includes('--write')
const only=process.argv.includes('--movies')?'movies':process.argv.includes('--episodes')?'episodes':null
const reports=[]
for(const [name,scan] of [['movies',scanMovies],['episodes',scanEpisodes]]){
  if(only&&only!==name)continue
  console.log('Checking '+name+'…')
  const result=await scan(data)
  reports.push({name,...result})
  if(result.review.length>0)console.log(result.review.length+' findings for chronology research')
}
const count=checkAdditions(original,data,{episodesOnly:true})
const safe=s=>String(s).replace(/[\p{C}\r\n]+/gu,' ').replace(/[\u0060<>]/g,'').slice(0,800)
const lines=['# Watchpath catalog scan','',count+' eligible episode additions. '+(writing?'Publication requires all release checks to pass.':'Dry run. The catalog is unchanged.')]
for(const report of reports){
  lines.push('','## '+report.name)
  for(const [field,label] of [['changes','Eligible updates'],['review','Research queue'],['errors','Unavailable sources']]){
    const entries=report[field]
    if(!entries.length)continue
    lines.push('','### '+label+' ('+entries.length+')','','~~~text',...entries.map(s=>safe(s).replaceAll('~','-')),'~~~')
  }
}
const report=lines.join('\n')+'\n'
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,report)
else console.log(report)
if(process.argv.includes('--report'))writeFileSync('.catalog-scan.json',JSON.stringify(reports,null,2)+'\n')
if(writing&&count){
  for(const key of ['catalog','story','research','episodes']){
    const text=JSON.stringify(data[key],null,key==='episodes'?1:2)+'\n'
    if(text!==files[key])writeFileSync('data/'+key+'.json',text)
  }
}
// Partial outages are visible in the summary, and never generate speculative entries.
if(reports.some(r=>r.errors.length))console.warn('Some sources could not be checked. See the scan summary.')
if(reports.every(r=>r.errors.length&&!r.review.length&&!r.changes.length))throw Error('No research source was available')
