import assert from 'node:assert/strict'

const movie={type:'movie',imdb:'tt1',tmdb:10}
const series={type:'tv',imdb:'tt2'}
const both=['tmdb','imdb']
const original={fetch:globalThis.fetch,now:Date.now}
const keys=['TMDB_API_KEY','OMDB_API_KEY'].map(k=>[k,process.env[k]])
let run=0
async function setup(tmdb='',imdb=''){
  process.env.TMDB_API_KEY=tmdb
  process.env.OMDB_API_KEY=imdb
  return import('../src/rating-lookup.mjs?test='+ ++run)
}
const calls=[]
let reply
globalThis.fetch=async (url,options)=>{
  calls.push({url,options})
  const data=await reply(url)
  return data instanceof Response?data:Response.json(data)
}
try{
  const disabled=await setup('   ',' ')
  assert.deepEqual(disabled.ratingSources,[])
  assert.deepEqual(await disabled.lookupRatings(movie,null,both),{})
  const {lookupRatings,ratingSources}=await setup(' key ',' omdb ')
  assert.deepEqual(ratingSources,both)
  assert.deepEqual(await lookupRatings(series,null,both),{})
  assert.deepEqual(await lookupRatings(movie,'1.1',both),{})
  assert.deepEqual(await lookupRatings(series,'1.0',both),{})
  assert.deepEqual(await lookupRatings(movie,null,[]),{})
  assert.equal(calls.length,0)

  const film={id:10,imdb_id:'tt1',vote_average:7.34,vote_count:300}
  const imdbFilm={Type:'movie',imdbID:'tt1',imdbRating:'8.1'}
  reply=url=>url.hostname==='www.omdbapi.com'?imdbFilm:film
  let time=Date.now()
  Date.now=()=>time
  const a=lookupRatings(movie,null,both)
  const b=lookupRatings(movie,null,['imdb'])
  assert.deepEqual(await a,{tmdb:7.3,imdb:8.1})
  assert.deepEqual(await b,{imdb:8.1})
  assert.deepEqual(await lookupRatings(movie,null,['tmdb']),{tmdb:7.3})
  assert.deepEqual(calls.map(c=>c.url.href),[
    'https://api.themoviedb.org/3/movie/10?api_key=key',
    'https://www.omdbapi.com/?apikey=omdb&i=tt1'
  ])
  for(const {options} of calls){
    assert.equal(options.redirect,'error')
    assert.ok(options.signal instanceof AbortSignal)
    assert.deepEqual(options.headers,{})
  }
  time+=86400001
  reply=()=>{throw Error('offline')}
  assert.deepEqual(await lookupRatings(movie,null,['tmdb']),{})
  assert.deepEqual(await lookupRatings(movie,null,['tmdb']),{})
  assert.equal(calls.length,3)
  time+=300001
  reply=()=>film
  assert.deepEqual(await lookupRatings(movie,null,['tmdb']),{tmdb:7.3})

  calls.length=0
  const special={show_id:20,season_number:0,episode_number:1,vote_average:6.5,vote_count:2}
  const imdbSpecial={Type:'episode',seriesID:'tt2',Season:'0',Episode:'1',imdbRating:'9.0'}
  const token=await setup(' a.b.c ','other')
  reply=url=>{
    if(url.hostname==='www.omdbapi.com')return imdbSpecial
    if(url.pathname==='/3/find/tt2')return {tv_results:[{id:20,vote_average:10}]}
    return special
  }
  assert.deepEqual(await token.lookupRatings(series,'0.1',both),{tmdb:6.5,imdb:9})
  // A different episode may reuse the series ID, never the first score.
  assert.deepEqual(await token.lookupRatings(series,'0.2',both),{})
  assert.deepEqual(calls.map(c=>c.url.pathname).sort(),[
    '/','/','/3/find/tt2','/3/tv/20/season/0/episode/1','/3/tv/20/season/0/episode/2'
  ])
  assert.equal(calls.find(c=>c.url.pathname==='/').url.href,'https://www.omdbapi.com/?apikey=other&i=tt2&Season=0&Episode=1')
  assert.equal(calls.find(c=>c.url.pathname==='/3/find/tt2').url.searchParams.get('external_source'),'imdb_id')
  for(const {url,options} of calls){
    assert.deepEqual(options.headers,url.hostname==='www.omdbapi.com'?{}:{Authorization:'Bearer a.b.c'})
    assert.equal(url.searchParams.has('api_key'),false)
  }

  const direct={...series,tmdb:20}
  for(const [tmdb,imdb,expected] of [
    [new Response(null,{status:429}),imdbSpecial,{imdb:9}],
    [special,{...imdbSpecial,Type:'series'},{tmdb:6.5}],
    [{...special,show_id:21},{...imdbSpecial,seriesID:'tt3'},{}],
    [{...special,vote_count:0},{...imdbSpecial,imdbRating:'N/A'},{}],
    [{...special,vote_average:11},{...imdbSpecial,imdbRating:'0'},{}]
  ]){
    reply=url=>url.hostname==='www.omdbapi.com'?imdb:tmdb
    const api=await setup('key','key')
    assert.deepEqual(await api.lookupRatings(direct,'0.1',both),expected)
  }
  const single=await setup('key')
  assert.deepEqual(single.ratingSources,['tmdb'])
  reply=url=>url.pathname==='/3/find/tt1'?{movie_results:[{id:10}]}:film
  assert.deepEqual(await single.lookupRatings({...movie,tmdb:undefined},null,both),{tmdb:7.3})
  reply=url=>url.hostname==='www.omdbapi.com'?{...imdbFilm,imdbID:'tt3'}:{...film,imdb_id:'tt3'}
  const mismatch=await setup('key','key')
  assert.deepEqual(await mismatch.lookupRatings(movie,null,both),{})
}finally{
  globalThis.fetch=original.fetch
  Date.now=original.now
  for(const [key,value] of keys){
    if(value===undefined)delete process.env[key]
    else process.env[key]=value
  }
}
console.log('Movie and episode ratings, exact matches, credentials, failures and cache handling passed')
