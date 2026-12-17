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

function showRelease(release){
  find('installedVersion').textContent='v'+release.installed
  const label=find('versionStatus')
  if(!release.checked)return
  label.classList.toggle('updateAvailable',!!release.update)
  if(release.failed)label.textContent='GitHub is unavailable. Try again in a minute.'
  else if(release.update)label.textContent='Version '+release.latest+' is available. In Portainer, open this stack and select Pull and redeploy.'
  else label.textContent='Up to date · Checked '+date.format(release.checked)
}

let revision=0,checking=false
export async function refreshSettings(api){
  const current=++revision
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
    const {connections,stats,release}=await api('dashboard')
    if(current!==revision)return
    showStats(stats,showConnections(connections))
    if(!checking)showRelease(release)
  }catch{
    if(current===revision)find('statHelp').textContent='Could not refresh statistics. Try syncing again.'
  }
}
