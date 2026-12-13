import * as T from 'three'
import {furnish} from './interior.js'
import {pieces,roomAt,step,spawn} from './walk.js'

function shell(group,room,style){
  const walls=group.userData.walls=[]
  for(const side of 'NSWE'){
    const ns='NS'.includes(side)
    const distance=(ns?room.d:room.w)/2
    const sign='NW'.includes(side)?-1:1
    for(const {mid,len,y,h,kind} of pieces(room,side)){
      const color=kind==='wood'?0x805e48:style==='cream'?0xf8f1e7:style==='walnut'?0xd4c8b8:0xeee4d5
      const thick=kind==='wood'?.085:.06
      const mesh=new T.Mesh(new T.BoxGeometry(ns?len:thick,h,ns?thick:len),new T.MeshStandardMaterial({color}))
      const plane=sign*(distance-.03)
      mesh.position.set(ns?mid:plane,y,ns?plane:mid)
      group.add(mesh)
      walls.push(mesh)
    }
  }
  return [...walls]
}

function cleanup(group){
  const resources=new Set()
  group.traverse(o=>{
    if(o.geometry)resources.add(o.geometry)
    for(const m of [o.material].flat().filter(Boolean)){
      resources.add(m)
      for(const item of Object.values(m)) if(item?.isTexture)resources.add(item)
    }
  })
  for(const r of resources)r.dispose()
}

export function world(canvas,{onMove,onWalk,onError}){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(62,1,.035,160)
  camera.rotation.order='YXZ'
  const sun=new T.DirectionalLight(0xffe2c6,1)
  sun.position.set(-4,6,-5)
  const sky=new T.HemisphereLight(0xfff7ef,0xcdb399,1.7)
  scene.add(sun,sky)
  scene.background=new T.Color(0xeac19a)
  const key=new Set(), stick={x:0,y:0}
  const target=new T.Vector3(),projection=new T.Vector3()
  const ray=new T.Raycaster(),ground=new T.Plane(new T.Vector3(0,1,0),0)
  let rooms=[],current,drag,goal=null,walk=0,then=0,game,blocked=false,mode,eye=1.47,dirty=true
  let sx=0,sy=0,angle=0,elevation=0
  const clamp=T.MathUtils.clamp
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(w<1||h<1)return
    renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(3000000/(w*h))))
    renderer.setSize(w,h,false)
    camera.aspect=w/h
    camera.fov=clamp(73-10*(w/h-1),56,85)
    camera.updateProjectionMatrix()
    dirty=true
  }
  new ResizeObserver(resize).observe(canvas)
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault(); blocked=true; onError('显卡连接中断，正在尝试恢复。')})
  canvas.addEventListener('webglcontextrestored',()=>{blocked=false;dirty=true})
  function setHome(home){
    for(const r of rooms){
      r.art.dispose?.()
      cleanup(r.group)
      scene.remove(r.group)
    }
    game=home
    rooms=home.rooms.map(room=>{
      const group=new T.Group()
      group.position.set(room.x,0,room.z)
      const originals=shell(group,room,home.profile.style)
      const art=furnish(group,room,home.profile)
      for(const m of originals)if(m.parent!==group){m.geometry.dispose();m.material.dispose()}
      scene.add(group)
      return {...room,group,art,obstacles:art.obstacles,values:{kelvin:3300,...home.devices[room.id],hour:home.hour}}
    })
    resize()
    enter((rooms.find(r=>r.type==='living')||rooms[0]).id)
  }
  function enter(id,watch=false){
    const r=rooms.find(r=>r.id===id)
    if(!r)return
    current=r
    goal=null
    const tv=watch && r.art.seat && r.art.tv
    const {x,z}=tv?{x:r.x+r.art.seat.x,z:r.z+r.art.seat.z}:spawn(r,rooms)
    eye=tv?1.16:1.47
    camera.position.set(x,eye,z)
    camera.lookAt(r.x+(tv?tv.x:(r.type==='kitchen'?.15:-.08)*r.w),tv?tv.y:1.23,r.z+(tv?tv.z:-.1*r.d))
    angle=camera.rotation.y
    elevation=camera.rotation.x
    dirty=true
    if(!reduced)canvas.animate([{opacity:.25},{opacity:1}],{duration:320})
    sx=sy=0
  }
  function mouseDown(e){
    if(e.button!==0||drag)return
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,dist:0}
    goal=null
  }
  canvas.addEventListener('pointerdown',mouseDown)
  canvas.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    drag.dist+=Math.abs(dx)+Math.abs(dy)
    drag.x=e.clientX
    drag.y=e.clientY
    const s=1.6/Math.min(canvas.clientHeight,canvas.clientWidth)
    angle+=dx*s
    elevation=clamp(elevation+dy*s,-1.32,1.25)
    dirty=true
  })
  canvas.addEventListener('pointercancel',()=>drag=null)
  canvas.addEventListener('pointerup',e=>{
    if(drag?.id!==e.pointerId)return
    if(drag.dist<7){
      ray.setFromCamera({x:2*e.clientX/canvas.clientWidth-1,y:1-2*e.clientY/canvas.clientHeight},camera)
      if(ray.ray.intersectPlane(ground,target) && target.distanceTo(camera.position)<10)goal=target
    }
    drag=null
  })
  function reset(){key.clear();stick.x=stick.y=0;goal=drag=null;sx=sy=0}
  window.addEventListener('blur',reset)
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]')||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return
    if(/^(Key[WASD]|Arrow(Left|Right|Up|Down))$/.test(e.code)){
      e.preventDefault()
      key.add(e.code)
      goal=null
    }
  })
  window.addEventListener('keyup',e=>key.delete(e.code))
  const pressed=k=>Number(key.has(k))
  function move(dt){
    if(game.tour&&!reduced){angle+=dt*.044;dirty=true}
    const turn=pressed('ArrowLeft')-pressed('ArrowRight')
    angle+=turn*dt*1.63
    if(turn)dirty=true
    let f=pressed('KeyW')+pressed('ArrowUp')-pressed('KeyS')-pressed('ArrowDown')-stick.y
    const right=pressed('KeyD')-pressed('KeyA')+stick.x
    const pos=camera.position
    const n=1.68/Math.max(1,Math.hypot(f,right))
    let vx=n*(right*Math.cos(angle)-f*Math.sin(angle)),vz=-n*(right*Math.sin(angle)+f*Math.cos(angle))
    if(goal){
      const d=Math.hypot(goal.x-pos.x,goal.z-pos.z)
      if(d<.11)goal=null
      else{vx=1.7*(goal.x-pos.x)/d;vz=1.7*(goal.z-pos.z)/d}
    }
    sx=T.MathUtils.damp(sx,vx,18,dt)
    sy=T.MathUtils.damp(sy,vz,18,dt)
    const walking=Math.hypot(sx,sy)>.025
    if(walking){
      if(eye<1.3){enter(current.id);return}
      const {x,z}=pos
      step(rooms,pos,sx*dt,sy*dt)
      if(Math.hypot(x-pos.x,z-pos.z)<.001)goal=null
      else{
        walk+=dt*9
        const next=roomAt(rooms,pos.x,pos.z)
        if(next!==current){current=next;onWalk(next.id)}
        dirty=true
      }
    }
    pos.y=eye+(walking&&!reduced?.021*Math.sin(walk):0)
    camera.rotation.set(elevation,angle,0,'YXZ')
  }
  function render(now){
    if(!current||blocked||document.hidden)return
    const dt=clamp((now-then)/1000,.001,.06)
    if(now-then<15)return
    then=now
    move(dt)
    let changing=dirty||mode!==game.mode
    mode=game.mode
    for(const r of rooms){
      const v=r.values
      for(const k of ['light','curtain','temp','hour','kelvin']){
        const end=k==='hour'?game.hour:(game.devices[r.id][k]??3300)
        if(v[k]===end)continue
        changing=true
        v[k]=reduced||Math.abs(end-v[k])<.04?end:T.MathUtils.damp(v[k],end,k==='curtain'?3:6,dt)
      }
      if(changing||mode==='movie')r.art.update({...v,mode},now/1000)
    }
    if(!changing&&mode!=='movie')return
    const {hour,light,curtain}=current.values
    const day=clamp((19.8-hour)/2,0,1)*clamp((hour-5)/2,0,1)
    sun.intensity=day*(.35+curtain*.011)
    sky.intensity=.3+day*(.55+curtain*.008)+light*.009
    renderer.render(scene,camera)
    if(dirty)onMove(current.id,camera.position.x,camera.position.z,angle)
    dirty=false
  }
  renderer.setAnimationLoop(render)
  function project(){
    if(!current)return []
    return current.art.hotspots.map(h=>{
      const p=projection.set(h.x+current.x,h.y,h.z+current.z).project(camera)
      return {...h,left:(p.x+1)*50,top:(1-p.y)*50,visible:p.z<1&&p.z>0&&Math.abs(p.x)<.88&&p.y<.62&&p.y>-.39}
    })
  }
  // Replaying an unchanged target animates the render values only. Do not
  // persist staging values into the household or the exported customer file.
  function prepareCue(id,fx){
    const v=rooms.find(r=>r.id===id)?.values
    if(!v||reduced)return
    if(Math.abs(v.light-fx.b)<1)v.light=fx.b>40?12:55
    if(fx.cur!=null&&Math.abs(v.curtain-fx.cur)<1)v.curtain=fx.cur>50?20:80
    dirty=true
  }
  return {setHome,enter,reset,stick,project,prepareCue,refresh(){dirty=true},get room(){return current?.id}}
}
