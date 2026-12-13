// A room shares one indexed mesh. Bake local furniture frames into room space,
// preserving normals for bevels and the panel UVs for screens and textiles.
import * as T from 'three'

export const FINISH = Object.freeze({
  paint:0, wood:1, fabric:2, brass:3, glow:4, screen:5, drape:6, rug:7,
  leaf:8, floor:9, stone:10, wall:11, ceiling:12, sky:13, art:14, tile:15, mirror:16
})
export function randomSequence(seed) {
  let state = seed >>> 0
  return () => ((state = (1664525 * state + 1013904223) >>> 0) / 0x100000000)
}

// Straight sides between quarter-round end caps, without tessellating the
// middle of a long plank. The shared edges carry matching analytic normals.
function cushion(w, h, d, radius, steps) {
  const size = [w / 2, h / 2, d / 2]
  const r = Math.min(...size, radius)
  const coords = [], norms = [], uv = [], indices = []
  const p = new T.Vector3(), closest = new T.Vector3()
  const inset = new T.Vector3(...size).addScalar(-r)
  const lower = inset.clone().negate()
  const at = (i, extent) => {
    if (i <= steps) return -extent + r * i / steps
    return extent - r * (steps * 2 + 1 - i) / steps
  }
  const count = 2 * steps + 2
  for (let k = 0; k < 3; k++) for (const sign of [-1, 1]) {
    const a = (k + 1) % 3, b = (k + 2) % 3
    for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) {
      const index = coords.length / 3
      p.setComponent(k, size[k] * sign)
      p.setComponent(a, at(i, size[a]) * sign)
      p.setComponent(b, at(j, size[b]))
      closest.copy(p).clamp(lower, inset)
      p.sub(closest).normalize()
      norms.push(p.x, p.y, p.z)
      p.multiplyScalar(r).add(closest)
      coords.push(p.x, p.y, p.z)
      uv.push(0.5 + sign * p.getComponent(a) / (2 * size[a]), 0.5 + p.getComponent(b) / (2 * size[b]))
      if (i && j) indices.push(index - count - 1, index - count, index, index - count - 1, index, index - 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norms, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return g
}

const cube = new T.BoxGeometry(), yAxis = new T.Vector3(0, 1, 0)
const sphere = new T.SphereGeometry(1, 16, 10)
const bead = new T.SphereGeometry(1, 8, 5)
const unit = new T.CylinderGeometry(1, 1, 1, 12)
const zero = [0, 0, 0], one = [1, 1, 1]

function local(x, y, z, rotation, scale) {
  const q = rotation.isQuaternion ? rotation : new T.Quaternion().setFromEuler(new T.Euler(...rotation, 'YXZ'))
  return new T.Matrix4().compose(new T.Vector3(x, y, z), q, new T.Vector3(...scale))
}

export function workshop() {
  const pos = [], normals = [], tex = [], tint = [], kind = [], index = []
  let frame = new T.Matrix4()
  const pt = new T.Vector3(), normal = new T.Vector3(), color = new T.Color()

  function place(x, y, z, angle, scale, work) {
    const previous = frame
    frame = previous.clone().multiply(local(x, y, z, typeof angle === 'number' ? [0, angle, 0] : angle,
      Array.isArray(scale) ? scale : [scale, scale, scale]))
    work()
    frame = previous
  }
  function point(x, y, z) {
    return new T.Vector3(x, y, z).applyMatrix4(frame)
  }
  function add(geometry, hue, finish, transform = new T.Matrix4()) {
    const matrix = frame.clone().multiply(transform)
    const normalMatrix = new T.Matrix3().getNormalMatrix(matrix)
    const {position, normal: n, uv} = geometry.attributes
    const start = pos.length / 3
    color.set(hue)
    for (let i = 0; i < position.count; i++) {
      pt.fromBufferAttribute(position, i).applyMatrix4(matrix)
      normal.fromBufferAttribute(n, i).applyNormalMatrix(normalMatrix)
      pos.push(pt.x, pt.y, pt.z)
      normals.push(normal.x, normal.y, normal.z)
      tex.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0)
      tint.push(color.r, color.g, color.b)
      kind.push(finish)
    }
    if (geometry.index) {
      for (const i of geometry.index.array) index.push(start + i)
    } else {
      for (let i = 0; i < position.count; i++) index.push(start + i)
    }
  }
  function box(x, y, z, w, h, d, hue, finish = 0, r = 0, rotation = zero) {
    if (r > 0) {
      add(cushion(w, h, d, r, r >= 0.05 ? 2 : 1), hue, finish, local(x, y, z, rotation, one))
    } else {
      add(cube, hue, finish, local(x, y, z, rotation, [w, h, d]))
    }
  }
  function oval(x, y, z, rx, ry, rz, hue, finish = 0, rotation = zero, simple = false) {
    add(simple ? bead : sphere, hue, finish, local(x, y, z, rotation, [rx, ry, rz]))
  }
  function drum(x, y, z, top, height, hue, finish = 0, bottom = top, count = 24, rotation = zero) {
    add(new T.CylinderGeometry(top, bottom, height, count), hue, finish, local(x, y, z, rotation, one))
  }
  function hoop(x, y, z, r, tube, hue, finish = 0, rotation = [Math.PI / 2, 0, 0]) {
    add(new T.TorusGeometry(r, tube, 6, 40), hue, finish, local(x, y, z, rotation, one))
  }
  function rod(a, b, radius, hue, finish = 0) {
    const start = new T.Vector3(...a), axis = new T.Vector3(...b).sub(start)
    const middle = start.addScaledVector(axis, 0.5)
    const size = [radius, axis.length(), radius]
    const q = new T.Quaternion().setFromUnitVectors(yAxis, axis.normalize())
    add(unit, hue, finish, local(middle.x, middle.y, middle.z, q, size))
  }
  function pack() {
    const g = new T.BufferGeometry()
    g.setIndex(index)
    for (const [name, array, stride] of [
      ['position', pos, 3], ['normal', normals, 3], ['uv', tex, 2], ['tint', tint, 3], ['surface', kind, 1]
    ]) g.setAttribute(name, new T.Float32BufferAttribute(array, stride))
    g.computeBoundingSphere()
    return g
  }
  return {place, point, add, box, oval, drum, hoop, rod, pack}
}
