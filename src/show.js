import scripts from './scripts.json' with {type:'json'}
import {simulate,story,preferences} from './life.js'
import {baseScenes,baseRooms} from '../studio/src/catalog.mjs'
import {compileIntent,analyzeInterview} from '../studio/src/intent.mjs'
import {quoteProject} from './quote-model.mjs'
export const villa={rooms:baseRooms,scenes:baseScenes,meta:{demo:true,music:true}}
export function design(text,home){
  return compileIntent(text,quoteProject(home).rooms,analyzeInterview(home.profile.needs,home.profile))
}
export function program(home,mode,voices){
  const target={profile:home.profile,rooms:home.rooms}
  const first=simulate(target,mode)
  const [name,intro,transition,...route]=scripts[mode]
  const personal=preferences(home.profile)
  const steps=[]
  const standard=!(mode==='home'&&personal.late)&&!(mode==='read'&&!personal.child)&&!(mode==='sleep'&&personal.elder)
  for(const [type,label,text] of route){
    const r=home.rooms.find(x=>x.type===type)
    if(!r)continue
    const {light:b,temp:t,curtain:cur}=target.devices[r.id]
    const brief=`灯光 ${b}%`+(r.windows.length?` · 窗帘 ${cur}%`:'')+` · ${t}℃`
    const line=standard&&r.name===label&&(r.windows.length||!/窗帘/.test(text))?text:`${r.name}，灯光${b?'调到'+b+'%':'关闭'}。`
    steps.push({room:r.id,brief,line,fx:{b,t,cur},index:route.findIndex(v=>v[0]===type)+2})
  }
  if(!steps.some(x=>x.room===first)){
    const r=home.rooms.find(x=>x.id===first),d=target.devices[first]
    steps.push({room:first,brief:'灯光 '+d.light+'%',line:`${r.name}，灯光调至${d.light}%。`,fx:{b:d.light,t:d.temp,cur:d.curtain}})
  }
  return {name,mode,first,intro:standard?intro:story(target)[1],transition,steps,target,track:standard?voices.standard?.[Object.keys(scripts).indexOf(mode)]:null}
}
export function asProgram(scene,track){
  const mode=Object.entries({movie:/观影/,morning:/晨起|起床/,dinner:/用餐|晚餐|生日|节日/,sleep:/睡眠|晚安|起夜/,away:/离家/,read:/阅读/}).find(([,pattern])=>pattern.test(scene.name))?.[0]||'home'
  return {...scene,mode,track,intro:track?.lines[0]||scene.intro,transition:track?.lines[1]||'来，咱们一起看看。',steps:scene.steps.map((s,i)=>({...s,line:track?.lines[i+2],index:i+2}))}
}
export function applyStep(home,step){
  const room=home.rooms.find(r=>r.id===step.room)
  if(!room)throw Error('当前户型缺少联动房间')
  const d=home.devices[step.room]
  for(const [key,field,min,max] of [['b','light',0,100],['cur','curtain',0,100],['t','temp',16,30],['k','kelvin',1800,7000]]){
    const val=step.fx?.[key]
    if(Number.isFinite(val)&&val>=min&&val<=max&&(field!=='curtain'||room.windows.length))d[field]=val
  }
  return room
}

// Custom sentences select only lines that hold for this device and step.
// Values and room names are still shown verbatim in the action card.
export function narrationFor(show,n,room,bank){
  const step=show.steps[n-2]
  const exact=n===0?show.intro:n===1?show.transition:step.line
  const index=step?.index??n
  if(show.track?.src&&exact&&show.track.lines[index]===exact)return {track:show.track,index,line:exact}
  const pick=(group,index)=>{
    const track=bank.flex[group]
    return {track,index,line:track.lines[index]}
  }
  if(n===0){
    const custom={生日:4,会客:5,欢迎:5,节日:6,晚归:1,起夜:7,回家:0,阅读:2,晚安:1,睡眠:1}
    return Object.hasOwn(custom,show.name)?pick(3,custom[show.name]):pick(0,0)
  }
  if(n===1)return pick(0,1)
  const {b,t,k,cur,music}=step.fx||{}
  if(b===40)return pick(2,9)
  if(t===25&&b==null)return pick(2,room.name==='客厅'?11:10)
  if(b===0)return pick(1,3)
  if(b>0&&b<=15)return pick(1,2)
  if(music===1&&!show.silent)return pick(1,10)
  if(k<=3000&&b>0)return pick(1,4)
  if(k>=4500&&b>0)return pick(1,5)
  if(cur!=null&&room.windows.length)return pick(1,cur===0?6:cur===100?7:8)
  if(t!=null)return pick(1,9)
  if(b>0)return pick(1,1)
  if(music===0)return pick(1,11)
  const rooms={客厅:0,餐厅:1,主卧:2,厨房:3,玄关:4,书房:5,儿童房:6,卫生间:7,阳台:8}
  if(Object.hasOwn(rooms,room.name))return pick(2,rooms[room.name])
  return pick(0,n===2?2:n===show.steps.length+1?5:4)
}
