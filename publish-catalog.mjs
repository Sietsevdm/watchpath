import {readFileSync,writeFileSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {bundledFiles,manifestFor} from './src/catalog-store.mjs'
import {validateCatalog} from './src/validate-catalog.mjs'

const file='data/manifest.json'
const files=bundledFiles()
const data=Object.fromEntries(Object.entries(files).map(([k,v])=>[k,JSON.parse(v)]))
validateCatalog(data)
const previous=JSON.parse(readFileSync(file,'utf8'))
const candidate=manifestFor(files,previous.revision)
if(isDeepStrictEqual(candidate,previous)){
  console.log('Catalog revision '+candidate.revision+' is current.')
}else if(process.argv.includes('--write')){
  candidate.revision++
  writeFileSync(file,JSON.stringify(candidate,null,2)+'\n')
  console.log('Prepared catalog revision '+candidate.revision+'. Commit data files and manifest together.')
}else{
  throw Error('Catalog changes detected. Run node publish-catalog.mjs --write after reviewing the data.')
}
