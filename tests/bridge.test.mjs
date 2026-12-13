import test from 'node:test'
import assert from 'node:assert/strict'
import {baseRooms} from '../src/quote-catalog.mjs'
import {maxRooms} from '../src/plan.js'

// projects.js checks the hosting context on import. No storage or network
// is provided. A side effect in floorHome would fail this preview test.
globalThis.document={getElementById:()=>null}
globalThis.location={protocol:'file:'}
const {floorGroups,floorHome}=await import('../src/bridge.js')
delete globalThis.document
delete globalThis.location

const square=(x,z,w,d)=>[x+','+z,(x+w)+','+z,(x+w)+','+(z+d),x+','+(z+d)].join(' ')
const room=(type,outline,area=16)=>({floor:1,name:'空间',type,outline,area})

function assertConnected(home){
  assert.equal(home.rooms.length,Object.keys(home.devices).length)
  assert.equal(home.rooms.reduce((n,r)=>n+r.doors.length,0),2*(home.rooms.length-1))
  for(const r of home.rooms){
    assert.ok(r.w>=1.25 && r.d>=1.25)
    assert.ok(home.devices[r.id])
  }
}

test('两层异形轮廓逐层生成，原方案、未计价室外空间及房间编号保留',()=>{
  const data={rooms:structuredClone(baseRooms),limits:{quiet:true}}
  const before=structuredClone(data)
  const levels=floorGroups(data)
  assert.deepEqual(levels.map(g=>[g.key,g.ids.length]),[['1',9],['2',8]])
  const profile={name:'苏女士',members:'夫妻和孩子',focus:'节能',text:'夜班',area:400,budget:'75000',address:'不带入'}
  const first=floorHome(data,1,profile,'法式奶油')
  const second=floorHome(data,'2',profile,'意式轻奢')
  assertConnected(first)
  assertConnected(second)
  assert.equal(first.profile.style,'cream')
  assert.equal(second.profile.style,'walnut')
  assert.equal(first.profile.budget,75000)
  assert.equal(first.profile.address,undefined)
  assert.match(first.profile.needs,/静音.*节能.*夜班/)
  assert.match(first.source,/近似/)
  assert.equal(first.hour,22)
  const rooms=Object.fromEntries([...first.rooms,...second.rooms].map(r=>[r.id,r]))
  assert.deepEqual(Object.keys(rooms).sort(),Object.keys(baseRooms).sort())
  assert.ok(rooms.garden.x<rooms.living.x && rooms.living.x<rooms.dining.x)
  assert.ok(rooms.cinema.z<rooms.living.z)
  assert.ok(rooms.study.z<rooms.balcony.z)
  assert.ok(Math.abs(rooms.living.w*rooms.living.d-58)<.01)
  assert.equal(rooms.child.type,'kid')
  assert.equal(rooms.master.type,'bed')
  assert.deepEqual(data,before)
})

test('标定矩形保持朝向与面积，分离的坐标也能拟合出相邻墙',()=>{
  const data={rooms:{living:room('living',square(20,60,800,400),32),
    child_2:room('child',square(820,60,400,400))}}
  const exact=floorHome(data,'1')
  assertConnected(exact)
  assert.equal(exact.rooms[0].w,8)
  assert.equal(exact.rooms[1].w,4)
  assert.equal(exact.rooms[1].id,'child_2')
  assert.equal(exact.rooms[1].x-exact.rooms[0].x,6)
  data.rooms.child_2.outline=square(900,60,400,400)
  const loose=floorHome(data,'1')
  assertConnected(loose)
  assert.ok(loose.rooms[1].x>loose.rooms[0].x)
})

test('狭长走廊保持横向连通，相邻墙体一起缩放',()=>{
  const data={rooms:{
    living:room('living',square(0,0,400,400)),
    stairs:room('stairs',square(0,400,400,50),2),
    study:room('study',square(0,450,400,400))
  }}
  const home=floorHome(data,1)
  assertConnected(home)
  const hall=home.rooms.find(r=>r.id==='stairs')
  assert.equal(hall.type,'entry')
  assert.equal(hall.doors.length,2)
  assert.ok(hall.w>hall.d)
  assert.ok(Math.abs(home.rooms.reduce((s,r)=>s+r.w*r.d,0)-34)<.01)
})

test('同层二十间按相对位置分区，区号可回读，无遗漏或重复',()=>{
  const rooms=Object.fromEntries(Array.from({length:20},(_,i)=>[
    'study_'+i, room('study',square(i%5*400,Math.floor(i/5)*400,400,400))
  ]))
  const data={rooms}
  const groups=floorGroups(data)
  assert.deepEqual(groups.map(g=>g.key),['1','1-2'])
  const visited=[]
  for(const group of groups){
    const home=floorHome(data,group.key)
    assertConnected(home)
    assert.ok(home.rooms.length<=maxRooms)
    assert.deepEqual(home.rooms.map(r=>r.id),group.ids)
    visited.push(...group.ids)
  }
  assert.deepEqual(visited.sort(),Object.keys(rooms).sort())
})

test('空楼层、退化轮廓与不安全的编号均须拒绝',()=>{
  assert.throws(()=>floorGroups({rooms:{}}),/房间/)
  assert.throws(()=>floorHome({rooms:baseRooms},3),/这层/)
  assert.throws(()=>floorHome({rooms:{living:room('living','1,2 1,2 1,2')}},1),/轮廓/)
  assert.throws(()=>floorGroups({rooms:{constructor:room('living',square(0,0,100,100))}}),/编号/)
})
