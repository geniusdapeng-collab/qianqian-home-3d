import {createFamily} from './family.js'
import {generate,prepare} from './plan.js'
import {simulate,demo,preferences,scenes} from './life.js'

export const shared=!!document.getElementById('handover')
export const hosted=!shared && location.protocol!=='file:' && !location.hostname.endsWith('.github.io') &&
  (location.protocol==='https:'||['127.0.0.1','localhost'].includes(location.hostname))
const base='qianqian3D.v1.'
const projectKey=id=>base+'home.'+id
const safeRooms=rooms=>rooms.map(({id,name,type,x,z,w,d})=>({id,name,type,x,z,w,d}))
const stamp=()=>crypto.randomUUID()
export function make(profile=demo,rooms=generate(profile),source='generated'){
  const home={id:stamp(),demo:profile===demo,profile:{...profile},rooms:prepare(rooms),source,family:createFamily(profile,Date.now(),{source,rooms})}
  simulate(home,'home')
  return home
}

export function projects(){
  return Object.keys(localStorage).filter(k=>k.startsWith(projectKey(''))).map(k=>{
    const id=k.slice(projectKey('').length)
    try{
      const {profile,at}=JSON.parse(localStorage[k])
      return {id,name:profile.name,area:profile.area,at}
    }catch{return {id,name:'损坏的档案',at:0}}
  }).sort((a,b)=>b.at-a.at)
}

export function load(id){
  if(shared){
    const data=JSON.parse(document.getElementById('handover').textContent)
    const home=make(data.profile,data.rooms,data.source)
    Object.assign(home,{edition:data.edition,customScenes:data.customScenes||[],mode:data.mode,devices:data.devices,hour:data.hour})
    return home
  }
  id??=sessionStorage.getItem(base+'active')
  if(!id)return make()
  const home=JSON.parse(localStorage.getItem(projectKey(id)))
  if(!home||home.id!==id||!Object.hasOwn(scenes,home.mode)||!Array.isArray(home.family?.log))
    throw Error('本机档案已移除或损坏，无法恢复')
  home.rooms=prepare(home.rooms)
  createFamily(home.profile)
  for(const r of home.rooms)for(const k of ['light','curtain','temp']){
    if(!Number.isFinite(home.devices[r.id]?.[k]))throw Error('本机档案内的设备数据损坏')
  }
  return home
}

export function select(home){
  if(!shared)sessionStorage.setItem(base+'active',home.id)
}
export function save(home){
  if(shared)return
  const k=projectKey(home.id)
  const other=JSON.parse(localStorage.getItem(k))
  if((other?.version??null)!==(home.version??null))throw Error('档案已在其他页面更新，请另存为新方案。')
  const version=stamp(),at=Date.now()
  localStorage.setItem(k,JSON.stringify({...home,version,at,tour:false}))
  Object.assign(home,{version,at})
  select(home)
}
export function remove(id){localStorage.removeItem(projectKey(id))}

export function customer(home,edition){
  const flags=preferences(home.profile)
  const profile={name:'家人们',members:flags.child?'亲子家庭':'家人',needs:[
    flags.late?'晚归':'',flags.quiet?'静音':'',flags.green?'节能':'',flags.elder?'起夜':'',flags.temp+'度'
  ].filter(Boolean).join('，'),style:home.profile.style,area:home.profile.area,bedrooms:home.profile.bedrooms}
  const {source,mode,devices,hour}=home
  const data={profile,source,mode,devices,hour,edition,rooms:safeRooms(home.rooms),customScenes:home.customScenes||[]}
  const voices=JSON.parse(document.getElementById('voices')?.textContent||'{}')
  const original=document.getElementById('app-script').textContent
  const head=document.querySelector('style').textContent
  const license=document.getElementById('third-party').textContent
  const page='<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>我的未来家</title><style>'+head+'</style></head><body>'+
    '<canvas id="view" aria-label="3D 住宅"></canvas><div id="shade"></div><main id="hud"></main><div id="start">正在布置你的家…</div><dialog id="drawer"><div id="sheet"></div></dialog><div id="notice" role="status" hidden></div>'+
    '<script type="application/json" id="handover">'+JSON.stringify(data).replaceAll('<','\\u003c')+'</script>'+
    '<script type="application/json" id="voices">'+JSON.stringify(voices).replaceAll('<','\\u003c')+'</script><script type="text/plain" id="third-party">'+license+'</script><script id="app-script">'+original+'</script></body></html>'
  const link=document.createElement('a')
  link.download='我的未来家-3D.html'
  link.href=URL.createObjectURL(new Blob([page],{type:'text/html;charset=utf-8'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

export function remoteHome(family){
  const profile=family.profile
  const home=make(profile,family.plan?.rooms??generate(profile),family.plan?.source??'generated')
  home.family=family
  simulate(home,family.mode)
  return home
}
let token=''
const pending=new Set()
export function disconnect(){token='';for(const ctrl of pending)ctrl.abort()}
export async function request(event,revision,credentials){
  if(!hosted)throw Error('请从家庭服务地址打开工作台')
  const controller=new AbortController()
  pending.add(controller)
  const timer=setTimeout(()=>controller.abort(),18000)
  try{
    const code=credentials?.code
    const secret=credentials?.token||token
    const res=await fetch(code?'/api/connect':'/api/family',{
      method:code||event?'POST':'GET',redirect:'error',cache:'no-store',
      headers:{'Content-Type':'application/json',...(code?{}:{Authorization:'Bearer '+secret})},
      body:code?JSON.stringify({code}):event?JSON.stringify({revision,event}):undefined,
      signal:controller.signal
    })
    if(!res.headers.get('content-type')?.includes('application/json'))throw Error('此地址没有家庭服务')
    const data=await res.json()
    if(!res.ok)throw Error(data.error||'家庭服务连接失败')
    if(credentials)token=code?data.token:secret
    return data
  }catch(err){
    if(err instanceof TypeError||err.name==='AbortError')throw Error('家庭服务连接中断，请核对动态再重试')
    throw err
  }finally{clearTimeout(timer);pending.delete(controller)}
}
export const initialize=home=>request({type:'init',profile:home.profile,plan:{rooms:safeRooms(home.rooms),source:home.source}},0)
