// Floor geometry is expressed in metres. Shared walls never use pixel units.
export const labels = Object.freeze({
  living: '客厅', bed: '卧室', kid: '儿童房', study: '书房', kitchen: '厨房',
  dining: '餐厅', bath: '卫生间', entry: '玄关走廊', balcony: '阳台'
})
export const maxRooms = 12
export const round = value => Math.round(value * 10000) / 10000
const opposite = { N: 'S', S: 'N', E: 'W', W: 'E' }
const close = (a, b) => Math.abs(a - b) < .00011
const areaOf = r => r.w * r.d
const fail = message => { throw new Error(message) }
export function bounds({ x, z, w, d }) {
  return { W: x - w / 2, E: x + w / 2, N: z - d / 2, S: z + d / 2 }
}
export function rectangle(id, type, name, left, top, right, bottom) {
  return { id, type, name, x: round((left + right) / 2), z: round((top + bottom) / 2),
    w: round(Math.abs(right - left)), d: round(Math.abs(bottom - top)) }
}
function check(raw, used) {
  if (!raw || typeof raw !== 'object') fail('请检查房间格式')
  const { id, type, name, x, z, w, d } = raw
  if (typeof id !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(id) ||
      id in Object.prototype || id === 'prototype' || used.has(id)) fail('房间编号无效或重复')
  used.add(id)
  if (typeof type !== 'string' || !Object.hasOwn(labels, type)) fail('请选择房间用途')
  if (typeof name !== 'string' || !name.trim() || name.length > 16 || /[\x00-\x1f]/.test(name))
    fail('请填写 1 至 16 字的房间名称')
  if (![x, z, w, d].every(Number.isFinite) || Math.max(Math.abs(x), Math.abs(z)) > 100)
    fail('请检查房间位置和尺寸')
  if (Math.min(w, d) < 1.25 || Math.max(w, d) > 32) fail(`${name}的宽和深须在 1.25 至 32 米之间`)
  return { id, type, name: name.trim(), x, z, w, d, doors: [], windows: [] }
}

// A living area / hall is better circulation than a route through bedrooms.
// Use the maximum weight spanning tree so narrow rooms don't fill up with doors.
function preference(a, b) {
  const both = (one, two) => (a === one && b === two) || (a === two && b === one)
  if (both('living', 'dining') || both('living', 'entry')) return 9
  if (both('dining', 'kitchen')) return 8
  if (a === 'entry' || b === 'entry') return 7
  if (a === 'living' || b === 'living') return 6
  if (a === 'dining' || b === 'dining') return 5
  if (a === 'bath' || b === 'bath') return 1
  return 3
}

export function prepare(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > maxRooms) fail('请保留 1 至 12 间房')
  const used = new Set()
  const rooms = Array.from(raw, r => check(r, used))
  const boxes = rooms.map(bounds)
  const edges = []
  const exposed = rooms.map(() => new Set(['N', 'S', 'W', 'E']))
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = boxes[i], b = boxes[j]
      const x1 = Math.max(a.W, b.W), x2 = Math.min(a.E, b.E)
      const z1 = Math.max(a.N, b.N), z2 = Math.min(a.S, b.S)
      if (x2 - x1 > .00011 && z2 - z1 > .00011)
        fail(`${rooms[i].name}与${rooms[j].name}重叠，请拖开或调整边角`)
      if (x2 - x1 <= .00011 && z2 - z1 <= .00011) continue
      const across = x2 - x1 > .00011
      const side = across ? (a.N < b.N ? 'S' : 'N') : (a.W < b.W ? 'E' : 'W')
      exposed[i].delete(side)
      exposed[j].delete(opposite[side])
      const lo = across ? x1 : z1, hi = across ? x2 : z2
      if (close(a[side], b[opposite[side]]) && hi - lo >= 1.24989) {
        const weight = preference(rooms[i].type, rooms[j].type)
        edges.push({ i, j, side, lo, hi, axis: across ? 'x' : 'z', weight })
      }
    }
  }
  const components = rooms.map((_, i) => i)
  edges.sort((a, b) => b.weight - a.weight || (b.hi - b.lo) - (a.hi - a.lo))
  for (const { i, j, side, lo, hi, axis } of edges) {
    if (components[i] === components[j]) continue
    const prev = components[j]
    for (let k = 0; k < rooms.length; k++) if (components[k] === prev) components[k] = components[i]
    const center = (lo + hi) / 2
    const width = round(Math.min(1.18, hi - lo - .5))
    rooms[i].doors.push({ side, offset: round(center - rooms[i][axis]), width })
    rooms[j].doors.push({ side: opposite[side], offset: round(center - rooms[j][axis]), width })
  }
  const lost = components.findIndex(c => c !== components[0])
  if (lost >= 0) fail(`${rooms[lost].name}未连通，请将两间房的墙贴齐至少 1.25 米`)
  rooms.forEach((room, i) => {
    const count = room.type === 'living' ? 2 : ['bath', 'entry'].includes(room.type) ? 0 : 1
    room.windows = [...exposed[i]].slice(0, count)
  })
  return rooms
}

function specifications({ area = 120, bedrooms = 3 } = {}) {
  if (!Number.isFinite(area) || area < 35 || area > 400) fail('面积请填 35 至 400 平方米')
  if (!Number.isInteger(bedrooms) || bedrooms < 1 || bedrooms > 4) fail('请选择一至四室')
  return { area, bedrooms }
}

function bedroomsFor(profile) {
  const people = `${profile.members ?? ''}，${profile.needs ?? ''}`
  const list = [['bed', '主卧']]
  if (/孩子|宝宝|小朋友|女儿|儿子|小孩|亲子|儿童|幼儿|小学生|孙[子女]|二胎|婴儿|[一二两三]娃|学龄/.test(people) &&
      !/无孩|无娃|没有孩子|不要儿童房|无需儿童房/.test(people)) list.push(['kid', '儿童房'])
  if (/父母|老人|长辈|爷爷|奶奶|外婆|外公|爸妈|三代/.test(people) && !/不要老人房/.test(people))
    list.push(['bed', '长辈房'])
  if (/工作|书房|办公|居家会议|创作|阅读|学习|看书/.test(people) && !/不要书房|无需书房/.test(people))
    list.push(['study', '书房'])
  return [...list, ['bed', '次卧'], ['bed', '客卧'], ['bed', '客卧 2']]
}

export function generate(profile = {}) {
  const { area, bedrooms } = specifications(profile)
  const W = Math.sqrt(area * 1.2), D = area / W
  const hall = Math.max(1.35, D * .16)
  const north = Math.max(2.6, (D - hall) * 5.4 / 8.4)
  const south = north + hall
  const compact = area < 85
  const kitchen = W * (compact ? .67 : 9.5 / 12)
  const living = compact ? kitchen : W * 6.4 / 12
  const division = Math.min(north - 1.29, north * 3.05 / 5.4)
  const rooms = []
  function add(type, left, top, right, bottom, name = labels[type]) {
    let id = type
    for (let i = 2; rooms.some(r => r.id === id); i++) id = type + i
    rooms.push(rectangle(id, type, name, left, top, right, bottom))
  }
  add('living', 0, 0, living, north)
  if (!compact) add('dining', living, 0, kitchen, north)
  add('kitchen', kitchen, 0, W, division)
  add('bath', kitchen, division, W, north)
  add('entry', 0, north, W, south)
  const row = bedroomsFor(profile).slice(0, bedrooms)
  if (bedrooms === 1) row.push(['balcony', '阳台'])
  row.forEach(([type, name], i) => add(type, W * i / row.length, south, W * (i + 1) / row.length, D, name))
  return prepare(rooms)
}

// Bridge short breaks between collinear ink runs (door openings). Both scans
// sample the original pixels, so a repaired stroke cannot trigger more repairs.
function bridge(ink, mask, rows, length, stride, step) {
  const minimum = Math.max(3, length * .031)
  for (let j = 0; j < rows; j++) {
    const base = j * stride
    let end = -length
    for (let i = 0; i < length;) {
      if (!ink[base + i * step]) { i++; continue }
      const start = i
      while (i < length && ink[base + i * step]) i++
      if (i - start < minimum) continue
      if (start - end < length * .087)
        for (let k = end; k < start; k++) mask[base + k * step] = 1
      end = i
    }
  }
}

function enclosures(mask, W, H) {
  const queue = new Int32Array(mask.length)
  const boxes = []
  for (let origin = 0; origin < mask.length; origin++) {
    if (mask[origin]) continue
    let front = 0, last = 0, left = W, right = 0, top = H, bottom = 0
    function visit(i) {
      if (!mask[i]) { mask[i] = 1; queue[last++] = i }
    }
    visit(origin)
    while (front < last) {
      const index = queue[front++], x = index % W, y = Math.floor(index / W)
      left = Math.min(x, left); right = Math.max(x, right)
      top = Math.min(y, top); bottom = Math.max(y, bottom)
      if (x) visit(index - 1)
      if (x < W - 1) visit(index + 1)
      if (y) visit(index - W)
      if (y < H - 1) visit(index + W)
    }
    if (!left || !top || right === W - 1 || bottom === H - 1) continue
    const w = right - left + 1, d = bottom - top + 1
    if (Math.min(w, d) < Math.min(W, H) * .055 || last < W * H * .009 || last < w * d * .72) continue
    boxes.push({ left, right: right + 1, top, bottom: bottom + 1, last })
  }
  return boxes.sort((a, b) => b.last - a.last)
}

function joinWalls(boxes, a, b, tolerance) {
  const edges = boxes.flatMap(box => [a, b].map(key => ({ box, key, value: box[key] })))
    .sort((x, y) => x.value - y.value)
  for (let i = 0; i < edges.length;) {
    let j = i + 1
    while (j < edges.length && edges[j].value - edges[i].value <= tolerance) j++
    const center = (edges[i].value + edges[j - 1].value) / 2
    for (; i < j; i++) edges[i].box[edges[i].key] = center
  }
}

export function detectPlan({ width: W, height: H, data }, profile = {}) {
  const { area } = specifications(profile)
  if (![W, H].every(n => Number.isInteger(n) && n > 0 && n <= 1200) || data?.length !== W * H * 4)
    fail('图像数据无效')
  const ink = new Uint8Array(W * H)
  for (let i = 0; i < ink.length; i++) {
    const p = i * 4
    const grey = (data[p] + data[p + 1] * 2 + data[p + 2]) / 4
    ink[i] = (255 - grey) * data[p + 3] / 255 > 103 ? 1 : 0
  }
  const mask = ink.slice()
  bridge(ink, mask, H, W, W, 1)
  bridge(ink, mask, W, H, 1, W)
  const found = enclosures(mask, W, H)
  const boxes = found.slice(0, maxRooms)
  const tolerance = Math.min(W, H) * .044
  joinWalls(boxes, 'left', 'right', tolerance)
  joinWalls(boxes, 'top', 'bottom', tolerance)
  const filled = boxes.reduce((sum, b) => sum + (b.right - b.left) * (b.bottom - b.top), 0)
  const scale = Math.sqrt(area / (filled || W * H * .72))
  const roles = [['living', '客厅'], ...bedroomsFor(profile).slice(0, profile.bedrooms ?? 3)]
  if (boxes.length > roles.length) roles.push(['kitchen', '厨房'])
  if (boxes.length > roles.length) roles.push(['dining', '餐厅'])
  if (boxes.length > roles.length) roles.push(['bath', '卫生间'])
  const rooms = boxes.map(({ left, top, right, bottom }, i) => {
    const [type, name] = roles[i] ?? ['entry', '空间 ' + (i + 1)]
    return rectangle('room' + (i + 1), type, name, left * scale, top * scale, right * scale, bottom * scale)
  })
  return { rooms, scale, count: found.length }
}

export function fitArea(rooms, area) {
  specifications({ area })
  const total = rooms.reduce((sum, r) => sum + areaOf(r), 0)
  if (!total) fail('请先画出房间')
  const factor = Math.sqrt(area / total)
  const resized = rooms.map(r => {
    const b = bounds(r)
    return rectangle(r.id, r.type, r.name, b.W * factor, b.N * factor, b.E * factor, b.S * factor)
  })
  return { rooms: resized, factor }
}
