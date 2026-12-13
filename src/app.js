import './show.css'
import {openQuote,quoteProject,gear} from './quote.js'
import {villa,program,asProgram,applyStep,design,narrationFor} from './show.js'
import {baseScenes} from '../studio/src/catalog.mjs'
import {floorGroups,floorHome} from './bridge.js'
import {speak,stopSpeech,speechSettings} from './speech.js'
import {icon,esc,btn} from './icons.js'
import {scenes,clockText,story,preferences} from './life.js'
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
  if(!remote&&!store.shared&&!designView){
    try{store.save(home)}
    catch(e){notify('未保存 · '+e.message)}
  }
}
function floor(large=false){
  const rs=home.rooms
  const x=Math.min(...rs.map(r=>r.x-r.w/2)),z=Math.min(...rs.map(r=>r.z-r.d/2))
  const w=Math.max(...rs.map(r=>r.x+r.w/2))-x,d=Math.max(...rs.map(r=>r.z+r.d/2))-z
  const linked=session?.seen||[]
  const points=linked.map(id=>rs.find(r=>r.id===id)).filter(Boolean).map(r=>`${r.x},${r.z}`).join(' ')
  const pad=.08
  return `<svg viewBox="${x-pad} ${z-pad} ${w+pad*2} ${d+pad*2}" class="plan" aria-hidden="true">${rs.map(r=>{
    const size=Math.min(w/22,r.w/(r.name.length+1),r.d*.55)
    return `<g data-go="${r.id}" class="${r.id===room.id?'selected':linked.includes(r.id)?'linked':''}"><rect x="${r.x-r.w/2}" y="${r.z-r.d/2}" width="${r.w}" height="${r.d}"/>${large?`<text x="${r.x}" y="${r.z}" font-size="${size}" text-anchor="middle" dominant-baseline="central">${esc(r.name)}</text>`:''}</g>`
  }).join('')}${large?'':`<polyline class="thread" points="${points}"/><g id="me"><path d="M0 -.7 .42 .43 0 .24 -.42 .43Z" fill="#fff" stroke="#5e442a" stroke-width=".065"/></g>`}</svg>`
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
  $('service').textContent=designView?home.source:remote?(offline?'服务中断':'常驻服务'):store.shared?'客户体验':home.source==='generated'?'样板布局':home.source==='image'?'图纸估算':'手工校准'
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
  desk()
  if(!connected&&!store.shared&&!designView){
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
let session,studio,designView,bank
const voices=()=>bank??=JSON.parse($('voices')?.textContent||'{}')
function switchLevel(id){
  if(!designView||home.rooms.some(r=>r.id===id))return
  const group=designView.groups.find(g=>g.ids.includes(id))
  if(!group)throw Error('找不到该步骤的楼层')
  const {data,style,floors}=designView
  const next=floors[group.key]??=floorHome(data,group.key,{},style)
  next.mode=home.mode
  next.hour=home.hour
  home=next
  stage.setHome(home)
  setRoom(stage.room)
}
function showStudio(section){
  if(store.shared||remote)throw Error('请从门店本机方案进入')
  stopTour()
  close()
  $('notice').hidden=true
  audio.toggle(false).catch(e=>notify(e.message))
  if(!studio){
    studio=document.createElement('iframe')
    studio.id='studioFrame'
    studio.title='设计师智能方案工作台'
    studio.allow='autoplay; fullscreen'
    const html=new TextDecoder().decode(Uint8Array.from(atob($('studio-data').textContent),s=>s.charCodeAt(0)))
    studio.srcdoc=html
    studio.onload=()=>studio.contentWindow.useNarration?.(voices().voice,voices().express)
    document.body.append(studio)
    window.showDesign=(data,tracks,style,index)=>{
      const groups=floorGroups(data),original=designView?.original||home
      const first=groups.find(g=>g.ids.includes(data.scenes[index]?.steps[0].room))||groups[0]
      const next=floorHome(data,first.key,{},style)
      designView={original,data,tracks,style,groups,floors:{[first.key]:next}}
      studio.hidden=$('studioExit').hidden=true
      openHouse(next)
      playDesign(index<data.scenes.length?index:0)
    }
    const back=document.createElement('button')
    back.id='studioExit'
    back.textContent='返回我的家'
    back.onclick=()=>{
      if(studio.contentWindow.canLeave&&!studio.contentWindow.canLeave()&&!confirm('有尚未保存的工作台修改。仍然离开？'))return
      studio.remove();studio=null;back.remove();delete window.showDesign
      if(designView){const original=designView.original;designView=null;openHouse(original)}
    }
    document.body.append(back)
  }
  studio.hidden=$('studioExit').hidden=false
  if(section!==undefined)studio.contentWindow.openSection(section)
}
function playDesign(i){
  const {data,tracks}=designView
  const s=data.scenes[i]
  const track=tracks[i]
  const matched=[...voices().voice,...voices().express].find(t=>JSON.stringify(t.lines)===JSON.stringify(track.lines))
  play(asProgram(s,matched||track))
}
function quote(){
  if(store.shared||remote)return
  if(designView?.sample){
    panel('双层样板间 · 示范报价','<p>仅供试算。报价与版本在返回原家时清除，正式留档请使用设计师工作台。</p><div id="quoteRoot"></div>',true)
    const estimate=designView.estimate??={...structuredClone(villa),demo:true,profile:{name:'林女士',area:400,budget:180000,floors:2}}
    cleanup=openQuote(estimate,$('quoteRoot'),()=>{throw Error('临时样板间不写入项目库')})
    return
  }
  if(designView)return showStudio(5)
  panel('报价单与跟进','<div id="quoteRoot"></div>',true)
  cleanup=openQuote(home,$('quoteRoot'),store.save)
}
function narration(){
  panel('场景讲解','<div id="voiceOptions"></div><p>场景介绍后，镜头随动作转到对应房间。切场会停止上一段。音乐与旁白分别控制。</p>')
  cleanup=speechSettings($('voiceOptions'),{track:voices().standard?.[0]||voices().voice?.[0],mood:'home'})
}
function playCustom(scene){
  const [a,b]=scene.steps
  const label=s=>home.rooms.find(r=>r.id===s?.room)?.name
  let track
  if(scene.steps.length===2&&!scene.silent){
    if(scene.name==='生日'&&label(a)==='客厅'&&label(b)==='餐厅'&&a.fx.k<=3200&&a.fx.music&&a.fx.b>0&&b.fx.b>0&&b.actions.pendant)track=voices().express[0]
    if(scene.name==='会客'&&label(a)?.startsWith('玄关')&&label(b)==='客厅'&&a.fx.b>0&&b.fx.b>0&&b.fx.music)track=voices().express[1]
  }
  play(asProgram(scene,track))
}
function library(){
  const list=designView?designView.data.scenes:home.customScenes||[]
  const rooms=designView?.data.rooms||quoteProject(home).rooms
  const tile=(s,i)=>`<button data-index="${i}"><span><b>${esc(s.name)}</b><small>${s.steps.map(step=>esc(rooms[step.room]?.name)).join(' → ')}</small></span></button>`
  panel('场景联动',`<div class="row"><button id="narration">${icon('sound')}旁白与试听</button>${!store.shared&&!remote&&!designView?.sample?'<button id="studio">设计师工作台</button>':''}</div>
  ${designView?'<p>按楼层和房间试演，轮廓为近似布局。请回工作台编辑动作和设备。</p>':`<h3>说说你想要的变化</h3><form id="rehearsal"><input id="sentence" required maxlength="240" aria-label="联动需求" value="先把餐厅吊灯调到四成，再把客厅空调设成二十五度，别放音乐"><div class="row"><button type="submit" class="primary">立即试演</button>${remote||store.shared?'':'<button type="submit" value="save">保存并试演</button>'}</div><div id="warning" role="status"></div></form>
  <div class="row" style="margin-top:10px">${['家里来客人了，欢迎一下','今天过生日，客厅和餐厅暖一点','春节聚会，打开节日模式','今晚加班晚归，别放音乐'].map((s,i)=>`<button data-wish="${s}">${['迎宾','生日','节日','晚归'][i]}</button>`).join('')}</div>`}
  <div id="sceneList">${list.length?'<h3>本案联动</h3><div class="grid">'+list.map(tile).join('')+'</div>':''}
  ${!designView&&!remote&&!store.shared?'<h3>双层样板间 · 8 场讲解</h3><p>临时进入 17 个空间的示范住宅，按步骤切换楼层。原方案会保留。</p><div class="grid">'+baseScenes.map((s,i)=>`<button data-villa="${i}">${icon('play')}${esc(s.name)}</button>`).join('')+'</div>':''}</div>`)
  bind('studio',()=>showStudio(designView?3:undefined))
  if(designView&&!designView.sample&&!store.shared){
    $('studio').insertAdjacentHTML('afterend','<button id="export3d" class="primary">导出客户 3D</button>')
    bind('export3d',()=>{
      if(!confirm('保留本案房名、轮廓、设备及演示文案，请先核对授权。不会附带访谈、报价或店内专用音轨。'))return
      const {data,tracks,style}=designView
      store.customer(home,{data:{...data,meta:{...data.meta,studio:false}},style,tracks:tracks.map(({lines})=>({lines}))})
    })
  }
  bind('narration',narration)
  for(const b of sheet.querySelectorAll('[data-wish]'))b.onclick=()=>{$('sentence').value=b.dataset.wish;$('rehearsal').requestSubmit()}
  if($('rehearsal'))$('rehearsal').onsubmit=safe(e=>{
    e.preventDefault()
    const {scene,warnings}=design($('sentence').value,home)
    if(!scene){$('warning').textContent=warnings.join(' ');return}
    if(warnings.length&&!confirm(warnings.join('\n')+'\n继续试演可用步骤？'))return
    if(e.submitter?.value==='save'){
      const before=home.customScenes||[]
      home.customScenes=[scene,...before.filter(s=>JSON.stringify(s.steps)!==JSON.stringify(scene.steps))].slice(0,40)
      try{store.save(home)}catch(err){home.customScenes=before;throw err}
    }
    close();playCustom(scene)
  })
  $('sceneList').onclick=safe(e=>{
    const b=e.target.closest('button');if(!b)return
    close()
    if(b.dataset.villa!==undefined){
      if(remote||store.shared)return
      const i=+b.dataset.villa,groups=floorGroups(villa)
      const next=floorHome(villa,'1',{name:'林女士'})
      designView={data:villa,tracks:voices().voice,style:'oak',groups,original:home,floors:{1:next},sample:true}
      openHouse(next);playDesign(i)
    }else if(designView)playDesign(+b.dataset.index)
    else playCustom(list[+b.dataset.index])
  })
}
function desk(){
  const sample=designView?.sample
  $('desk').innerHTML=btn('library','play','场景联动','场景联动')+btn('voice','sound','旁白与试听','旁白')+
    (store.shared||remote?'':btn('quote','book','报价单','报价单'))+
    (designView&&!store.shared?`<button id="returnPlan">${sample?'返回原家':'回工作台'}</button>`:'')
  bind('library',library);bind('voice',narration);bind('quote',quote)
  bind('returnPlan',()=>{
    if(!sample)return showStudio(3)
    const original=designView.original;designView=null;openHouse(original)
  })
  if($('design'))$('design').hidden=!!designView
  $('agent').hidden=!!designView
  $('tour').hidden=!!designView
  $('modes').hidden=!!designView
}
function stopTour(){
  clearTimeout(tourTimer);stopSpeech()
  session=null
  $('cue').hidden=true
  for(const id of ['prevCue','nextCue','replayCue','pauseCue','route'])$(id).onclick=null
  document.body.classList.remove('playing')
  audio.duck(false)
  if(home){home.tour=false;status();$('mini').innerHTML=floor();stage?.refresh()}
}
function changeScene(mode,record=true,done){
  play(program(home,mode,voices()),record,done)
}
function play(show,record=false,done){
  stopTour()
  const {mode,target,steps}=show
  const owner=session={show,pos:0,paused:false,seen:[],snapshots:new Map()}
  home.tour=!!done
  home.hour=target?.hour??scenes[mode][1]
  home.mode=mode
  home.adjusted=true
  stage.reset()
  audio.scene(mode)
  audio.duck(true)
  if(show.silent||designView?.data.meta.music===false)audio.toggle(false).catch(e=>notify(e.message))
  if(show.first)enter(show.first,mode==='movie')
  if(record)send({type:'scene',mode}).catch(e=>notify('管家未同步 · '+e.message))
  $('cue').hidden=false;document.body.classList.add('playing')
  const names=id=>designView?.data.rooms[id].name||home.rooms.find(r=>r.id===id).name
  function remember(){
    if(!owner.snapshots.has(home))owner.snapshots.set(home,structuredClone(home.devices))
  }
  remember()
  function go(n){
    if(session!==owner)return
    clearTimeout(tourTimer);stopSpeech();owner.paused=false
    if(n>=steps.length+2){
      if(target){home.devices=target.devices;home.adjusted=false}
      save();stopTour();done?.();return
    }
    owner.pos=n
    const step=steps[n-2]
    if(step){
      switchLevel(step.room)
      remember()
      if(target)stage.prepareCue(step.room,step.fx)
      const r=applyStep(home,step)
      if(!owner.seen.includes(r.id))owner.seen.push(r.id)
      if(step.fx?.music===1&&!show.silent&&!preferences(home.profile).quiet&&designView?.data.meta.music!==false)audio.toggle(true).catch(e=>notify(e.message))
      if(step.fx?.music===0)audio.toggle(false).catch(e=>notify(e.message))
      enter(r.id,mode==='movie'&&r.type==='living')
    }
    status();stage.refresh()
    const {line,track,index}=narrationFor(show,n,room,voices())
    $('cueTitle').textContent=show.name+'　/　'+(n===0?'场景介绍':n===1?'开始体验':`${n-1} / ${steps.length}　${names(step.room)}`)
    $('cueText').textContent=line
    $('cueDetail').textContent=step?[step.brief,...Object.entries(step.actions||{}).map(([k,v])=>(gear[k]?.[0]||k)+' · '+v)].join('　'):n===0&&line!==show.intro?show.intro:'镜头会跟随联动顺序进入下一个房间。'
    $('route').innerHTML=steps.map((s,i)=>`<button data-step="${i+2}" class="${i+2===n?'now':i+2<n?'done':''}">${i+2<n?'✓':i+1} ${esc(names(s.room))}</button>`).join(' → ')
    $('route').querySelector('.now')?.scrollIntoView({block:'nearest',inline:'nearest'})
    $('nextCue').textContent=n<2?'跳过介绍':n===steps.length+1?'完成':'下一步'
    $('pauseCue').textContent='暂停'
    $('prevCue').disabled=n===0
    const onStatus=result=>{$('cueSound').textContent=result==='spoken'?'神经配音':'字幕'}
    const result=speak(line,status=>{
      if(session===owner&&!owner.paused)tourTimer=setTimeout(()=>go(n+1),status==='spoken'?420:280)
    },{track,index,onStatus,mood:mode,silent:/静音|怕吵|睡着|浅眠|别吵|安静|睡了|不吵/.test(home.profile.needs)})
    onStatus(result)
  }
  $('route').onclick=e=>{const value=e.target.closest('button')?.dataset.step;if(value)seek(+value)}
  function seek(n){
    for(const [level,devices] of owner.snapshots)level.devices=structuredClone(devices)
    owner.seen=[]
    for(let i=2;i<n;i++){
      const s=steps[i-2];switchLevel(s.room);remember();applyStep(home,s)
      if(!owner.seen.includes(s.room))owner.seen.push(s.room)
    }
    go(n)
  }
  $('prevCue').onclick=()=>seek(Math.max(0,owner.pos-1))
  $('nextCue').onclick=()=>go(Math.max(2,owner.pos+1))
  $('pauseCue').onclick=()=>{
    if(owner.paused)return go(owner.pos)
    owner.paused=true;clearTimeout(tourTimer);stopSpeech();$('pauseCue').textContent='续播本段'
  }
  $('stopCue').onclick=stopTour
  $('replayCue').onclick=()=>seek(0)
  go(0)
}
function tour(){
  if(home.tour)return stopTour()
  const route=['morning','away','home','dinner','read','movie','sleep']
  let i=0
  const next=()=>i<route.length?changeScene(route[i++],false,next):stopTour()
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
  ${designView?`<div class="row">${designView.groups.map(g=>`<button data-level="${g.ids[0]}">${g.label}</button>`).join('')}</div>`:''}
  <h3>探索空间</h3><p>按住画面拖动环视，点击地面前进。键盘 W A S D 控制行走，左右方向键转身。触屏可拖动左侧摇杆。点亮的圆标可以调节设备。</p>
  <div class="row"><button id="panorama">重置视角</button><button id="clean">沉浸观看</button></div>`)
  $('largeMap').parentElement.querySelectorAll('[data-go]').forEach(el=>el.onclick=()=>jump(el.dataset.go))
  for(const b of sheet.querySelectorAll('[data-level]'))b.onclick=()=>{switchLevel(b.dataset.level);jump(b.dataset.level)}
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
  if(designView){
    $('examples').previousElementSibling.remove()
    $('examples').previousElementSibling.remove()
    $('examples').remove()
    $('restore').hidden=true
    return
  }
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
  if(document.hidden||waiting||!home||designView||studio)return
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
  <nav id="desk" class="glass"></nav>
  <section id="cue" hidden><div id="cueTop"><strong id="cueTitle"></strong><span id="cueSound"></span><button id="stopCue">结束</button></div>
  <div id="route"></div><div id="cueText" aria-live="polite"></div><div id="cueDetail"></div>
  <div id="cueNav"><button id="replayCue">重播</button><button id="prevCue">上一步</button><button id="pauseCue">暂停</button><button id="nextCue">下一步</button></div></section>
  <div id="spots">${['light','curtain','temp'].map(k=>`<button id="spot-${k}" hidden>${icon(k)}</button>`).join('')}</div>
  <button id="mini" class="glass" aria-label="全屋地图"></button>
  <div id="greeting"><div class="tag"><i></i>我的未来家<span> / </span><span id="service"></span></div><h1 id="welcome"></h1><div id="line"></div></div>
  <div id="help"><span>W A S D</span> 移动　·　拖动环视　·　点击地面行走</div>
  <div id="joy" aria-label="行走摇杆"><i></i></div>
  <button id="tour" class="glass"></button>
  <nav id="modes" class="glass" aria-label="生活场景">${Object.entries(scenes).map(([k,[name,,,key]])=>`<button data-mode="${k}">${icon(key)}${name}</button>`).join('')}</nav>
  <button class="glass" id="agent"><i class="orb"></i><span>千千管家</span><b id="count"></b></button>
  ${btn('show','close','退出沉浸观看')}`
  desk()
  bind('agent',family)
  bind('location',map)
  bind('mini',map)
  bind('tune',()=>controls())
  bind('climate',()=>controls('hour'))
  bind('show',()=>document.body.classList.remove('clean'))
  for(const k of ['light','curtain','temp'])bind('spot-'+k,()=>controls(k))
  bind('design',()=>{
    cleanup=designer({$,panel,bind,close,home,safe,notify,remote,openHouse})
    if(!remote){$('files').insertAdjacentHTML('afterend','<p><button id="openStudio" class="primary">设计师工作台 · 访谈、双层户型与场景编辑</button></p><small>独立项目库，适合从接待到报价的完整流程。</small>');bind('openStudio',()=>showStudio())}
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
    if(e.key==='Escape'){stopTour();document.body.classList.remove('clean')}
    if(/^(Key[WASD]|Arrow)/.test(e.code))stopTour()
  })
  $('view').addEventListener('pointerdown',stopTour)
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&session&&!session.paused)$('pauseCue').click()})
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
    if(store.shared&&next.edition){
      const {data,style,tracks}=next.edition
      const groups=floorGroups(data),group=groups.find(g=>g.ids.includes(next.rooms[0].id))
      designView={data,style,tracks,groups,floors:{[group.key]:next}}
    }
    openHouse(next)
    if(designView)library()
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
