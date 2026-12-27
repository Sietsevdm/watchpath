const find=id=>document.getElementById(id)
const count=new Intl.NumberFormat()
const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})

function showStats(stats,stale){
  if(stats.loaded){
    const minutes=Math.round(stats.seconds/60)
    find('statHours').textContent=count.format(Math.floor(minutes/60))+'h '+minutes%60+'m'
    find('statComplete').textContent=count.format(stats.complete)
    find('statMovies').textContent=count.format(stats.movies)
    find('statEpisodes').textContent=count.format(stats.remaining)
  }
  const scope=stats.loaded===stats.total?'All '+stats.total+' franchises':stats.loaded+' of '+stats.total+' franchises synced'
  find('statHelp').textContent=stats.loaded?scope+' · '+(stale?'Includes saved progress':'Estimated watch time'):'Waiting for your first sync.'
}
function line(type,text){
  const el=document.createElement('small')
  el.className=type
  el.textContent=text
  return el
}
function showConnections(connections){
  const list=find('syncTimes')
  let stale=false
  for(const row of list.children){
    const service=row.querySelector('strong').textContent
    const data=connections[service]
    if(!data)continue
    for(const child of row.querySelectorAll('small'))child.remove()
    const failed=row.classList.contains('stale')
    stale ||= failed
    row.append(line('connectionState',failed?'Sync failed':data.synced?'Connected':'Awaiting sync'))
    const names=data.libraries
    let label=names?.length?names.join(' · '):names?'None visible':'Unavailable'
    if(!data.synced&&!names)label='Waiting for sync'
    row.append(line('libraryNames',(failed&&names?'Saved libraries':'Libraries')+' · '+label))
  }
  find('unlinkedList').replaceChildren(...Object.keys(connections).filter(k=>!connections[k])
    .map(name=>line('unlinkedService',name+' · Not connected')))
  return stale
}

let sharing=false
function showSharing(review,api){
  if(sharing)return
  const section=find('reviewSharing')
  section.hidden=!review||!Object.keys(review).length
  if(section.hidden)return
  const reconnect=[]
  const result=find('reviewResult')
  for(const name of ['Plex','Silo']){
    const input=find('review'+name)
    input.parentElement.hidden=!Object.hasOwn(review,name)
    input.checked=review[name]===true
    input.disabled=review[name]==null
    if(review[name]===null)reconnect.push(name)
    input.onchange=async()=>{
      const enabled=input.checked
      sharing=true
      for(const field of section.querySelectorAll('input'))field.disabled=true
      result.textContent='Saving…'
      let next=review
      try{
        const data=await api('review/'+name+'/'+(enabled?'enable':'disable'))
        next=data.review
        result.textContent=enabled?name+' sharing enabled. Choose Sync now to refresh progress.':name+' sharing turned off.'
      }catch{result.textContent='Could not confirm the change. Reload Settings and check sharing.'}
      finally{
        sharing=false
        showSharing(next,api)
        input.focus({preventScroll:true})
      }
    }
  }
  find('reviewReconnect').hidden=!reconnect.length
  find('reviewReconnect').textContent='Reconnect '+reconnect.join(' and ')+' to verify your account before sharing.'
}

function showRelease(release){
  find('installedVersion').textContent='v'+release.installed
  const label=find('versionStatus')
  if(!release.checked)return
  label.classList.toggle('updateAvailable',!!release.update)
  if(release.failed)label.textContent='GitHub is unavailable. Try again in a minute.'
  else if(release.update)label.textContent='Version '+release.latest+' is available. In Portainer, open this stack and select Pull and redeploy.'
  else label.textContent='Up to date · Checked '+date.format(release.checked)
}

const catalogMessages={
  fallback:'Saved catalog unavailable. Using the bundled copy.',
  offline:'Could not reach GitHub. Kept the current catalog.',
  invalid:'The download did not pass validation. Kept the current catalog.',
  storage:'Could not save the download. Check the progress volume.',
  older:'GitHub returned an older revision. Kept the current catalog.',
  incompatible:'This catalog needs a newer Watchpath app. Check for an app update above.',
  updated:'Catalog updated successfully.',
  current:'Catalog is up to date.'
}
function showCatalog({revision,automatic,checked,updated,state}){
  find('catalogVersion').textContent='r'+revision
  const lines=[automatic?'Checks GitHub automatically every 6 hours.':'Automatic checks are off.']
  if(catalogMessages[state])lines.push(catalogMessages[state])
  if(updated)lines.push('Last updated · '+date.format(updated))
  if(checked)lines.push('Last checked · '+date.format(checked))
  find('catalogStatus').textContent=lines.join('\n')
}

let revision=0,checking=false,checkingCatalog=false
export async function refreshSettings(api){
  const current=++revision
  if(!sharing)find('reviewResult').textContent=''
  const catalogButton=find('checkCatalog')
  catalogButton.onclick=async()=>{
    if(checkingCatalog)return
    checkingCatalog=true
    catalogButton.disabled=true
    catalogButton.setAttribute('aria-busy','true')
    catalogButton.textContent='Checking…'
    try{showCatalog(await api('catalog-update'))}
    catch{find('catalogStatus').textContent='Could not check the catalog. Please try again.'}
    finally{
      checkingCatalog=false
      catalogButton.disabled=false
      catalogButton.removeAttribute('aria-busy')
      catalogButton.textContent='Check catalog'
    }
  }
  const button=find('checkVersion')
  button.onclick=async()=>{
    if(checking)return
    checking=true
    button.disabled=true
    button.setAttribute('aria-busy','true')
    button.textContent='Checking…'
    try{showRelease(await api('updates'))}
    catch{find('versionStatus').textContent='Could not check for updates. Please try again.'}
    finally{
      checking=false
      button.disabled=false
      button.removeAttribute('aria-busy')
      button.textContent='Check for updates'
    }
  }
  try{
    const {connections,stats,release,catalog,review}=await api('dashboard')
    if(current!==revision)return
    showSharing(review,api)
    showStats(stats,showConnections(connections))
    if(!checking)showRelease(release)
    if(!checkingCatalog)showCatalog(catalog)
  }catch{
    if(current===revision){
      find('statHelp').textContent='Could not refresh statistics. Try syncing again.'
      find('catalogStatus').textContent='Catalog status unavailable.'
    }
  }
}
