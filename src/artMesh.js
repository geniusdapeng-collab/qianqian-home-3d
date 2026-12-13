// A room shares one indexed mesh. Bake local furniture frames into room space,
// preserving normals for bevels and the panel UVs for screens and textiles.
import * as T from 'three'

export const FINISH = Object.freeze({
  paint:0, wood:1, fabric:2, brass:3, glow:4, screen:5, drape:6, rug:7,
  leaf:8, floor:9, stone:10, wall:11, ceiling:12, sky:13, art:14, tile:15, mirror:16, knit:17, tapestry:18
})
export function randomSequence(seed) {
  let state = seed >>> 0
  return () => ((state = (1664525 * state + 1013904223) >>> 0) / 0x100000000)
}

// Straight sides between quarter-round end caps, without tessellating the
// middle of a long plank. The shared edges carry matching analytic normals.
function cushion(w, h, d, radius, steps, soft) {
  const size = [w / 2, h / 2, d / 2]
  const r = Math.min(...size, radius)
  const coords = [], norms = [], uv = [], indices = []
  const p = new T.Vector3(), closest = new T.Vector3()
  const inset = new T.Vector3(...size).addScalar(-r)
  const lower = inset.clone().negate()
  const span = soft ? 7 : 1
  const at = (i, extent) => {
    if (i <= steps) return -extent + r * i / steps
    if (i <= steps + span) return (extent - r) * (2 * (i-steps) / span - 1)
    return extent - r * (steps * 2 + span - i) / steps
  }
  const count = 2 * steps + span + 1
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
  if (soft) {
    // A sewn cover stretches over the padding. Each face has the same
    // deformation at the seams, irrespective of which side generated it.
    const {position, normal} = g.attributes
    for (let i=0; i<position.count; i++) {
      const x=position.getX(i)/size[0], y=position.getY(i)/size[1], z=position.getZ(i)/size[2]
      const bump=(u,v,extent)=>1+Math.min(.13,.018/extent)*(1-u*u)*(1-v*v)
      position.setXYZ(i, x*size[0]*bump(y,z,size[0]), y*size[1]*bump(x,z,size[1]), z*size[2]*bump(x,y,size[2]))
    }
    // Average the original analytic normals with the deformed tangents.
    const rounded=normal.clone()
    g.computeVertexNormals()
    for (let i=0;i<normal.count;i++) {
      p.fromBufferAttribute(normal,i).lerp(closest.fromBufferAttribute(rounded,i),.24).normalize()
      normal.setXYZ(i,p.x,p.y,p.z)
    }
  }
  return g
}

const cube = new T.BoxGeometry(), yAxis = new T.Vector3(0, 1, 0)
// Single double-sided, curved lamina in place of a flattened sphere.
// The centre crease and rolling tip survive both close-ups and backlight.
function leafBlade() {
  const blade = new T.PlaneGeometry(1,1,4,7)
  const {position,uv} = blade.attributes
  for (let i=0;i<position.count;i++){
    const s=uv.getX(i)*2-1, t=uv.getY(i)
    const span=.025+.975*Math.sin(Math.PI*t)**.74
    position.setXYZ(i,s*span,1.39*Math.sin(t*3.89)+.88*s*s*span-.27*Math.abs(s),t*2-1)
  }
  blade.computeVertexNormals()
  return blade
}
const leaf = leafBlade()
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
  const solids = []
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
    const bounds = new T.Box3()
    for (let i = 0; i < position.count; i++) {
      pt.fromBufferAttribute(position, i).applyMatrix4(matrix)
      normal.fromBufferAttribute(n, i).applyNormalMatrix(normalMatrix)
      bounds.expandByPoint(pt)
      pos.push(pt.x, pt.y, pt.z)
      normals.push(normal.x, normal.y, normal.z)
      tex.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0)
      tint.push(color.r, color.g, color.b)
      kind.push(finish)
    }
    const {min,max}=bounds
    if (finish!==FINISH.leaf && finish!==FINISH.drape && finish!==FINISH.sky &&
        max.y>0.065 && max.y<2.8 && (max.x-min.x)*(max.z-min.z)*(max.y-min.y)>.0008)
      solids.push({min,max,start,end:start+position.count})
    if (geometry.index) {
      for (const i of geometry.index.array) index.push(start + i)
    } else {
      for (let i = 0; i < position.count; i++) index.push(start + i)
    }
  }
  function box(x, y, z, w, h, d, hue, finish = 0, r = 0, rotation = zero) {
    if (r > 0) {
      add(cushion(w, h, d, r, r >= 0.05 ? 3 : 1, (finish===FINISH.fabric || finish===FINISH.tapestry) && r>=.046), hue, finish, local(x, y, z, rotation, one))
    } else {
      add(cube, hue, finish, local(x, y, z, rotation, [w, h, d]))
    }
  }
  function oval(x, y, z, rx, ry, rz, hue, finish = 0, rotation = zero, simple = false) {
    add(finish===FINISH.leaf ? leaf : simple ? bead : sphere, hue, finish, local(x, y, z, rotation, [rx, ry, rz]))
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
  function bakeContact() {
    // Approximate ambient occlusion of the nearby cushions and table props.
    // Compute it once in room space, never in the frame loop.
    for(const {min,max,start,end} of solids) {
      const reach=Math.min(.24,.67*Math.cbrt((max.x-min.x)*(max.z-min.z)*(max.y-min.y)))
      for(let j=0;j<kind.length;j++) {
        const finish=kind[j]
        if((j>=start && j<end) || (finish!==2 && finish!==8 && finish!==10 && finish!==17 && finish!==18))continue
        const i=j*3
        const dx=Math.max(min.x-pos[i],Math.min(0,max.x-pos[i]))
        if(Math.abs(dx)>reach)continue
        const dy=Math.max(min.y-pos[i+1],Math.min(0,max.y-pos[i+1]))
        const dz=Math.max(min.z-pos[i+2],Math.min(0,max.z-pos[i+2]))
        const d2=dx*dx+dy*dy+dz*dz
        if(d2>=reach*reach)continue
        const d=Math.sqrt(d2)
        const facing=(dx*normals[i]+dy*normals[i+1]+dz*normals[i+2])/(d+.002)
        const ao=1-Math.max(0,.31+.27*facing)*(1-d/reach)**2
        tint[i]*=ao
        tint[i+1]*=ao
        tint[i+2]*=ao
      }
    }
  }
  function pack() {
    bakeContact()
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
