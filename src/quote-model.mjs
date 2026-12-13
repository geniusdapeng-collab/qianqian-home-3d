// Adapt a 3D household to the room-keyed quote and intent models.
// Keep the estimate separate from renderer settings and raw family data.
import { gear, systems } from './quote-catalog.mjs'
import { scenes as experiences, simulate } from './life.js'

export { gear, systems }

function allocate(room, isCore) {
  if (room.items) return {...room.items}
  const area = room.w * room.d
  const n = room.windows?.length || 0
  const items = {
    ...(isCore ? {host:1, hub:1} : {}),
    panel:1, spot:Math.max(1, Math.ceil(area / 5)), line:1,
    climate:1, motion:1
  }
  if (n) Object.assign(items, { drape:n, lux:1 })
  if (!['entry','balcony','bath'].includes(room.type)) items.ac = 1
  const specific = {
    living:{screen:1, tv:1, speaker:2, pendant:1, ...(n ? {sheer:n} : {})},
    dining:{pendant:1, speaker:2},
    kitchen:{smoke:1, leak:1, hood:1},
    entry:{lock:1, contact:1, bell:1, foot:Math.ceil(area / 8)},
    bed:{bedlamp:2, foot:1}, kid:{bedlamp:1, foot:1, desk:1},
    study:{desk:1}, bath:{foot:1, fan:1, leak:1}, balcony:{contact:1}
  }
  return Object.assign(items, specific[room.type])
}

function dependencies(home, rooms) {
  return Object.entries(experiences).map(([mode, [name]]) => {
    const copy = {profile:home.profile, rooms:home.rooms}
    simulate(copy, mode)
    const steps = home.rooms.map(r => {
      const state = copy.devices[r.id]
      const actions = {}
      for (const k of Object.keys(rooms[r.id].items)) {
        const group = gear[k]?.[2]
        if (group === 1) actions[k] = state.light
        if (group === 2 && r.windows.length) actions[k] = state.curtain
        if (k === 'ac') actions[k] = state.temp
        if (k === 'tv' && mode === 'movie') actions[k] = '开启'
      }
      return {room:r.id, actions}
    })
    return {name, steps}
  })
}

export function quoteProject(project) {
  if (!Array.isArray(project.rooms)) return project
  const list = project.rooms
  const core = list.find(r => r.type === 'entry') || list.find(r => r.type === 'living') || list[0]
  const master = list.find(r => r.type === 'bed' && r.name === '主卧') || list.find(r => r.type === 'bed')
  const rooms = Object.fromEntries(list.map(r => {
    const type = r.type === 'kid' ? 'child' : r.type === 'bed' ? (r === master ? 'master' : 'guest') : r.type
    const items = {...allocate(r, r === core), ...project.quote?.counts?.[r.id]}
    for (const k of Object.keys(items)) if (items[k] === 0) delete items[k]
    return [r.id,{...r, floor:r.floor || 1, area:r.w*r.d, type, items}]
  }))
  const scenes = [...dependencies(project, rooms), ...(project.scenes || []), ...(project.customScenes || [])]
  return {profile:project.profile, demo:project.demo === true, rooms, scenes,
    revision:project.revision, quote:project.quote || {}}
}
