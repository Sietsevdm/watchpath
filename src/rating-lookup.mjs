const tmdbKey=process.env.TMDB_API_KEY?.trim()
const omdbKey=process.env.OMDB_API_KEY?.trim()
export const ratingSources=[tmdbKey&&'tmdb',omdbKey&&'imdb'].filter(Boolean)

// Share only public scores and title IDs. Keep concurrent lookups together,
// refresh daily and retry missing or unavailable results after five minutes.
const cache=new Map()
function cached(key,load){
  const hit=cache.get(key)
  if(hit?.until>Date.now())return hit.promise
  cache.delete(key)
  if(cache.size>=2048)cache.delete(cache.keys().next().value)
  const entry={until:Infinity}
  entry.promise=load().catch(()=>undefined).then(value=>{
    entry.until=Date.now()+(value==null?300000:86400000)
    return value
  })
  cache.set(key,entry)
  return entry.promise
}

async function request(url,signal,headers={}){
  const response=await fetch(url,{headers,signal,redirect:'error'})
  if(!response.ok)throw Error()
  return response.json()
}
function score(value){
  if(typeof value==='string'&&/^\d+(\.\d+)?$/.test(value))value=Number(value)
  if(typeof value==='number'&&value>0&&value<=10)return Math.round(value*10)/10
}
function tmdb(path,signal){
  const url=new URL('https://api.themoviedb.org/3/'+path)
  if(tmdbKey.includes('.'))return request(url,signal,{Authorization:'Bearer '+tmdbKey})
  url.searchParams.set('api_key',tmdbKey)
  return request(url,signal)
}
async function tmdbScore(node,episodeId,signal){
  const id=node.tmdb??await cached('id/'+node.type+'/'+node.imdb,async()=>{
    const data=await tmdb('find/'+node.imdb+'?external_source=imdb_id',signal)
    const matches=episodeId?data.tv_results:data.movie_results
    if(matches?.length===1)return matches[0].id
  })
  if(!Number.isSafeInteger(id)||id<1)return
  let data
  if(episodeId){
    const [season,episode]=episodeId.split('.').map(Number)
    data=await tmdb('tv/'+id+'/season/'+season+'/episode/'+episode,signal)
    if(data.season_number!==season||data.episode_number!==episode)return
    if(data.show_id!=null&&data.show_id!==id)return
  }else{
    data=await tmdb('movie/'+id,signal)
    if(data.id!==id||(data.imdb_id&&data.imdb_id!==node.imdb))return
  }
  if(data.vote_count!==0)return score(data.vote_average)
}
async function imdbScore(node,episodeId,signal){
  const url=new URL('https://www.omdbapi.com/')
  url.searchParams.set('apikey',omdbKey)
  url.searchParams.set('i',node.imdb)
  if(episodeId){
    const [season,episode]=episodeId.split('.')
    url.searchParams.set('Season',season)
    url.searchParams.set('Episode',episode)
  }
  const data=await request(url,signal)
  if(data.Response==='False')return
  if(episodeId){
    if(data.Type!=='episode'||data.seriesID!==node.imdb||data.Season+'.'+data.Episode!==episodeId)return
  }else if(data.Type!=='movie'||data.imdbID!==node.imdb)return
  return score(data.imdbRating)
}
export async function lookupRatings(node,episodeId,missing){
  const ratings={}
  if(!/^tt\d+$/.test(node.imdb))return ratings
  if(node.type==='movie'?episodeId!==null:node.type!=='tv'||!/^(0|[1-9]\d*)\.[1-9]\d*$/.test(episodeId))return ratings
  await Promise.all(ratingSources.filter(source=>missing.includes(source)).map(async source=>{
    const read=source==='tmdb'?tmdbScore:imdbScore
    const key=[source,node.imdb,episodeId].join('/')
    const value=await cached(key,()=>read(node,episodeId,AbortSignal.timeout(3500)))
    if(value!=null)ratings[source]=value
  }))
  return ratings
}
