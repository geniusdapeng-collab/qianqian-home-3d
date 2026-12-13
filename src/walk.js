export function roomAt(rooms,x,z){
  return rooms.find(r=>Math.abs(x-r.x)<=r.w/2+.0001 && Math.abs(z-r.z)<=r.d/2+.0001)
}

// The same openings drive geometry and navigation. Leave clearance for the visitor.
export function walkable(rooms,x,z,margin=.23){
  const room=roomAt(rooms,x,z)
  if(!room) return false
  const u=x-room.x,v=z-room.z
  for(const [side,dist,offset] of [['N',room.d/2+v,u],['S',room.d/2-v,u],['W',room.w/2+u,v],['E',room.w/2-u,v]]){
    if(dist<margin && !room.doors.some(d=>d.side===side && Math.abs(offset-d.offset)<d.width/2-margin*.75)) return false
  }
  return !room.obstacles?.some(b=>Math.abs(u-b.x)<b.w/2+margin*.5 && Math.abs(v-b.z)<b.d/2+margin*.5)
}

export function spawn(room,rooms){
  const tx=room.x+room.w*(room.type==='kitchen'?-.34:.39),tz=room.z+room.d*.4
  for(let radius=0;radius<Math.max(room.w,room.d)*1.5;radius+=.16){
    const steps=Math.ceil(radius*36)+1
    for(let i=0;i<steps;i++){
      const angle=i*Math.PI*2/steps
      const x=tx+Math.sin(angle)*radius,z=tz+Math.cos(angle)*radius
      if(roomAt(rooms,x,z)===room && walkable(rooms,x,z))return {x,z}
    }
  }
  return {x:room.x,z:room.z}
}

export function step(rooms,pos,dx,dz){
  const n=Math.ceil(Math.hypot(dx,dz)/.07)
  for(let i=0;i<n;i++){
    if(walkable(rooms,pos.x+dx/n,pos.z))pos.x+=dx/n
    if(walkable(rooms,pos.x,pos.z+dz/n))pos.z+=dz/n
  }
  return pos
}

export function pieces(room,side){
  const length='NS'.includes(side)?room.w:room.d
  const openings=room.windows.includes(side)?[{offset:0,width:length*.72,base:.15,top:2.65}]:
    room.doors.filter(d=>d.side===side).map(d=>({...d,base:0,top:2.32})).sort((a,b)=>a.offset-b.offset)
  let cursor=-length/2
  const parts=[]
  function add(left,right,bottom,top,kind='wall'){
    if(right-left>.001 && top-bottom>.001) parts.push({mid:(left+right)/2,len:right-left,y:(bottom+top)/2,h:top-bottom,kind})
  }
  for(const {offset,width,base,top} of openings){
    const a=offset-width/2,b=offset+width/2
    add(cursor,a,0,2.9)
    add(a,b,0,base)
    add(a,b,top,2.9)
    if(!base){
      add(a-.04,a+.01,0,top,'wood')
      add(b-.01,b+.04,0,top,'wood')
      add(a-.04,b+.04,top,top+.05,'wood')
    }
    cursor=b
  }
  add(cursor,length/2,0,2.9)
  return parts
}
