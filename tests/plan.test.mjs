import test from 'node:test'
import assert from 'node:assert/strict'
import { bounds, detectPlan, fitArea, generate, prepare, rectangle } from '../src/plan.js'

const same = (a, b) => Math.abs(a - b) < .0002
const area = rooms => rooms.reduce((sum, r) => sum + r.w * r.d, 0)
function checkDoors(rooms) {
  const reverse = { N: 'S', E: 'W', S: 'N', W: 'E' }
  let n = 0
  const seen = new Set([rooms[0]])
  for (const room of seen) for (const door of room.doors) {
    n++
    const side = door.side, opposite = reverse[side]
    const axis = 'NS'.includes(side) ? 'x' : 'z'
    const length = axis === 'x' ? room.w : room.d
    assert.ok(door.width >= .7498 && Math.abs(door.offset) + door.width / 2 < length / 2 - .249)
    assert.ok(!room.windows.includes(side))
    const matches = rooms.filter(other => other !== room && same(bounds(room)[side], bounds(other)[opposite]) &&
      other.doors.some(d => d.side === opposite && door.width === d.width &&
        same(d.offset + other[axis], door.offset + room[axis])))
    assert.equal(matches.length, 1)
    seen.add(matches[0])
  }
  assert.equal(seen.size, rooms.length)
  assert.equal(n, (rooms.length - 1) * 2)
}

test('120 ㎡ 三室按家庭习惯配房，首个视角朝向客厅两面外窗', () => {
  const rooms = generate({ members: '一家三口，女儿 6 岁', needs: '想居家办公' })
  assert.deepEqual(rooms.map(r => r.type), ['living', 'dining', 'kitchen', 'bath', 'entry', 'bed', 'kid', 'study'])
  assert.deepEqual(rooms[0].windows, ['N', 'W'])
  assert.deepEqual(rooms[0].doors.map(d => d.side).sort(), ['E', 'S'])
  assert.equal(rooms[0].w, 6.4)
  assert.equal(rooms[0].d, 5.4)
  assert.ok(same(area(rooms), 120))
  assert.deepEqual(prepare(rooms), rooms)
  const alt = generate({ bedrooms: 2, members: '父母，无孩', needs: '不要儿童房' })
  assert.equal(alt.at(-1).name, '长辈房')
  assert.ok(!alt.some(r => r.type === 'kid'))
})

test('35 至 400 ㎡ 每档整数面积与一至四室组合均有成对门洞且连通', () => {
  for (let a = 35; a <= 400; a++) for (let bedrooms = 1; bedrooms <= 4; bedrooms++) {
    const rooms = generate({ area: a, bedrooms })
    assert.ok(Math.abs(area(rooms) - a) < .01)
    checkDoors(rooms)
  }
  for (const invalid of [{ area: 0 }, { area: 401 }, { area: NaN }, { bedrooms: 1.5 }, { bedrooms: 5 }])
    assert.throws(() => generate(invalid))
})

const room = rectangle('a', 'living', '甲', 0, 0, 4, 5)
test('拒绝无效尺寸、重复编号、异常输入、重叠和孤立区域', () => {
  for (const invalid of [{ id: '__proto__' }, { id: 'constructor' }, { type: 'toString' },
    { name: ' ' }, { name: '太长'.repeat(9) }, { d: .5 }, { w: 33 }, { z: 101 }, { x: NaN }, { x: '0' }])
    assert.throws(() => prepare([{ ...room, ...invalid }]))
  for (const input of [[], {}, [null], [room, room], Array(13)]) assert.throws(() => prepare(input))
  assert.throws(() => prepare([room, { ...room, id: 'b', x: 5 }]), /重叠/)
  assert.throws(() => prepare([room, { ...room, id: 'b', x: 6, z: 6.5 }]), /连通/)
  assert.throws(() => prepare([room, { ...room, id: 'b', x: 6.1 }]), /连通/)
})

test('忽略输入的伪造门窗，十二个相邻房间都能通行', () => {
  const chain = Array.from({ length: 12 }, (_, i) => ({
    ...room, id: 'r' + i, x: 4 * i, name: 'A&B<家>', windows: ['E'], doors: [{}]
  }))
  const checked = prepare(chain)
  checkDoors(checked)
  assert.equal(checked[0].name, 'A&B<家>')
  assert.deepEqual(chain[0].doors, [{}])
})

function fixture(blank = false) {
  const W = 480, H = 320
  const data = new Uint8ClampedArray(W * H * 4).fill(255)
  function wall(x, y, w, h, value = 0) {
    for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) {
      const p = (j * W + i) * 4
      data.fill(value, p, p + 3)
    }
  }
  if (!blank) {
    wall(25, 30, 425, 6); wall(25, 284, 425, 6)
    for (const x of [25, 248, 444]) wall(x, 30, 6, 260)
    wall(248, 133, 6, 22, 255)
    wall(248, 155, 202, 6)
    wall(94, 77, 23, 3)
  }
  return { width: W, height: H, data }
}

test('从带短门洞和标注的墙线提取三间房，可按面积重标比例', () => {
  const result = detectPlan(fixture(), { bedrooms: 2, members: '有孩子' })
  assert.equal(result.count, 3)
  const rooms = prepare(result.rooms)
  assert.ok(rooms[0].w > rooms[1].w)
  assert.ok(rooms[0].d > rooms[1].d)
  assert.ok(Math.abs(area(rooms) - 120) < .01)
  assert.ok(rooms.some(r => r.type === 'kid'))
  checkDoors(rooms)
  const resized = fitArea(rooms, 84)
  assert.ok(Math.abs(area(resized.rooms) - 84) < .01)
  checkDoors(prepare(resized.rooms))
})

test('空白图无候选，拒绝越界像素和无效缩放', () => {
  assert.deepEqual(detectPlan(fixture(true)).rooms, [])
  assert.throws(() => detectPlan({ width: 5, height: 8, data: [] }))
  assert.throws(() => detectPlan({ width: 1201, height: 1000, data: [] }))
  assert.throws(() => fitArea([], 120))
  assert.throws(() => fitArea([room], -1))
})
