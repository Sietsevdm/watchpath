import assert from 'node:assert/strict'
import {test} from 'node:test'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import http from 'node:http'
import {syncBuiltinESMExports} from 'node:module'
import {brotliDecompressSync} from 'node:zlib'

test('both generated stacks package the same app without personal progress sharing',()=>{
  let original
  for(const file of ['portainer.yml','portainer-proxy.yml']){
    const stack=readFileSync(file,'utf8')
    assert.ok(!stack.includes('WATCHPATH_SYNC_SECRET'))
    const command=JSON.parse(stack.split('command: ')[1].split('\n')[0])
    const encoded=command.slice(3).join('')
    assert.ok(!original||encoded===original)
    original=encoded
    const files=JSON.parse(brotliDecompressSync(Buffer.from(encoded,'base64')))
    assert.ok(!files['src/review-sync.mjs'])
    assert.doesNotMatch(files['public/index.html'],/reviewSharing|Share progress with Re-View/)
    for(const source of ['server.mjs','version.json','src/sessions.mjs','src/providers.mjs','src/settings.mjs','public/index.html','public/settings.css']){
      assert.equal(files[source],readFileSync(source,'utf8').replaceAll('\r\n','\n'),source)
    }
  }
})

// Drive the HTTP handler without opening a socket. Provider calls go exclusively
// to fixtures and all files live in a temporary directory.
test('upgrade keeps sessions and local Plex and Silo sync, serving only the public catalog to Re-View',async t=>{
  const cwd=process.cwd(),env=process.env,fetch=globalThis.fetch
  const dir=mkdtempSync(join(tmpdir(),'watchpath-server-'))
  t.after(()=>{
    process.chdir(cwd)
    process.env=env
    globalThis.fetch=fetch
    rmSync(dir,{recursive:true,force:true})
  })
  for(const name of ['data','src','public'])cpSync(name,join(dir,name),{recursive:true})
  process.chdir(dir)
  const secret='x'.repeat(32)
  process.env={PLEX_URL:'http://plex.test',SILO_URL:'http://silo.test',CATALOG_AUTO_UPDATE:'false',
    WATCHPATH_SYNC_SECRET:secret,SESSION_DIR:'sessions'}
  mkdirSync('sessions')
  const id='a'.repeat(64)
  const keep=[id+'.session',id+'.view','other.review']
  for(const name of [...keep,id+'.review',id+'.review.tmp'])writeFileSync(join('sessions',name),'old')
  await import('./mock.cjs')
  let handler
  const mock=t.mock.method(http,'createServer',fn=>{handler=fn;return {listen(){}}})
  syncBuiltinESMExports()
  try{await import('../server.mjs')}finally{mock.mock.restore();syncBuiltinESMExports()}
  assert.deepEqual(readdirSync('sessions').sort(),keep)

  let cookie='',version=''
  async function send(url,headers={},status=200,method='POST'){
    let code,body
    const response={
      setHeader(k,v){if(k==='Set-Cookie')cookie=v.split(';')[0]},
      writeHead(c){code=c;return this},
      end(v){body=v}
    }
    await handler({method,url:'/'+url,headers},response)
    assert.equal(code,status,url)
    return body&&JSON.parse(body)
  }
  const post=(path,headers={},status)=>send(path,{cookie,'x-version':version,'x-watchpath':'1',...headers},status)
  const catalog=await send('catalog.json',{},200,'GET')
  assert.ok(catalog.some(p=>p.id==='mcu'))
  await send('integrations/re-view/progress',{authorization:'Bearer '+secret},403)
  assert.equal(cookie,'')
  version=(await post('session')).version
  for(const provider of ['Plex','Silo']){
    await post('start/'+provider)
    await post('poll/'+provider)
    if(provider==='Silo')await post('select/Silo',{'x-choice':'1','x-pin':'1234'})
    version=(await post('session')).version
  }
  assert.ok(!Object.hasOwn(await post('dashboard'),'review'))
  await post('review/Plex/enable',{},410)
  assert.ok((await post('progress/mcu')).watched.includes('wandavision'))
  const synced=await post('sync')
  assert.deepEqual(synced.failed,[])
  assert.ok(synced.synced.Plex&&synced.synced.Silo)
  assert.equal(Object.keys(synced.library).length,catalog.length)
  assert.deepEqual(readdirSync('sessions').filter(name=>/\.review(\.tmp)?$/.test(name)),['other.review'])
  const restarted=(await import('../src/sessions.mjs?restart')).session({url:'/dashboard',headers:{cookie}})
  assert.equal(restarted.accounts.get('Silo').viewerId,'7')
  assert.ok(restarted.accounts.get('Plex').snapshots.mcu)
})
