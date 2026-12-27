import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createHmac,randomBytes} from 'node:crypto'
import {cpSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Readable} from 'node:stream'
import http from 'node:http'
import {syncBuiltinESMExports} from 'node:module'
import {brotliDecompressSync} from 'node:zlib'

const secret=randomBytes(32).toString('hex')
const proof=id=>createHmac('sha256',secret).update('re-view:v1:'+id).digest('hex')
const plex=proof('42'),silo=proof('silo:7:2')
const endpoint='/integrations/re-view/progress'
const auth={authorization:'Bearer '+secret,'content-type':'application/json'}
const empty={version:1,providers:[],syncedAt:0,franchises:[]}
const servers={Plex:'http://plex.test',Silo:'http://silo.test'}
const originalEnv=process.env
let createReviewSync
try{
  process.env={PLEX_URL:servers.Plex,SILO_URL:servers.Silo}
  createReviewSync=(await import('../src/review-sync.mjs')).createReviewSync
}finally{process.env=originalEnv}
const pack={id:'sample',nodes:[{key:'one',type:'movie'},{key:'two',type:'tv',seasons:[1]}]}
const account=(at=10)=>({provider:'Plex',viewerId:42,snapshots:{sample:{at,
  items:{one:false,two:[['1.1',false,'hidden','Private title',{position:40}]]},
  movies:{one:{position:10}},images:{poster:'private-url'}
}}})
const temp=t=>{
  const dir=mkdtempSync(join(tmpdir(),'watchpath-review-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
function request(body,headers=auth,url=endpoint,method='POST'){
  const chunk=Buffer.from(typeof body==='string'?body:JSON.stringify(body))
  return Object.assign(Readable.from([chunk]),{headers,url,method})
}
function get(sync,...args){
  return sync.handle(request(...args),[pack],status=>status,data=>data)
}

test('sharing is disabled by default and the read endpoint accepts only bounded authenticated lookups',async t=>{
  const dir=temp(t)
  for(const key of ['', ' '+secret.slice(0,31)+' ']){
    const off=createReviewSync({secret:key,servers,dir})
    assert.equal(off.enabled,false)
    assert.equal(off.set(account(),true),false)
    assert.equal(await get(off,{plex}),404)
  }
  const sync=createReviewSync({secret:' '+secret+' ',servers,dir})
  assert.equal(await get(sync,{plex},{...auth,authorization:''}),401)
  assert.equal(await get(sync,{plex},{...auth,authorization:'Bearer '+secret+'x'}),401)
  assert.equal(await get(sync,{plex},auth,endpoint+'?query'),404)
  assert.equal(await get(sync,{plex},auth,endpoint,'GET'),405)
  assert.equal(await get(sync,{plex},{...auth,'content-type':'text/plain'}),415)
  for(const bad of [{},{uid:plex},{plex:'42'},{silo:'silo:7:2'},{silo,token:secret},['x'],null,'{']){
    assert.equal(await get(sync,bad),400)
  }
  assert.equal(await get(sync,'a'.repeat(513)),413)
  assert.deepEqual(await get(sync,{plex}),empty)
})

test('verified owner, profile, server and deployment delimit every encrypted export',async t=>{
  const dir=temp(t)
  const sync=createReviewSync({secret,servers,dir})
  for(const invalid of [{provider:'Silo',headers:{'X-Profile-Id':'default'}},{provider:'Silo',viewerId:'7'},
    {provider:'Plex',headers:{'X-Plex-Client-Identifier':'42'}},{provider:'Plex',viewerId:'viewer'}]){
    assert.equal(sync.set(invalid,true),false)
  }
  const a=account()
  sync.refreshed(a)
  assert.deepEqual(await get(sync,{plex}),empty)
  assert.ok(sync.set(a,true))
  assert.deepEqual(await get(sync,{plex}),{version:1,providers:['plex'],syncedAt:10,
    franchises:[{id:'sample',watched:[],available:['one','two'],episodes:{},started:true}]})
  const [file]=readdirSync(dir)
  assert.match(file,/^[a-f0-9]{64}\.review$/)
  assert.doesNotMatch(readFileSync(join(dir,file),'utf8'),/Private title|private-url|sample|hidden|items|started/)
  const restarted=createReviewSync({secret,servers,dir})
  assert.deepEqual(await get(restarted,{plex}),await get(sync,{plex}))
  assert.deepEqual(await get(restarted,{plex:proof('43')}),empty)
  assert.deepEqual(await get(restarted,{silo:plex}),empty)
  const changed=createReviewSync({secret,servers:{...servers,Plex:'https://other.invalid'},dir})
  assert.deepEqual(await get(changed,{plex}),empty)
  const other=createReviewSync({secret:secret+'x',servers,dir})
  assert.deepEqual(await get(other,{plex},{...auth,authorization:'Bearer '+secret+'x'}),empty)
  const newer=account(20)
  newer.snapshots.sample.items.one=true
  restarted.refreshed(newer,'sample')
  sync.refreshed(a)
  assert.deepEqual((await get(sync,{plex})).franchises[0].watched,['one'])
  const cleared=account(30)
  cleared.snapshots.sample.items={}
  sync.refreshed(cleared,'sample')
  assert.deepEqual((await get(sync,{plex})).franchises,[])
  assert.ok(restarted.set(a,false))
  sync.refreshed(a)
  assert.deepEqual(await get(sync,{plex}),empty)
  assert.deepEqual(readdirSync(dir),[])
  const profile={...a,provider:'Silo',viewerId:'7',headers:{'X-Profile-Id':'a/b é'}}
  assert.ok(sync.set(profile,true))
  const key=proof('silo:7:'+encodeURIComponent('a/b é'))
  assert.deepEqual((await get(sync,{silo:key})).providers,['silo'])
  assert.deepEqual(await get(sync,{silo:proof('silo:8:'+encodeURIComponent('a/b é'))}),empty)
  assert.deepEqual(await get(sync,{silo:proof('silo:7:a/b é')}),empty)
})

test('both generated stacks package the opt-in code and the same release',()=>{
  let original
  for(const file of ['portainer.yml','portainer-proxy.yml']){
    const stack=readFileSync(file,'utf8')
    assert.ok(stack.includes('WATCHPATH_SYNC_SECRET: "${WATCHPATH_SYNC_SECRET:-}"'))
    const command=JSON.parse(stack.split('command: ')[1].split('\n')[0])
    const encoded=command.slice(3).join('')
    assert.ok(!original||encoded===original)
    original=encoded
    const files=JSON.parse(brotliDecompressSync(Buffer.from(encoded,'base64')))
    for(const source of ['server.mjs','version.json','src/review-sync.mjs','src/providers.mjs','src/settings.mjs','public/index.html','public/settings.css']){
      assert.equal(files[source],readFileSync(source,'utf8').replaceAll('\r\n','\n'),source)
    }
  }
})

// Drive the real HTTP handler without opening a socket. Provider calls go
// exclusively to the fixture and all session files live in a temporary directory.
test('viewer approval, full and partial sync, merged series, revocation and legacy sessions',async t=>{
  const cwd=process.cwd(),env=process.env,fetch=globalThis.fetch
  t.after(()=>{
    process.chdir(cwd)
    process.env=env
    globalThis.fetch=fetch
  })
  const dir=temp(t)
  cpSync('data',join(dir,'data'),{recursive:true})
  cpSync('src',join(dir,'src'),{recursive:true})
  cpSync('public',join(dir,'public'),{recursive:true})
  process.chdir(dir)
  process.env={PLEX_URL:servers.Plex,SILO_URL:servers.Silo,CATALOG_AUTO_UPDATE:'false',WATCHPATH_SYNC_SECRET:secret}
  await import('./mock.cjs')
  let handler
  const mock=t.mock.method(http,'createServer',fn=>{handler=fn;return {listen(){}}})
  syncBuiltinESMExports()
  try{await import('../server.mjs')}finally{mock.mock.restore();syncBuiltinESMExports()}
  async function send(req,status=200){
    const headers={}
    let code,body
    const response={
      setHeader(k,v){headers[k]=v},
      writeHead(c){code=c;return this},
      end(v){body=v}
    }
    await handler(req,response)
    assert.equal(code,status,req.url)
    return {data:body&&JSON.parse(body),cookie:headers['Set-Cookie']?.split(';')[0]}
  }
  async function lookup(params){
    const {data,cookie}=await send(request(params))
    assert.equal(cookie,undefined)
    assert.deepEqual(Object.keys(data).sort(),['franchises','providers','syncedAt','version'])
    for(const f of data.franchises)assert.deepEqual(Object.keys(f).sort(),['available','episodes','id','started','watched'])
    assert.doesNotMatch(JSON.stringify(data),/silo-secret|server-token|https?:|private|poster|episodeList|tokens|profile|title|links|position/i)
    return data
  }
  function browser(){
    let cookie='',version=''
    async function post(url,status,extra){
      const result=await send(request('',{cookie,'x-version':version,'x-watchpath':'1',...extra},'/'+url),status)
      if(result.cookie)cookie=result.cookie
      if(result.data?.version)version=result.data.version
      return result.data
    }
    async function login(provider){
      await post('session')
      await post('start/'+provider)
      await post('poll/'+provider)
      if(provider==='Silo')await post('select/Silo',200,{'x-choice':'1','x-pin':'1234'})
      await post('session')
    }
    return {post,login,get cookie(){return cookie}}
  }
  const first=browser()
  await first.login('Plex')
  await first.login('Silo')
  assert.deepEqual((await first.post('dashboard')).review,{Plex:false,Silo:false})
  await first.post('progress/mcu')
  assert.deepEqual(await lookup({plex,silo}),empty)
  await first.post('review/Plex/enable')
  const partial=await lookup({plex,silo})
  assert.deepEqual(partial.providers,['plex'])
  assert.deepEqual(partial.franchises[0].episodes.wandavision,['1.1'])
  await first.post('review/Silo/enable')
  const restarted=(await import('../src/sessions.mjs?restart')).session({url:'/dashboard',headers:{cookie:first.cookie}})
  assert.equal(String(restarted.accounts.get('Silo').viewerId),'7')
  assert.deepEqual(createReviewSync().status(restarted),{Plex:true,Silo:true})
  assert.deepEqual((await lookup({silo})).franchises[0].episodes.wandavision,['1.2'])
  assert.deepEqual(await lookup({silo:proof('silo:8:2')}),empty)
  const merged=await lookup({plex,silo})
  assert.deepEqual(merged.providers,['plex','silo'])
  assert.ok(merged.franchises[0].watched.includes('wandavision'))
  assert.equal(merged.franchises[0].episodes.wandavision,undefined)
  await first.post('progress/dexter')
  assert.ok((await lookup({plex})).franchises.some(f=>f.id==='dexter'))
  assert.deepEqual((await first.post('sync')).failed,[])
  const after=await lookup({plex,silo})
  assert.ok(after.syncedAt>0)
  assert.ok(after.franchises.some(f=>f.id==='harry-potter'))
  await first.post('review/Silo/disable')
  await first.post('sync')
  assert.deepEqual(await lookup({silo}),empty)
  await first.post('disconnect/Plex')
  assert.deepEqual(await lookup({plex}),empty)
  await first.post('review/Plex/enable',401)
  await first.post('session')
  await first.post('review/Plex/enable',403)
  await first.post('review/Silo/enable')
  await first.post('logout')
  assert.deepEqual((await lookup({silo})).providers,['silo'])
  writeFileSync('other-silo','')
  const other=browser()
  await other.login('Silo')
  assert.equal((await other.post('dashboard')).review.Silo,false)
  await other.post('review/Silo/disable')
  assert.deepEqual((await lookup({silo})).providers,['silo'])
  writeFileSync('legacy-silo','')
  const legacy=browser()
  await legacy.login('Silo')
  assert.equal((await legacy.post('dashboard')).review.Silo,null)
  await legacy.post('review/Silo/enable',403)
})
