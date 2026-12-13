import {test} from 'node:test'
import assert from 'node:assert/strict'
import {demo} from '../src/life.js'
import {generate} from '../src/plan.js'
import {quoteProject, gear} from '../src/quote-model.mjs'
import {calculate,snapshot,quoteCSV} from '../src/quote-core.mjs'

test('3D 估量与定制场景共用设备，示例价须显式开启',()=>{
  const home={profile:demo, rooms:generate(demo)}
  const model=quoteProject(home)
  const sheet=calculate(model,gear)
  assert.equal(sheet.hasPrice,false)
  assert.equal(sheet.count,110)
  assert.equal(model.rooms.kid.type,'child')
  assert.equal(model.rooms.bed.type,'master')
  assert.equal(model.rooms.living.items.drape,2)
  assert.equal(Object.values(model.rooms).filter(r=>r.items.host).length,1)
  const priced=calculate({...model,demo:true},gear)
  assert.equal(priced.totalCents,8346490)
  home.quote={counts:{living:{spot:0,projector:2}},exclude:[['living','projector']]}
  home.customScenes=[{name:'生日',steps:[{room:'living',actions:{projector:1}}]}]
  const revised=quoteProject(home)
  assert.ok(!revised.rooms.living.items.spot)
  assert.equal(revised.rooms.living.items.projector,2)
  assert.match(quoteCSV(snapshot(revised,gear)),/生日/)
  assert.equal(home.rooms[0].items,undefined)
})
