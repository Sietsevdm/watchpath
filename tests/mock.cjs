// Test-only fetch replacement. Never bundled or sent to real providers.
const fs=require('node:fs')
global.fetch=async (url,{method,headers,body})=>{
  const u=new URL(url)
  const path=u.pathname.replace(/^\/api\/v2/,'')
  if(fs.existsSync('down'))throw Error('offline')
  const respond=data=>Response.json(data)
  const media=data=>respond({MediaContainer:data})
  fs.appendFileSync('calls',method+' '+path+'\n')
  if(u.origin==='https://raw.githubusercontent.com'&&path.startsWith('/Sietsevdm/watchpath/main/data/')){
    const name=path.split('/').at(-1)
    if(method!=='GET'||headers||!/^[a-z]+\.json$/.test(name))throw Error('Unexpected catalog request')
    return new Response(fs.readFileSync((fs.existsSync('published/'+name)?'published/':'data/')+name))
  }
  if(u.origin==='https://raw.githubusercontent.com'&&path==='/Sietsevdm/watchpath/main/version.json'){
    if(method!=='GET'||headers?.Authorization||headers?.['X-Plex-Token']||headers?.['X-Profile-Id'])throw Error()
    return respond({version:'99.0.0'})
  }
  if(path==='/artwork/dex'&&u.searchParams.get('sig')==='silo-image-secret'){
    if(headers.Authorization||headers['X-Plex-Token'])throw Error('Unexpected artwork credentials')
    return new Response(fs.readFileSync('public/assets/silo.webp'),{headers:{'Content-Type':'image/webp'}})
  }
  if(method==='POST'){
    if(path==='/auth/refresh'&&JSON.parse(body).refresh_token==='initial-refresh'){
      if(fs.existsSync('renewed'))throw Error()
      fs.writeFileSync('renewed','')
      return respond({access_token:'renewed-token',refresh_token:'rotated-refresh'})
    }
    if(path==='/pins')return respond({id:42,code:'example'})
    if(path==='/auth/device/start')return respond({device_code:'example',user_code:'1234-5678',verification_uri_complete:'https://silo.example/activate',interval:1})
    if(path==='/auth/device/poll')return respond({status:'approved',tokens:{
      user:fs.existsSync('legacy-silo')?undefined:{id:fs.existsSync('other-silo')?'8':'7'},
      access_token:'silo-secret',refresh_token:'initial-refresh'
    }})
    if(path==='/profiles/2/verify-pin'&&JSON.parse(body).pin==='1234')return respond({valid:true,profile_token:'viewer'})
    throw Error()
  }
  if(path==='/user')return respond({id:fs.existsSync('other-viewer')?56:42})
  if(path==='/pins/42')return respond({authToken:'plex-auth'})
  if(path==='/resources')return respond([{clientIdentifier:'test',accessToken:'server-token'}])
  if(path==='/identity')return media({machineIdentifier:'test'})
  if(path==='/catalog'&&headers.Authorization==='Bearer silo-secret'&&!fs.existsSync('offline'))return new Response(null,{status:401})
  if(['Bearer silo-secret','Bearer renewed-token'].includes(headers.Authorization)){
    if(path==='/profiles')return respond({items:[{name:'One',id:'1'},{name:'Two',id:'2',has_pin:true}]})
    if(headers['X-Profile-Id']!=='2'||headers['X-Profile-Token']!=='viewer')throw Error()
    if(path==='/user/libraries')return respond({items:[{name:'Cinema'},{name:'Series'}]})
    if(path==='/catalog'){
      if(fs.existsSync('offline'))throw Error()
      if(!u.searchParams.get('cursor'))return respond({items:[{type:'movie',content_id:'im',tmdb_id:'1726',user_state:{played:true}}],page:{has_more:true,next_cursor:'a'}})
      return respond({items:[{type:'movie',content_id:'movie:iron-man-2',tmdb_id:'10138',rating_imdb:6.9,rating_tmdb:6.785,duration_seconds:7500,position_seconds:1800,user_state:{played:false}},{type:'movie',content_id:'h',tmdb_id:'1724',user_state:{played:true}},{type:'series',content_id:'wv',tmdb_id:'85271'},
        {type:'series',content_id:'dex',imdb_id:'tt0773262',rating_tmdb:9.9,rating_imdb:9.7},
        {type:'series',content_id:'twd',imdb_id:'tt1520211'}]})
    }
    if(path==='/catalog/series/dex/seasons')return respond({items:[{season_number:2}]})
    if(path==='/catalog/series/dex/seasons/2/episodes')return respond({items:[1,2].map(n=>({
      episode_number:n,ratings:[{source:'tmdb',score:n===2?78:90}],content_id:'dex:2:'+n,still_url:n===1?'/artwork/dex?sig=silo-image-secret':undefined,user_data:{played:n===1,duration_seconds:3600,position_seconds:n===2?600:0}
    }))})
    if(path==='/catalog/series/twd/seasons')return respond({items:[{season_number:1}]})
    if(path==='/catalog/series/twd/seasons/1/episodes')return respond({items:[1,2,3].map(n=>({
      episode_number:n,content_id:'twd:1:'+n,user_data:{played:n===2},title:n===3?'Tell It to the Frogs':'Episode '+n
    }))})
    if(path==='/catalog/series/wv/seasons')return respond({items:[{season_number:1}]})
    if(path.endsWith('/episodes'))return respond({items:[1,2].map(n=>({episode_number:n,content_id:'episode:wv-'+n,title:'Wanda '+n,user_data:{played:n===2}}))})
  }
  if(headers['X-Plex-Token']!=='server-token')throw Error()
  if(path==='/library/sections')return media({Directory:[{key:1,type:'movie',title:'Movies'},{key:2,type:'show',title:'TV shows'}]})
  if(path==='/library/sections/1/all'){
    const pack=JSON.parse(fs.readFileSync('data/catalog.json')).find(p=>p.id==='harry-potter')
    const Metadata=['tt0371746',...pack.nodes.map(n=>n.imdb)].map((id,i)=>({
      ratingKey:7+i,viewCount:1,Guid:[{id:'imdb://'+id}]
    }))
    return media({size:Metadata.length,Metadata})
  }
  if(path==='/library/sections/2/all')return media({size:3,Metadata:[{ratingKey:10,Guid:[{id:'imdb://tt1520211'}]},{ratingKey:9,Guid:[{id:'imdb://tt0773262'}]},{ratingKey:8,Guid:[{id:'tvdb://362392'}]}]})
  if(path==='/library/metadata/9/allLeaves')return media({size:4,Metadata:[
    {parentIndex:1,index:1,ratingKey:50,viewCount:1},{parentIndex:2,index:10,ratingKey:60,viewCount:0},
    {parentIndex:2,index:1,ratingKey:51,viewCount:0},{parentIndex:2,index:2,ratingKey:52,viewCount:0,title:'Waiting to Exhale',Rating:[{image:'imdb://image.rating',value:8.5}],duration:3600000,viewOffset:900000}
  ]})
  if(path==='/library/metadata/10/allLeaves')return media({size:2,Metadata:[1,2].map(index=>({
    parentIndex:1,index,ratingKey:70+index,viewCount:index===1?1:0
  }))})
  if(path==='/library/metadata/8/allLeaves')return media({size:2,Metadata:[1,2].map(index=>({parentIndex:1,index,ratingKey:30+index,title: "Episode "+index,viewCount:index===1?1:0}))})
  throw Error()
}
