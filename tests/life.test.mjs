import assert from 'node:assert/strict'
import test from 'node:test'
import {preferences,demo,scenes,simulate,story,clockText} from '../src/life.js'
import {generate,prepare} from '../src/plan.js'
import {createFamily,dispatch} from '../src/family.js'

function setup(fields={}){
  const profile={...demo,...fields}
  const rooms=generate(profile)
  return {profile,rooms,family:createFamily(profile,Date.now(),{rooms,source:'generated'})}
}

test('晚归与长辈起夜分别改变照明，安静偏好和温度从访谈提取',()=>{
  const home=setup({members:'孩子、外婆',needs:'孩子睡了，经常很晚回家，设定２５℃，尽量节能'})
  assert.deepEqual(preferences(home.profile),{child:true,elder:true,quiet:true,late:true,temp:25,green:true})
  assert.equal(simulate(home,'home'),'living')
  assert.equal(home.hour,22)
  assert.equal(home.devices.entry.light,20)
  assert.deepEqual(home.devices.bed,{light:0,curtain:0,temp:25})
  const {roomId}=home.family.tasks.find(t=>t.agent==='health').action
  assert.equal(home.rooms.find(r=>r.id===roomId).name,'长辈房')
  simulate(home,'sleep')
  assert.equal(home.devices.bath.light,15)
  assert.equal(home.devices.entry.light,15)
  const guest=setup({members:'无孩',needs:'每月省120度电，温度35度'})
  simulate(guest,'sleep')
  assert.equal(guest.devices.bath.light,0)
  assert.equal(guest.devices.bed.temp,24)
})
test('七个场景切换，亲子和独自阅读选房，离家、没有外窗和没有客厅的户型均可体验',()=>{
  const home=setup()
  assert.equal(Object.keys(scenes).length,7)
  for(const mode of Object.keys(scenes)){
    const id=simulate(home,mode)
    assert.ok(home.rooms.find(r=>r.id===id))
    assert.ok(story(home).every(Boolean))
    for(const room of home.rooms){
      const v=home.devices[room.id]
      if(!room.windows.length)assert.equal(v.curtain,0)
      if(mode==='away')assert.deepEqual([v.temp,v.light],[28,0])
    }
  }
  assert.equal(simulate(home,'read'),'kid')
  const solo=setup({members:'一个人',needs:'阅读'})
  assert.equal(simulate(solo,'read'),'study')
  assert.equal(clockText(7.25),'07:15')
  solo.rooms=prepare(solo.rooms.filter(r=>r.type==='bed').slice(0,1))
  assert.equal(simulate(solo,'movie'),solo.rooms[0].id)
})
test('完整房名与编号对应，卧室歧义或多房指令不猜测，带数字的房名不干扰目标数值',()=>{
  const {family}=setup({members:'父母',needs:'',bedrooms:4})
  const ask=text=>dispatch(family,{type:'say',text}).tasks[0]
  for(const r of family.plan.rooms.filter(r=>r.type==='bed')){
    assert.deepEqual(ask(r.name+'灯调到40%').action,{roomId:r.id,roomType:'bed',light:40})
  }
  assert.throws(()=>ask('卧室开灯'),/房间/)
  assert.throws(()=>ask('次卧和主卧开灯'),/房间/)
  family.plan.rooms.at(-1).name='卧室 2'
  assert.equal(ask('卧室 2空调调到26度').action.temp,26)
  family.plan.rooms.at(-1).name='主卧'
  assert.throws(()=>ask('主卧开灯'),/同名/)
})
test('更换接手人不丢掉提醒，重算分工，禁止对未接手或结案任务交接',()=>{
  const now=Date.parse('2026-12-13T17:00:00+08:00')
  let {family}=setup()
  const send=event=>family=dispatch(family,event,now)
  for(const job of ['陪外婆复查','接孩子']){
    send({type:'say',text:'明天 17:30 提醒我'+job})
    const id=family.tasks[0].id
    assert.throws(()=>send({type:'reassign',id,owner:'小北'}))
    send({type:'accept',id,owner:'小南'})
  }
  const {id,dueAt}=family.tasks[0]
  const transfer=owner=>send({type:'reassign',id,owner})
  assert.match(family.log[0].text,/时间重叠/)
  for(const name of [' ','小南','新'.repeat(21)])assert.throws(()=>transfer(name))
  transfer('小北')
  assert.equal(family.tasks[0].dueAt,dueAt)
  assert.match(family.log[0].text,/小南交给小北/)
  assert.ok(family.tasks.every(t=>!t.detail.includes('分担')))
  assert.match(dispatch(family,{type:'tick'},dueAt).log.slice(0,2).map(e=>e.text).join(' '),/小北，到时间了/)
  send({type:'done',id})
  assert.throws(()=>transfer('小南'))
})
test('看分工依照家庭真实待办排序，不增加任务，交接后总结随之变化',()=>{
  let {family}=setup()
  const send=event=>family=dispatch(family,event)
  const ask=()=>send({type:'say',text:'看看分工'}).log[0].text
  const count=family.tasks.length
  assert.match(ask(),/进行中 0 件/)
  for(const text of ['明天 12:00 提醒我买菜','明天 09:00 提醒我看书']){
    send({type:'say',text})
    send({type:'accept',id:family.tasks[0].id,owner:'小雅'})
  }
  assert.match(ask(),/小雅 2 件.*09:00.*需要帮忙/)
  send({type:'reassign',id:family.tasks[0].id,owner:'小江'})
  assert.match(ask(),/小江 1 件.*小雅 1 件.*小江负责/)
  assert.equal(family.tasks.length,count+2)
})
