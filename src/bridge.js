// Convert the studio's editionData snapshot into a disposable, single-level
// walkthrough. Device steps keep their room IDs. Never write a project here.
import {maxRooms, prepare, rectangle} from './plan.js'
import {make} from './projects.js'

const kind = {
  living:'living', cinema:'living', dining:'dining', kitchen:'kitchen',
  master:'bed', guest:'bed', child:'kid', study:'study', wc:'bath', bath:'bath',
  entry:'entry', landing:'entry', stairs:'entry', closet:'entry', utility:'entry',
  balcony:'balcony', garden:'balcony'
}
const finishes = new Map([
  ['原木自然','oak'], ['现代极简','cream'], ['法式奶油','cream'],
  ['意式轻奢','walnut'], ['东方雅韵','walnut'],
  ['oak','oak'], ['cream','cream'], ['walnut','walnut']
])
const limit = (n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const sum = rows=>rows.reduce((s,r)=>s+r.weight,0)
const text = (value,max)=>String(value??'').trim().slice(0,max)

function shape(id,r){
  if(!/^[a-z][a-z0-9_]{0,31}$/i.test(id) || id in Object.prototype || id==='prototype')
    throw Error('无法沿用房间编号，请检查原方案')
  const type=r?.type||id
  if(!Object.hasOwn(kind,type)) throw Error('无法识别空间用途，请在原方案核对房间')
  const name=text(r.name,16),floor=Number(r.floor),area=Number(r.area)
  const invalid=()=>Error('请在户型页核对「'+(name||id)+'」的楼层、面积和轮廓')
  if(!name || !Number.isSafeInteger(floor) || floor<1 || !Number.isFinite(area) || area<0 ||
    typeof r.outline!=='string' || r.outline.length>16384) throw invalid()
  const points=r.outline.trim().split(/\s+/).map(pair=>{
    if(!/^\d{1,6},\d{1,6}$/.test(pair)) throw invalid()
    return pair.split(',').map(Number)
  })
  // Shoelace area and centroid are more robust than the centre of a bounding
  // rectangle for the entry and L-shaped landing in the two-level example.
  let twice=0,cx=0,cy=0
  for(let i=0;i<points.length;i++){
    const [x,y]=points[i], [u,v]=points[(i+1)%points.length]
    const cross=x*v-y*u
    twice+=cross
    cx+=(x+u)*cross
    cy+=(y+v)*cross
  }
  if(!twice) throw invalid()
  const low=[0,1].map(axis=>Math.min(...points.map(p=>p[axis])))
  const high=[0,1].map(axis=>Math.max(...points.map(p=>p[axis])))
  return {id,name,floor,area,type:kind[type],low,high,px:Math.abs(twice)/2,
    centre:[cx/(3*twice),cy/(3*twice)]}
}

function span(rows,axis){
  return Math.max(...rows.map(r=>r.high[axis]))-Math.min(...rows.map(r=>r.low[axis]))
}

function groups(data){
  if(!data?.rooms || Array.isArray(data.rooms) || typeof data.rooms!=='object')
    throw Error('未找到原方案的房间')
  const layers=new Map()
  for(const [id,value] of Object.entries(data.rooms)){
    const row=shape(id,value)
    if(!layers.has(row.floor)) layers.set(row.floor,[])
    layers.get(row.floor).push(row)
  }
  if(!layers.size) throw Error('请先在户型页添加房间')
  const result=[]
  for(const [floor,rooms] of [...layers].sort(([a],[b])=>a-b)){
    const parts=Math.ceil(rooms.length/maxRooms)
    if(parts>1){
      const axis=span(rooms,0)>span(rooms,1)?0:1
      rooms.sort((a,b)=>a.centre[axis]-b.centre[axis])
    }
    // Outdoor rooms deliberately carry zero billable area. Infer geometry
    // from the drawing scale, without changing the quotation or household.
    const known=rooms.filter(r=>r.area>0)
    const metresPerPixelSq=known.length
      ? known.reduce((a,r)=>a+r.area,0)/known.reduce((a,r)=>a+r.px,0)
      : 12*rooms.length/rooms.reduce((a,r)=>a+r.px,0)
    for(const row of rooms)row.weight=row.area||limit(row.px*metresPerPixelSq,2,60)
    for(let i=0;i<parts;i++){
      const slice=rooms.slice(Math.floor(i*rooms.length/parts),Math.floor((i+1)*rooms.length/parts))
      const key=i===0?String(floor):floor+'-'+(i+1)
      const label=floor+' 层'+(parts===1?'':' · '+(i+1)+'区')
      result.push({key,floor,label,ids:slice.map(r=>r.id),rows:slice})
    }
  }
  return result
}

export function floorGroups(data){
  return groups(data).map(({key,floor,label,ids})=>({key,floor,label,ids}))
}

function direct(rows){
  const area=sum(rows), scale=Math.sqrt(area/rows.reduce((s,r)=>s+r.px,0))
  for(const {low,high,px,weight} of rows){
    if(px!==(high[0]-low[0])*(high[1]-low[1]) || Math.abs(px*scale*scale/weight-1)>.1)return null
  }
  // Shared pixel edges are one variable, even when a narrow hallway has
  // to grow. Stretch that interval before considering any rearrangement.
  function coordinates(axis,ratio){
    const edges=[...new Set(rows.flatMap(r=>[r.low[axis],r.high[axis]]))].sort((a,b)=>a-b)
    const out=new Map([[edges[0],0]])
    for(let i=1;i<edges.length;i++){
      const edge=edges[i], prev=edges[i-1]
      let end=out.get(prev)+(edge-prev)*ratio
      for(const r of rows) if(r.high[axis]===edge) end=Math.max(end,out.get(r.low[axis])+1.32)
      out.set(edge,end)
    }
    return out
  }
  let lowScale=0, highScale=scale, rooms
  for(let step=0;step<20;step++){
    const ratio=step?(lowScale+highScale)/2:scale
    const x=coordinates(0,ratio), z=coordinates(1,ratio)
    rooms=rows.map(({id,type,name,low,high})=>rectangle(id,type,name,
      x.get(low[0]),z.get(low[1]),x.get(high[0]),z.get(high[1])))
    const delta=rooms.reduce((s,r)=>s+r.w*r.d,0)-area
    if(Math.abs(delta)<.005)break
    if(delta>0)highScale=ratio
    else lowScale=ratio
  }
  // Gaps, overlaps and detached walls are refitted below. The final result
  // must still satisfy the original prepare() checks in make().
  try{return prepare(rooms)}
  catch(error){
    if(/未连通|宽和深|重叠|位置和尺寸/.test(error.message)) return null
    throw error
  }
}

const minimum=1.48
function fit(rows){
  const exact=direct(rows)
  if(exact)return exact
  const area=sum(rows)
  const ratio=limit(span(rows,0)/span(rows,1),.45,2.2)
  const minExtent=minimum*Math.ceil(Math.sqrt(rows.length))
  const width=limit(Math.sqrt(area*ratio),minExtent,32)
  const depth=limit(area/width,minExtent,32)
  const result=new Map()
  // A full-height or full-width cut gives two contiguous pieces sharing a
  // wall. Reserve enough minimum-width cells on both sides for later cuts.
  function divide(list,origin,size){
    if(list.length===1){
      const [{id,type,name}]=list
      result.set(id,rectangle(id,type,name,...origin,origin[0]+size[0],origin[1]+size[1]))
      return
    }
    let best
    for(const axis of [0,1]){
      const sorted=[...list].sort((a,b)=>a.centre[axis]-b.centre[axis])
      const capacity=Math.floor((size[1-axis]+1e-8)/minimum)
      const required=n=>Math.ceil(n/capacity)*minimum
      const extent=span(sorted,axis)
      const start=Math.min(...sorted.map(r=>r.low[axis]))
      for(let i=1;i<list.length;i++){
        const a=sorted.slice(0,i), b=sorted.slice(i)
        const low=required(a.length), high=size[axis]-required(b.length)
        if(low>high+1e-8)continue
        const ratio=sum(a)/sum(list)
        const cut=limit(size[axis]*ratio,low,high)
        const r=Math.max(...a.map(t=>t.high[axis])), l=Math.min(...b.map(t=>t.low[axis]))
        const target=((r+l)/2-start)/extent
        const shapeLoss=(group,len)=>Math.abs(Math.log(
          (len/size[1-axis])/(span(group,axis)/span(group,1-axis))))
        const score=2.9*(r-l)/extent+Math.abs(ratio-target)+
          4*Math.abs(ratio-cut/size[axis])+.38*(shapeLoss(a,cut)+shapeLoss(b,size[axis]-cut))
        if(!best || score<best.score)best={a,b,axis,cut,score}
      }
    }
    if(!best)throw Error('房间过密，无法留出连通的墙面')
    const {a,b,axis,cut}=best
    const first=[...size], second=[...size], next=[...origin]
    first[axis]=cut
    second[axis]-=cut
    next[axis]+=cut
    divide(a,origin,first)
    divide(b,next,second)
  }
  divide(rows,[0,0],[width,depth])
  return rows.map(r=>result.get(r.id))
}

export function floorHome(data,floor,profile={},style){
  const all=groups(data)
  const group=all.find(g=>g.key===String(floor?.key??floor))
  if(!group) throw Error('没有找到这层的房间，请重新选择')
  const rows=all.flatMap(g=>g.rows)
  const needs=[profile.needs,profile.focus,profile.text].filter(Boolean).join('，')
  const quiet=data.limits?.quiet?'静音，':''
  const adapted={
    name:text(profile.name,80)||'家人们',
    members:text(profile.members,500),
    needs:text(quiet+needs,2000),
    style:finishes.get(style??profile.style)??'oak',
    area:limit(Number(profile.area)||rows.reduce((s,r)=>s+r.area,0)||sum(rows),35,400),
    bedrooms:limit(rows.filter(r=>r.type==='bed'||r.type==='kid').length,1,4),
    budget:limit(Number(profile.budget)||0,0,1e9)
  }
  return make(adapted,fit(group.rows),group.label+' · 轮廓近似')
}
