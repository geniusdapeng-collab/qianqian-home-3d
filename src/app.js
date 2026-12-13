import {icon,esc,btn} from './icons.js'
import {scenes,clockText,story,simulate,preferences} from './life.js'
import {world} from './world.js'
import {dispatch} from './family.js'
import {soundscape} from './audio.js'
import * as store from './projects.js'
import {designer,assistant} from './panels.js'

const $=id=>document.getElementById(id)
const drawer=$('drawer'),sheet=$('sheet'),audio=soundscape()
let home,stage,room,tourTimer,noticeTimer,remote=false,waiting=false,offline=false,cleanup
const titles={light:'灯光亮度',temp:'空调设定',curtain:'窗帘开度',hour:'体验时间'}
const format=(k,v)=>k==='hour'?clockText(v):v+(k==='temp'?'℃':'%')
function notify(message){
  const node=$('notice')
  if(drawer.open)drawer.append(node)
  else document.body.append(node)
  node.textContent=message
  node.hidden=false
  clearTimeout(noticeTimer)
  noticeTimer=setTimeout(()=>node.hidden=true,4500)
}
function safe(fn){
  return async(...args)=>{
    try{await fn(...args)}
    catch(error){notify(error.message||'操作失败，请重试')}
  }
}
function bind(id,fn){if($(id))$(id).onclick=safe(fn)}
function close(){
  cleanup?.()
  cleanup=null
  drawer.close()
  sheet.replaceChildren()
  document.body.append($('notice'))
}
drawer.oncancel=e=>{e.preventDefault();close()}
drawer.onclick=e=>{if(e.target===drawer && e.clientX<drawer.getBoundingClientRect().left)close()}
function panel(title,body,wide=false){
  stopTour()
  stage?.reset()
  cleanup?.()
  cleanup=null
  drawer.className=wide?'wide':''
  sheet.innerHTML=`<header><h2 id="paneltitle">${esc(title)}</h2>${btn('dismiss','close','关闭')}</header>${body}`
  if(!drawer.open)drawer.showModal()
  sheet.scrollTop=0
  bind('dismiss',close)
}
function save(){
  if(!remote&&!store.shared){
    try{store.save(home)}
    catch(e){notify('未保存 · '+e.message)}
  }
}
function floor(large=false){
  const rs=home.rooms
  const x=Math.min(...rs.map(r=>r.x-r.w/2)),z=Math.min(...rs.map(r=>r.z-r.d/2))
  const w=Math.max(...rs.map(r=>r.x+r.w/2))-x,d=Math.max(...rs.map(r=>r.z+r.d/2))-z
  const pad=.08
  return `<svg viewBox="${x-pad} ${z-pad} ${w+pad*2} ${d+pad*2}" class="plan" aria-hidden="true">${rs.map(r=>{
    const size=Math.min(w/22,r.w/(r.name.length+1),r.d*.55)
    return `<g data-go="${r.id}" class="${r.id===room.id?'selected':''}"><rect x="${r.x-r.w/2}" y="${r.z-r.d/2}" width="${r.w}" height="${r.d}"/>${large?`<text x="${r.x}" y="${r.z}" font-size="${size}" text-anchor="middle" dominant-baseline="central">${esc(r.name)}</text>`:''}</g>`
  }).join('')}${large?'':`<g id="me"><path d="M0 -.7 .42 .43 0 .24 -.42 .43Z" fill="#fff" stroke="#5e442a" stroke-width=".065"/></g>`}</svg>`
}
function move(id,x,z,angle){
  $('me')?.setAttribute('transform',`translate(${x} ${z}) rotate(${-angle*180/Math.PI}) scale(${Math.sqrt(home.profile.area/120)})`)
  if(!stage)return
  const lounge=home.rooms.find(r=>r.type==='living')||home.rooms[0]
  audio.move(angle+Math.atan2(lounge.x-x,z-lounge.z),Math.hypot(lounge.x-x,lounge.z-z))
  const shown=[]
  for(const {kind,left,top,visible} of stage.project()){
    const el=$('spot-'+kind)
    const fits=visible&&!shown.some(p=>Math.hypot((p.left-left)*innerWidth,(p.top-top)*innerHeight)<6500)
    el.hidden=!fits
    if(fits){
      el.style.left=left+'%'
      el.style.top=top+'%'
      shown.push({left,top})
    }
  }
}
function setRoom(id){
  room=home.rooms.find(r=>r.id===id)||home.rooms[0]
  $('mini').innerHTML=floor()
  $('location').innerHTML=icon('pin')+'<span>'+esc(room.name)+'</span>'+icon('down')
  for(const k of ['curtain','temp','light'])$('spot-'+k).hidden=true
  status()
  stage?.refresh()
}
function status(){
  const devices=home.devices[room.id]
  $('time').textContent=clockText(home.hour)
  $('temp').textContent=devices.temp+'°C'
  $('count').textContent=home.family.tasks.filter(t=>t.status==='pending'||(t.remindedAt&&t.status==='accepted')).length||''
  for(const k of ['curtain','temp','light']){
    $('spot-'+k).title=titles[k]+' '+format(k,devices[k])
    $('spot-'+k).setAttribute('aria-label',$('spot-'+k).title)
  }
  $('sound').innerHTML=icon(audio.playing?'sound':'mute')
  $('sound').setAttribute('aria-pressed',audio.playing)
  $('service').textContent=remote?(offline?'服务中断':'常驻服务'):store.shared?'客户体验':home.source==='generated'?'样板布局':home.source==='image'?'图纸估算':'手工校准'
  $('tour').innerHTML=icon(home.tour?'stop':'play')+(home.tour?'停止导览':'漫游一天')
  const [title,subtitle]=story(home)
  $('welcome').textContent=title
  $('line').textContent=home.adjusted?room.name+' · 灯光 '+devices.light+'%'+(room.windows.length?' · 窗帘 '+devices.curtain+'%':'')+' · 空调 '+devices.temp+'℃':subtitle
  document.querySelectorAll('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.mode===home.mode))
}

function enter(id,watch=false){
  stage.enter(id,watch)
  setRoom(id)
}
function openHouse(next,connected=false){
  stopTour()
  clearTimeout(noticeTimer)
  $('notice').hidden=true
  $('notice').textContent=''
  home=next
  home.tour=false
  remote=connected
  offline=false
  close()
  audio.toggle(false).catch(e=>notify(e.message))
  audio.scene(home.mode)
  stage.setHome(home)
  setRoom(stage.room)
  if(!connected&&!store.shared){
    try{store.select({id:home.version?home.id:''})}catch{notify('本站存储受限，当前方案可能无法恢复。')}
  }
}
async function send(event){
  if(waiting)throw Error('上一条操作还在处理，请稍候')
  const target=home
  const current=home.family
  try{
    waiting=true
    const next=remote?await store.request(event,current.revision):dispatch(current,event)
    if(target!==home)return false
    home.family=next
    offline=false
    save()
    status()
    return true
  }finally{waiting=false}
}
function changeScene(mode,record=true){
  const id=simulate(home,mode)
  enter(id,mode==='movie')
  audio.scene(mode)
  if(record)send({type:'scene',mode}).catch(e=>notify('场景已试演，管家未同步 · '+e.message))
}
function stopTour(){
  clearTimeout(tourTimer)
  if(home?.tour){
    home.tour=false
    status()
  }
}
function tour(){
  if(home.tour)return stopTour()
  const route=['morning','away','home','dinner','read','movie','sleep']
  home.tour=true
  let i=0
  const next=()=>{
    if(i>=route.length)return stopTour()
    changeScene(route[i++],false)
    tourTimer=setTimeout(next,6800)
  }
  next()
}
function jump(id){
  stopTour()
  close()
  enter(id)
}
function map(){
  panel('全屋漫游',`<p>选择房间进入，或直接穿过门洞。图中为单层模拟空间。</p><div id="largeMap">${floor(true)}</div>
  <div class="rooms">${home.rooms.map(r=>`<button data-go="${r.id}" class="${r===room?'primary':''}">${esc(r.name)} <small>${(r.w*r.d).toFixed(1)} ㎡</small></button>`).join('')}</div>
  <h3>探索空间</h3><p>按住画面拖动环视，点击地面前进。键盘 W A S D 控制行走，左右方向键转身。触屏可拖动左侧摇杆。点亮的圆标可以调节设备。</p>
  <div class="row"><button id="panorama">重置视角</button><button id="clean">沉浸观看</button></div>`)
  $('largeMap').parentElement.querySelectorAll('[data-go]').forEach(el=>el.onclick=()=>jump(el.dataset.go))
  bind('panorama',()=>jump(room.id))
  bind('clean',()=>{close();document.body.classList.add('clean')})
}
function controls(active){
  const items=['light','curtain','temp','hour'].filter(k=>k!=='curtain'||room.windows.length)
  const devices=home.devices[room.id]
  panel(room.name+' · 环境',`<p>调节虚拟房间，观察光线和窗外的变化。时间对整套住宅生效，温度为体验设定值。</p>
  ${items.map(k=>`<label class="slider ${k===active?'selected':''}"><b>${icon(k==='hour'?'clock':k)}${titles[k]}<output id="out-${k}">${format(k,k==='hour'?home.hour:devices[k])}</output></b>
  <input aria-label="${titles[k]}" id="val-${k}" type="range" min="${k==='temp'?16:0}" max="${k==='temp'?30:k==='hour'?23.75:100}" step="${k==='hour'?.25:1}" value="${k==='hour'?home.hour:devices[k]}"></label>`).join('')}
  <div class="row"><button id="restore">恢复场景</button><button class="primary" id="back">看房间</button></div>
  <h3>试试传感器</h3><p>在这间房模拟一个信号，看看管家会如何建议。这里不会向真实设备发指令。</p>
  <div class="row" id="examples">${sensors.map(([kind,v,text])=>`<button data-kind="${kind}" data-value="${v}">${text}</button>`).join('')}</div>`)
  for(const k of items){
    $('val-'+k).oninput=e=>{
      home.adjusted=true
      const value=Number(e.target.value)
      if(k==='hour')home.hour=value
      else devices[k]=value
      $('out-'+k).textContent=format(k,value)
      stage.refresh()
      status()
    }
    $('val-'+k).onchange=save
  }
  bind('restore',()=>{close();changeScene(home.mode)})
  bind('back',close)
  $('examples').onclick=safe(async e=>{
    const {kind,value}=e.target.dataset
    if(kind&&await send({type:'sensor',kind,value:Number(value),roomType:room.type,roomId:room.id,roomName:room.name}))family()
  })
}
const sensors=[['motion',1,'有人经过'],['door',1,'门未关'],['temperature',30,'室温 30℃'],['power',2200,'用电 2.2 kW'],['humidity',25,'湿度 25%']]

function actionRoom(task){
  if(!task.action?.roomType)return null
  const rooms=home.rooms.filter(r=>r.type===task.action.roomType)
  if(task.action.roomId)return rooms.find(r=>r.id===task.action.roomId)
  return rooms.find(r=>task.title.includes(r.name))??rooms.find(r=>r.id===room.id)??rooms[0]
}
function preview(task){
  const a=task.action
  if(!a)return
  const r=actionRoom(task)
  if(a.mode){
    close()
    changeScene(a.mode)
  }else if(r){
    if(a.curtain!=null&&!r.windows.length)throw Error(r.name+'没有外窗，未调整窗帘')
    for(const k of ['temp','light','curtain'])if(a[k]!=null)home.devices[r.id][k]=a[k]
    home.adjusted=true
    close()
    enter(r.id)
    save()
  }else throw Error('户型中没有对应房间，无法试演')
  notify('仅在 3D 家中试演 · '+task.title)
}
function family(){
  cleanup=assistant({$,home,remote,offline,panel,close,send,safe,bind,notify,preview,actionRoom,
    connect,disconnect:()=>{store.disconnect();openHouse(store.make())},controls,room})
}
async function connect(credentials){
  if(waiting)throw Error('家庭服务正忙')
  waiting=true
  try{
    const data=await store.request(null,null,credentials)
    const state=credentials.code?await store.request():data
    if(!state){
      activation()
    }else{openHouse(store.remoteHome(state),true);family()}
  }finally{waiting=false}
}
function activation(candidate=home){
      panel('开启常驻管家','<p>当前方案为「'+esc(candidate.profile.name)+'」。请先定制自己的家，再启用。将保存户型、档案与需求，任务和账本从头开始。每个常驻服务只管理一户，启用后不能在页面更换。</p><div class="row"><button id="cancel">暂不连接</button><button id="customize">先定制</button><button class="primary" id="activate">启用当前家庭</button></div>')
      bind('cancel',()=>{store.disconnect();close()})
      bind('customize',()=>{cleanup=designer({$,panel,bind,home:candidate,safe,notify,remote,openHouse,afterCreate:activation})})
      bind('activate',async()=>{
        $('activate').disabled=true
        try{openHouse(store.remoteHome(await store.initialize(candidate)),true);family()}
        finally{if($('activate'))$('activate').disabled=false}
      })
}
async function poll(){
  if(document.hidden||waiting||!home)return
  const original=home
  const s=home.family
  try{
    waiting=true
    const next=remote?await store.request():dispatch(s,{type:'tick'})
    if(original!==home||!next)return
    offline=false
    if(next.revision!==s.revision){
      home.family=next
      save()
      notify(next.log[0].text)
      if($('updates'))$('updates').hidden=false
    }
    status()
  }catch(e){
    if(original!==home)return
    if(!offline)notify(e.message)
    offline=true
    status()
  }finally{waiting=false}
}
function initHUD(){
  $('hud').innerHTML=`
  <div id="brand">${icon('brand')}<div><b>千千智能家</b><small>FUTURE HOME</small></div></div>
  <div class="glass" id="where"><button id="location" title="切换房间"></button><button id="climate" aria-label="调节时间与温度"><span id="time"></span><span id="temp"></span></button></div>
  <nav id="tools">${btn('sound','mute','环境音乐')}${btn('full','expand','全屏')}${btn('tune','settings','环境控制')}
    ${store.shared?'':btn('design','pen','定制我的家','定制我的家')}</nav>
  <div id="spots">${['light','curtain','temp'].map(k=>`<button id="spot-${k}" hidden>${icon(k)}</button>`).join('')}</div>
  <button id="mini" class="glass" aria-label="全屋地图"></button>
  <div id="greeting"><div class="tag"><i></i>我的未来家<span> / </span><span id="service"></span></div><h1 id="welcome"></h1><div id="line"></div></div>
  <div id="help"><span>W A S D</span> 移动　·　拖动环视　·　点击地面行走</div>
  <div id="joy" aria-label="行走摇杆"><i></i></div>
  <button id="tour" class="glass"></button>
  <nav id="modes" class="glass" aria-label="生活场景">${Object.entries(scenes).map(([k,[name,,,key]])=>`<button data-mode="${k}">${icon(key)}${name}</button>`).join('')}</nav>
  <button class="glass" id="agent"><i class="orb"></i><span>千千管家</span><b id="count"></b></button>
  ${btn('show','close','退出沉浸观看')}`
  bind('agent',family)
  bind('location',map)
  bind('mini',map)
  bind('tune',()=>controls())
  bind('climate',()=>controls('hour'))
  bind('show',()=>document.body.classList.remove('clean'))
  for(const k of ['light','curtain','temp'])bind('spot-'+k,()=>controls(k))
  bind('design',()=>{
    cleanup=designer({$,panel,bind,close,home,safe,notify,remote,openHouse})
  })
  bind('sound',async()=>{
    if(!audio.playing&&preferences(home.profile).quiet)throw Error('已按家庭偏好保持安静，可在定制时修改需求。')
    await audio.toggle(!audio.playing)
    status()
    notify(audio.playing?'空间音乐已开启，离家场景静音':'音乐已关闭')
  })
  if(!document.fullscreenEnabled)$('full').hidden=true
  bind('full',()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen())
  bind('tour',tour)
  $('modes').onclick=e=>{
    const mode=e.target.closest('button')?.dataset.mode
    if(mode){stopTour();changeScene(mode)}
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')document.body.classList.remove('clean')
    if(/^(Key[WASD]|Arrow)/.test(e.code))stopTour()
  })
  $('view').addEventListener('pointerdown',stopTour)
  const joy=$('joy')
  function joystick(e){
    if(!joy.hasPointerCapture(e.pointerId))return
    const rect=joy.getBoundingClientRect()
    const dx=e.clientX-rect.x-rect.width/2,dy=e.clientY-rect.y-rect.height/2
    const r=Math.max(29,Math.hypot(dx,dy))
    stage.stick.x=dx/r
    stage.stick.y=dy/r
    joy.firstChild.style.transform=`translate(${dx*29/r}px,${dy*29/r}px)`
  }
  joy.onpointerdown=e=>{stopTour();stage.reset();joy.setPointerCapture(e.pointerId);joystick(e)}
  joy.onpointermove=joystick
  joy.onlostpointercapture=()=>{stage.reset();joy.firstChild.style.transform='none'}
}

function boot(){
  try{
    initHUD()
    stage=world($('view'),{onMove:move,onWalk:setRoom,onError:notify})
    let next
    try{next=store.load()}catch(e){notify(e.message);next=store.make()}
    openHouse(next)
    requestAnimationFrame(()=>{$('start').hidden=true})
    setInterval(poll,12000)
    const code=new URLSearchParams(location.hash.slice(1)).get('connect')
    if(code&&store.hosted){
      history.replaceState(null,'',location.pathname)
      safe(connect)({code})
    }
  }catch(e){
    console.error(e)
    $('start').innerHTML='<strong>无法打开 3D 空间</strong><p>请使用支持 WebGL 2 的浏览器，开启图形加速后重试。</p><button id="retry">重新加载</button>'
    bind('retry',()=>location.reload())
  }
}
boot()
