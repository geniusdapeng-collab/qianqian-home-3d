import { labels, bounds, rectangle, maxRooms, detectPlan, fitArea, generate, prepare } from './plan.js'

const sources = { generated: '样板布局', drawn: '手工校准', image: '图纸估算' }
const areaOf = rooms => rooms.reduce((sum, r) => sum + r.w * r.d, 0)
const clean = rooms => rooms.map(({ id, name, type, x, z, w, d }) => ({ id, name, type, x, z, w, d }))
const options = Object.entries(labels).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')
const markup = `
  <div class="qp-actions">
    <input type="file" aria-label="选择户型图" accept="image/png,image/jpeg,image/webp" hidden>
    <button type="button" data-q="upload">导入户型图</button>
    <button type="button" data-q="add" aria-pressed="false">＋ 画房间</button>
    <button type="button" data-q="undo">撤销</button>
    <button type="button" data-q="clear">清空重画</button>
    <button type="button" data-q="reset">按档案重排</button>
  </div>
  <div class="qp-board">
    <canvas role="img" aria-label="户型预览，拖动房间或四角可校准"></canvas>
    <span data-q="badge"></span>
  </div>
  <div class="qp-tools">
    <select data-q="select" aria-label="选择房间"></select>
    <select data-q="type" aria-label="用途">${options}</select>
    <input data-q="name" aria-label="房间名称" maxlength="16" autocomplete="off">
    <label>宽<input data-q="w" aria-label="房间宽度（米）" inputmode="decimal" type="number" min="1.25" max="32" step="any">m</label>
    <label>深<input data-q="d" aria-label="房间深度（米）" inputmode="decimal" type="number" min="1.25" max="32" step="any">m</label>
    <button type="button" data-q="remove">移除</button>
  </div>
  <div class="qp-details">
    <span data-q="hint"></span>
    <button type="button" data-q="fit"></button>
  </div>
  <div data-q="status" role="status"></div>`

async function decode(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw new Error('请选择 10 MB 以内的 PNG、JPG 或 WebP 图片')
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
    const ratio = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height))
    const image = document.createElement('canvas')
    image.width = Math.max(1, Math.round(bitmap.width * ratio))
    image.height = Math.max(1, Math.round(bitmap.height * ratio))
    const ctx = image.getContext('2d')
    ctx.drawImage(bitmap, 0, 0, image.width, image.height)
    return { image, pixels: ctx.getImageData(0, 0, image.width, image.height) }
  } catch {
    throw new Error('无法读取图片，请换一张清晰的正面户型图')
  } finally {
    bitmap?.close()
  }
}

function viewport({ rooms, image, scale }, area, width, height, drawing) {
  const boxes = rooms.map(bounds)
  if (image) boxes.push({ W: 0, N: 0, E: image.width * scale, S: image.height * scale })
  if (!boxes.length || (!image && drawing)) {
    const frame = area >= 35 && area <= 400 ? area : 120
    boxes.push({ W: 0, N: 0, E: Math.sqrt(frame * 1.2), S: Math.sqrt(frame / 1.2) })
  }
  const left = Math.min(...boxes.map(b => b.W)), right = Math.max(...boxes.map(b => b.E))
  const top = Math.min(...boxes.map(b => b.N)), bottom = Math.max(...boxes.map(b => b.S))
  const pad = drawing && !image && rooms.length ? 4 : 0
  const unit = Math.min((width - 32) / (right - left + pad), (height - 54) / (bottom - top + pad))
  const x = (width - (right + left) * unit) / 2, y = (height + 20 - (top + bottom) * unit) / 2
  return { unit, x, y }
}

function paint(canvas, state, selected, view, valid) {
  const { unit, x, y } = view
  const W = canvas.clientWidth, H = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 2)
  canvas.width = Math.round(W * ratio)
  canvas.height = Math.round(H * ratio)
  const ctx = canvas.getContext('2d')
  ctx.scale(ratio, ratio)
  if (state.image) {
    ctx.globalAlpha = .6
    ctx.drawImage(state.image, x, y, state.image.width * state.scale * unit, state.image.height * state.scale * unit)
    ctx.globalAlpha = 1
  }
  const rooms = valid || state.rooms
  for (const [i, room] of rooms.entries()) {
    const cx = x + room.x * unit, cy = y + room.z * unit
    const w = room.w * unit, d = room.d * unit
    const left = cx - w / 2, top = cy - d / 2, active = i === selected
    ctx.fillStyle = active ? '#60a28b55' : state.image ? '#fffbef50' : '#fcfaf3e8'
    ctx.fillRect(left, top, w, d)
    ctx.lineWidth = 1.6
    ctx.strokeStyle = '#576f65'
    ctx.strokeRect(left, top, w, d)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#183d32'
    ctx.font = '600 12px system-ui'
    if (w > 20 && d > 13) ctx.fillText(room.name, cx, cy - (d > 40 ? 8 : 0), w - 8)
    if (d > 40 && w > 45) {
      ctx.font = '11px system-ui'
      ctx.fillStyle = '#435c52'
      ctx.fillText((room.w * room.d).toFixed(1) + ' ㎡', cx, cy + 9, w - 8)
    }
  }
  if (valid) for (const room of valid) {
    const cx = x + room.x * unit, cy = y + room.z * unit
    const w = room.w * unit, d = room.d * unit
    for (const side of room.windows) {
      ctx.fillStyle = '#56a8bd'
      if ('NS'.includes(side)) ctx.fillRect(cx - w * .36, cy + (side === 'N' ? -d : d) * .5 - 1.5, w * .72, 3)
      else ctx.fillRect(cx + (side === 'W' ? -w : w) * .5 - 1.5, cy - d * .36, 3, d * .72)
    }
    for (const { side, width, offset } of room.doors) {
      ctx.fillStyle = '#fffdf7'
      const start = (offset - width / 2) * unit
      if ('NS'.includes(side)) ctx.fillRect(cx + start, cy + (side === 'N' ? -d : d) * .5 - 2, width * unit, 4)
      else ctx.fillRect(cx + (side === 'W' ? -w : w) * .5 - 2, cy + start, 4, width * unit)
    }
  }
  if (!rooms.length && !state.image) {
    ctx.fillStyle = '#415f56'
    ctx.font = '13px system-ui'
    ctx.textAlign = 'center'
    ctx.fillText('按住并拖动，画出第一间房', W / 2, H / 2)
  }
  if (!rooms[selected]) return
  const b = bounds(rooms[selected])
  for (const u of [b.W, b.E]) for (const v of [b.N, b.S]) {
    ctx.beginPath()
    ctx.arc(x + u * unit, y + v * unit, 4.5, 0, Math.PI * 2)
    ctx.fillStyle = '#fff'
    ctx.strokeStyle = '#12694f'
    ctx.lineWidth = 2
    ctx.fill()
    ctx.stroke()
  }
}

function snap(edges, walls, unit) {
  let gap = Math.min(.44, 8 / unit), shift = 0
  for (const a of edges) for (const b of walls) {
    if (Math.abs(a - b) < gap) { gap = Math.abs(a - b); shift = b - a }
  }
  return shift
}

export function mountEditor(container, profile, initial, onChange) {
  const panel = document.createElement('div')
  panel.className = 'qq-plan'
  panel.innerHTML = markup
  container.replaceChildren(panel)
  const canvas = panel.querySelector('canvas'), file = panel.querySelector('input[type=file]')
  const ui = Object.fromEntries([...panel.querySelectorAll('[data-q]')].map(e => [e.dataset.q, e]))
  const original = initial?.length ? clean(initial) : null
  const history = []
  let draft = { ...profile }, selected = 0, drawing = false, destroyed = false
  let state = { rooms: original || [], source: 'generated', scale: 1 }
  let valid, view, gesture, busy = false, message = '', generationError = ''

  function render() {
    if (canvas.clientWidth < 64 || canvas.clientHeight < 80 || destroyed) return
    if (!gesture) view = viewport(state, draft.area || 120, canvas.clientWidth, canvas.clientHeight, drawing)
    paint(canvas, state, selected, view, valid)
  }

  function refresh() {
    const { source, rooms } = state
    let warning = ''
    valid = null
    try {
      if (generationError) throw new Error(generationError)
      if (!busy) valid = prepare(rooms)
    } catch (error) { warning = error.message }
    const current = rooms[selected]
    ui.select.replaceChildren(...rooms.map((room, i) => new Option(`${i + 1}. ${room.name}`, String(i))))
    ui.select.value = String(selected)
    for (const key of ['type', 'name']) ui[key].value = current?.[key] ?? ''
    for (const key of ['w', 'd']) ui[key].value = current ? Number(current[key].toFixed(2)) : ''
    for (const node of panel.querySelectorAll('button, select, input')) node.disabled = busy
    for (const key of ['select', 'type', 'name', 'w', 'd', 'remove']) ui[key].disabled ||= !current
    ui.undo.disabled ||= !history.length
    ui.fit.disabled ||= !rooms.length || source === 'generated'
    ui.fit.textContent = '匹配 ' + (draft.area || 120) + ' ㎡'
    ui.clear.disabled ||= !rooms.length
    ui.add.disabled ||= rooms.length >= maxRooms
    ui.add.setAttribute('aria-pressed', String(drawing))
    canvas.style.cursor = drawing ? 'crosshair' : 'grab'
    ui.badge.textContent = `${sources[source]} · ${rooms.length} 间 · ${areaOf(rooms).toFixed(1)} ㎡`
    ui.hint.textContent = drawing ? '按住拖出矩形，让相邻墙边吸附。' :
      state.image ? '核对用途和尺寸，原图仅本次可见。' : '拖动圆点调整。蓝线为窗，缺口为门。'
    const mismatch = valid && Math.abs(areaOf(rooms) - draft.area) > .1
    if (mismatch && !warning && !drawing) warning = '图上面积与档案不同，可点“匹配”同比缩放'
    ui.status.textContent = busy ? '正在本机读取图纸…' : [message, warning].filter(Boolean).join(' · ')
    ui.status.classList.toggle('qp-error', !valid && !busy)
    onChange(valid, source)
    render()
  }

  function regenerate() {
    try {
      state = { rooms: clean(generate(draft)), source: 'generated', scale: 1 }
      generationError = ''
    } catch (error) { generationError = error.message }
    selected = 0
  }

  function remember() {
    history.push({ state, selected })
    if (history.length > 24) history.shift()
  }

  function commit(rooms, nextIndex = selected, overrides = {}) {
    remember()
    message = generationError = ''
    selected = Math.max(0, Math.min(nextIndex, rooms.length - 1))
    state = { ...state, source: state.source === 'image' ? 'image' : 'drawn', rooms, ...overrides }
    drawing = !rooms.length
    refresh()
  }

  ui.reset.onclick = () => {
    remember()
    regenerate()
    drawing = false
    message = ''
    refresh()
  }
  ui.undo.onclick = () => {
    const previous = history.pop()
    if (!previous) return
    state = previous.state
    generationError = message = ''
    if (state.source === 'generated') regenerate()
    selected = Math.min(previous.selected, Math.max(0, state.rooms.length - 1))
    drawing = !state.rooms.length
    refresh()
  }
  ui.clear.onclick = () => commit([], 0, { source: state.image ? 'image' : 'drawn' })
  ui.select.onchange = () => { selected = Number(ui.select.value); drawing = false; refresh() }
  ui.remove.onclick = () => commit(state.rooms.filter((_, i) => i !== selected))
  ui.add.onclick = () => { drawing = !drawing || !state.rooms.length; message = ''; refresh() }
  ui.fit.onclick = () => {
    try {
      const { rooms, factor } = fitArea(state.rooms, draft.area)
      commit(rooms, selected, { scale: state.scale * factor })
    } catch (error) { message = error.message; refresh() }
  }
  for (const key of ['type', 'name', 'w', 'd']) ui[key].onchange = () => {
    const room = { ...state.rooms[selected] }
    if (key === 'type') {
      room.type = ui.type.value
      room.name = labels[room.type]
    } else if (key === 'name') room.name = ui.name.value.trim()
    else {
      const n = ui[key].valueAsNumber
      if (!Number.isFinite(n) || n < 1.25 || n > 32) {
        message = '尺寸须在 1.25 至 32 米之间，已保留原值。'
        refresh()
        return
      }
      const axis = key === 'w' ? 'x' : 'z'
      room[axis] += (n - room[key]) / 2
      room[key] = n
    }
    commit(state.rooms.map((r, i) => i === selected ? room : r))
  }

  ui.upload.onclick = () => file.click()
  file.onchange = async () => {
    const input = file.files[0]
    if (!input || busy) return
    file.value = ''
    busy = true
    refresh()
    try {
      const { image, pixels } = await decode(input)
      if (destroyed) return
      const { rooms, scale, count } = detectPlan(pixels, draft)
      // Keep only one earlier set of pixels in the undo stack.
      const prior = state.image
      while (history.some(h => h.state.image && h.state.image !== prior)) history.shift()
      commit(rooms, 0, { image, scale, source: 'image' })
      message = count ? `识别到 ${count} 个候选区${count > maxRooms ? '，已取最大的 12 个' : ''}，房名按面积暂排` :
        '未识别出闭合墙线，请对照底图画房间'
    } catch (error) { message = error.message }
    finally {
      busy = false
      if (!destroyed) refresh()
    }
  }

  function point(e) {
    const rect = canvas.getBoundingClientRect()
    return { x: (e.clientX - rect.left - view.x) / view.unit, z: (e.clientY - rect.top - view.y) / view.unit }
  }
  canvas.onpointerdown = e => {
    if (gesture || e.button !== 0 || !view || busy) return
    const start = point(e)
    const corners = state.rooms[selected] && bounds(state.rooms[selected])
    const isNear = v => Math.abs(v) * view.unit < 11
    const h = corners && ['W', 'E'].find(k => isNear(start.x - corners[k]))
    const v = corners && ['N', 'S'].find(k => isNear(start.z - corners[k]))
    const resize = !drawing && h && v
    if (!drawing && !resize) {
      const index = state.rooms.findIndex(r => Math.abs(r.x - start.x) <= r.w / 2 && Math.abs(r.z - start.z) <= r.d / 2)
      if (index < 0) return
      selected = index
    }
    const index = drawing ? state.rooms.length : selected
    const walls = state.rooms.filter((_, i) => i !== index).map(bounds)
    const xs = walls.flatMap(b => [b.W, b.E]), zs = walls.flatMap(b => [b.N, b.S])
    let anchor
    if (drawing) anchor = { x: start.x + snap([start.x], xs, view.unit), z: start.z + snap([start.z], zs, view.unit) }
    else if (resize) anchor = { x: corners[h === 'W' ? 'E' : 'W'], z: corners[v === 'N' ? 'S' : 'N'] }
    let n = state.rooms.length + 1
    while (state.rooms.some(r => r.id === 'room' + n)) n++
    const r = state.rooms[index] || { id: 'room' + n, type: index ? 'bed' : 'living', name: index ? '卧室 ' + n : '客厅' }
    gesture = { id: e.pointerId, start, anchor, r, xs, zs, index }
    canvas.setPointerCapture(e.pointerId)
    refresh()
  }
  canvas.onpointermove = e => {
    if (!gesture || gesture.id !== e.pointerId) return
    const { index, start, r, xs, zs, anchor } = gesture
    const { x, z } = point(e), dx = x - start.x, dz = z - start.z
    if (Math.hypot(dx, dz) * view.unit < 4 && !gesture.next) return
    const next = state.rooms.slice()
    if (anchor) {
      next[index] = rectangle(r.id, r.type, r.name, anchor.x, anchor.z,
        x + snap([x], xs, view.unit), z + snap([z], zs, view.unit))
    } else {
      const b = bounds(r)
      next[index] = { ...r, x: r.x + dx + snap([b.W + dx, b.E + dx], xs, view.unit),
        z: r.z + dz + snap([b.N + dz, b.S + dz], zs, view.unit) }
    }
    gesture.next = next
    paint(canvas, { ...state, rooms: next }, index, view, null)
  }
  canvas.onpointerup = e => {
    if (!gesture || gesture.id !== e.pointerId) return
    const { next, index } = gesture
    gesture = null
    if (!next) return
    if (Math.min(next[index].w, next[index].d) < .15) { message = '请拖出完整的矩形'; refresh(); return }
    commit(next, index)
  }
  canvas.onlostpointercapture = canvas.onpointercancel = e => {
    if (gesture?.id === e.pointerId) { gesture = null; render() }
  }

  if (original && ['image', 'drawn'].includes(profile.planSource)) state.source = profile.planSource
  else if (original && !profile.planSource) {
    try { if (JSON.stringify(clean(generate(draft))) !== JSON.stringify(original)) state.source = 'drawn' }
    catch (error) { generationError = error.message }
  } else regenerate()
  const observer = new ResizeObserver(render)
  observer.observe(canvas)
  refresh()
  return {
    get source() { return state.source },
    update(next) {
      if (destroyed) return
      draft = { ...next }
      if (state.source === 'generated') regenerate()
      refresh()
    },
    destroy() {
      destroyed = true
      observer.disconnect()
      history.length = 0
      panel.remove()
    }
  }
}
