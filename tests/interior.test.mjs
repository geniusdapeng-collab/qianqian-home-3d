import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {generate} from '../src/plan.js'
import {furnish} from '../src/interior.js'
import {roomAt, spawn, walkable} from '../src/walk.js'

// Start at the actual viewpoint. Steps are shorter than walk.step's max
// substep. Only axis-aligned neighbours are legal, so diagonal cracks cannot
// make an otherwise blocked path pass.
function connected(rooms) {
  const stride = .065
  const start = spawn(rooms[0],rooms)
  const width = Math.ceil(Math.max(...rooms.map(r=>r.x+r.w/2))/stride)+2
  const seen = new Set(), queue = []
  function enqueue(i,j) {
    const key = i+j*width
    if(seen.has(key) || !walkable(rooms,start.x+i*stride,start.z+j*stride)) return
    seen.add(key)
    queue.push([i,j])
  }
  enqueue(0,0)
  for (const [i,j] of queue) {
    enqueue(i-1,j); enqueue(i+1,j)
    enqueue(i,j-1); enqueue(i,j+1)
  }
  for (const room of rooms) {
    const {x,z}=spawn(room,rooms)
    assert.equal(roomAt(rooms,x,z),room,room.name)
    assert.ok(walkable(rooms,x,z),room.name+'的初始视点被占用')
    const i=Math.round((x-start.x)/stride), j=Math.round((z-start.z)/stride)
    const near = [i-1,i,i+1].some(a=>[j-1,j,j+1].some(b=>seen.has(a+b*width)))
    assert.ok(near,room.name+'无法从客厅步行到达')
  }
}

for (const [area,bedrooms,style] of [
  [35,3,'oak'],[44,4,'walnut'],[58,3,'cream'],[80,3,'oak'],
  [84,1,'cream'],[85,2,'walnut'],[120,3,'oak'],[400,4,'walnut']
]) {
  test(`家具落位后从客厅到每间房都有通路 · ${area}㎡ ${bedrooms}室`,()=>{
    const profile={area,bedrooms,style,members:'孩子',needs:'阅读与工作'}
    const rooms=generate(profile)
    const objects=[]
    try {
      for (const room of rooms) {
        const group = new Group()
        const art = furnish(group,room,profile)
        const [mesh] = group.children
        objects.push({art,mesh})
        room.obstacles = art.obstacles
        assert.equal(group.children.length,1)
        assert.ok(Number.isFinite(mesh.geometry.boundingSphere.radius))
        assert.ok(art.hotspots.some(h=>h.kind==='light'))
        assert.equal(art.hotspots.some(h=>h.kind==='curtain'),room.windows.length>0)
        art.update({light:24,curtain:0,hour:21,temp:23,mode:'movie'},2)
        const uniforms = mesh.material.uniforms
        assert.equal(uniforms.draw.value,0)
        assert.equal(uniforms.day.value,0)
        assert.equal(uniforms.movie.value,1)
        art.update({light:80,curtain:100,hour:12,temp:24,mode:'home'},3)
        assert.equal(uniforms.draw.value,1)
        assert.equal(uniforms.day.value,1)
        assert.equal(uniforms.movie.value,0)
      }
      connected(rooms)
    } finally {
      for(const {art,mesh} of objects){
        art.dispose()
        mesh.geometry.dispose()
      }
    }
  })
}
