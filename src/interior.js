import * as T from 'three'
import { FINISH as F, randomSequence, workshop } from './artMesh.js'
import { makeLighting } from './artLight.js'

// All half-planes below use the same room-local axes as the walking model.
// For objects next to a wall, +z faces into the room.
const pi = Math.PI, angle = {N:0, W:pi/2, S:pi, E:-pi/2}
const black = 0x262121, gold = 0xbb8655, ivory = 0xf4eadb, white = 0xfff9ee
const hues = {
  oak:    {wood:0xa16640, floor:0xc79262, couch:0xe0ceb1, trim:0x533223, accent:0xb3542b, deep:0x526153, rug:0xc9b8a2},
  cream:  {wood:0xc39770, floor:0xdac5a4, couch:0xefe8dd, trim:0x795e51, accent:0xc98472, deep:0x849c98, rug:0xdcd4c9},
  walnut: {wood:0x633f33, floor:0x99684d, couch:0xb79e7f, trim:0x34211f, accent:0x995037, deep:0x304c51, rug:0xa9aaa3}
}


function portions(room, side, glass) {
  const length = 'NS'.includes(side) ? room.w : room.d
  const flip = 'SW'.includes(side) ? -1 : 1
  const cuts = room.doors.filter(g => g.side === side)
    .map(g => [flip * g.offset - g.width / 2 - .12, flip * g.offset + g.width / 2 + .12])
  if (!glass && room.windows.includes(side)) cuts.push([-.43*length, .43*length])
  cuts.sort((a,b) => a[0]-b[0])
  let left = -length/2+.18
  const gaps = []
  for (const [start,end] of [...cuts, [length/2-.18,length/2]]) {
    if (start > left) gaps.push({side, len:start-left, mid:(left+start)/2})
    left = Math.max(end,left)
  }
  return gaps
}
function longest(room, sides, glass = false) {
  return [...sides].flatMap(side => portions(room,side,glass)).sort((a,b) => b.len-a.len)[0]
}

export function furnish(group, room, profile) {
  const {w,d,type,windows} = room
  const style = hues[profile.style] ?? hues.oak
  const {wood,trim,couch,accent,deep} = style
  const random = randomSequence(233 + Math.round(10*w))
  const kit = workshop()
  const {place, point, box, oval, drum, rod, hoop, add} = kit
  const obstacles = [], hotspots = [], shadows = []
  let tv, seat, accentLight
  function hotspot(kind,x,y,z) {
    const q = point(x,y,z)
    hotspots.push({kind, x:q.x, y:q.y, z:q.z})
  }
  function foot(x,z,width,depth,strength=.59,softness=.3,solid=true) {
    const c = point(x,0,z), a = point(x+width/2,0,z+depth/2), b = point(x-width/2,0,z+depth/2)
    const data = {x:c.x,z:c.z,w:2*Math.max(Math.abs(a.x-c.x),Math.abs(b.x-c.x)),
      d:2*Math.max(Math.abs(a.z-c.z),Math.abs(b.z-c.z))}
    if (solid) obstacles.push(data)
    shadows.push({...data,strength,softness})
  }
  function wall(side,fn) {
    const ns = 'NS'.includes(side)
    const x = side==='E' ? w/2 : side==='W' ? -w/2 : 0
    const z = side==='S' ? d/2 : side==='N' ? -d/2 : 0
    place(x,0,z,angle[side],1,()=>fn(ns?w:d,ns?d:w))
  }
  function windowBay(side,width) {
    const edge = width*.36
    box(0,1.4,.009,2*edge,2.5,.012,white,F.sky)
    for (const i of [-1,1]) {
      box(edge*i,1.4,.047,.055,2.53,.084,black)
      box(edge*i/3,1.4,.05,.036,2.5,.068,black)
      box(0,1.4+1.23*i,.051,2*edge,.049,.075,black)
      // Two leaves of fabric share an anchor; the shader grows each leaf
      // toward the centre without scaling its folds into a flat rectangle.
      const along = 'NS'.includes(side)
      const sign = 'NE'.includes(side)? -i : i
      const cloth = new T.PlaneGeometry(.0001,2.71,100,5)
      const params = new T.Color().setRGB(edge*1.11,sign,along?.5:1)
      place(edge*i*1.098,1.413,.146,0,1,()=>add(cloth,params,F.drape))
    }
    box(0,2.774,.15,2.23*edge,.045,.093,trim,F.wood)
    box(0,.143,.071,edge*2+.083,.037,.147,ivory,F.stone)
    if (side===windows[0]) hotspot('curtain',edge*.86,1.7,.18)
  }
  function shell() {
    for(const m of group.userData.walls ?? []) {
      m.updateMatrix()
      add(m.geometry,m.material.color,m.material.color.getHex()===0x805e48 ? F.wood:F.wall,m.matrix)
      m.visible = false
    }
    const wet = ['bath','kitchen','balcony'].includes(type)
    box(0,-.032,0,w,.064,d,wet?0xd0c1ad:style.floor,wet?F.tile:F.floor)
    box(0,2.93,0,w,.06,d,ivory,F.ceiling)
    for(const side of 'NSWE') wall(side,width=>{
      if(windows.includes(side)) windowBay(side,width)
      for(const {mid,len} of portions(room,side,true)) box(mid,.049,.071,len,.098,.024,trim,F.wood)
      box(0,2.839,.132,width-.125,.097,.14,ivory,F.wall)
      box(0,2.857,.205,width-.33,.021,.012,white,F.glow)
      box(0,2.889,.335,width-.65,.021,.023,trim)
      const count = Math.max(1,Math.min(8,Math.floor(width/1.55)))
      for(let i=0;i<count;i++){
        const x = (i-(count-1)/2)*(width-.7)/count
        drum(x,2.884,.335,.068,.023,black)
        drum(x,2.868,.335,.045,.012,white,F.glow)
      }
    })
    const thermostat = [...'ENWS'].map(side=>longest(room,side)).find(g=>g && g.len>.44)
    if (thermostat && thermostat.len>.43) wall(thermostat.side,()=>{
      const x = thermostat.mid+.5*thermostat.len-.21
      box(x,1.43,.088,.156,.156,.045,trim,F.brass,.013)
      box(x,1.43,.115,.139,.139,.011,black)
      hoop(x,1.43,.123,.042,.004,0x8de3ed,F.glow,[0,0,0])
      hotspot('temp',x,1.43,.145)
    })
  }
  function green(x,y,z,scale=1,tall=false) {
    place(x,y,z,0,scale,()=>{
      drum(0,.19,0,.203,.38,0xc8aa8e,F.stone,.153)
      drum(0,.385,0,.177,.014,trim)
      hoop(0,.386,0,.195,.009,0xb89975)
      if (y===0) foot(0,0,.29,.29,.54,.21*scale)
      const count = tall ? 47 : 13
      if(tall) rod([0,.37,0],[.04,1.7,0],.022,trim)
      for(let i=0;i<count;i++){
        const a = i*2.4, t = i/count, r = (.49-.26*t)*(.44+.56*random())
        const h = tall ? .88 + t*1.16 : .48+.57*t
        const x = r*Math.cos(a), z = r*Math.sin(a)
        rod([.02,tall?Math.min(1.69,h-.32):.37,0],[x,h,z],.007,0x48512e)
        const green = [0x47613a,0x738144,0x31482c,0x254330,0x799351][i%5]
        const bend = random()*.91-.23
        oval(x,h,z,.084,.021,.158,green,F.leaf,[bend,pi/2-a,random()-.48],true)
        if(tall) oval(x*.79,h-.08,z*.81,.069,.013,.115,green,F.leaf,[-.74,pi-a,.67],true)
      }
    })
  }
  function paper(x,y,z,count=3) {
    for(let i=0;i<count;i++) {
      place(x,y+.027*i,z,(i-1)*.16,1,()=>{
        box(0,.013,0,.207,.026,.271,[deep,accent,trim,ivory][i%4])
        box(.004,.013,.001,.204,.021,.264,ivory)
      })
    }
  }
  function pendant(x,z) {
    place(x,0,z,.58,1,()=>{
      drum(0,2.863,0,.184,.061,trim,F.brass)
      for(const side of [-1,1]) {
        rod([side*.125,2.86,0],[side*.301,2.37,0],.005,trim)
      }
      rod([-.63,2.37,0],[.63,2.37,0],.013,gold,F.brass)
      for(let i=-2;i<=2;i++){
        const edge = Math.sin(2*i)*.12
        const level = 2.25+.13*Math.sin(i*1.63)
        const radius = .124+.037*Math.cos(i*1.45)
        const x = i*.285
        rod([x,2.37,0],[x,level,edge],.011,gold,F.brass)
        oval(x,level,edge,radius,radius,radius,ivory,F.glow)
        drum(x,level+radius-.01,edge,.032,.037,gold,F.brass)
      }
    })
    hotspot('light',x,2.21,z)
  }
  function easyChair(x,z) {
    place(x,0,z,1.18,1,()=>{
      foot(0,0,.67,.63)
      for(const i of [-1,1]){
        for(const j of [-1,1])rod([i*.332,.018,j*.322],[i*.285,.43,j*.245],.026,trim,F.wood)
        rod([i*.344,.23,-.32],[i*.344,.68,-.21],.022,wood,F.wood)
        rod([i*.344,.27,.25],[i*.344,.60,.24],.022,wood,F.wood)
        box(i*.344,.638,0,.077,.055,.61,wood,F.wood,.024,[.15,0,0])
      }
      box(0,.39,0,.69,.196,.71,accent,F.fabric,.088,[-.06,0,0])
      box(0,.677,-.255,.696,.61,.168,accent,F.fabric,.081,[-.32,0,0])
      box(0,.563,-.053,.466,.238,.158,ivory,F.fabric,.075,[-.22,0,.09])
    })
  }
  function throwBlanket(x) {
    // Map a cloth grid over the seat lip. Let each fold open out slightly
    // as the fabric falls, then end it in individually modelled tassels.
    const cloth = new T.PlaneGeometry(1,1,44,32)
    const {position,uv} = cloth.attributes
    function drape(u,v) {
      const a=Math.max(0, Math.min(Math.PI/2,(v-.42)*8.4))
      const fall=Math.max(0,v-.42-Math.PI/16.8)
      const fold=.017*Math.sin(u*27+v*1.7)+.005*Math.sin(u*73+v*1.3)
      const ripple=fold+.014*Math.sin(u*14-v)
      return [x+(u-.5)*(.55+.063*v)+.047*Math.sin(3*v),
        .573-(.103+ripple)*(1-Math.cos(a))+ripple-.747*fall+.021*Math.cos(u*13)*v,
        .09+Math.min(v,.42)*.859+(.155+ripple)*Math.sin(a)+.071*fall]
    }
    for(let i=0;i<position.count;i++)position.setXYZ(i,...drape(uv.getX(i),uv.getY(i)))
    cloth.computeVertexNormals()
    add(cloth,deep,F.knit)
    for(let i=0;i<=39;i++) {
      const [x,y,z]=drape(i/39,1)
      rod([x,y,z],[x+.008*Math.sin(i),y-.071-.011*Math.sin(i*7),z+.019],.0033,ivory,F.fabric)
    }
  }
  function sofa(length) {
    const bays = length>2.5?3:2
    const seatW = (length-.35)/bays
    if(length>2.68)throwBlanket(length*.169)
    foot(0,0,length-.11,.947,.76,.46)
    box(0,.135,0,length-.28,.19,.87,trim,F.wood,.026)
    box(0,.265,0,length,.216,1.04,couch,F.fabric,.087)
    box(0,.583,-.421,length,.633,.232,couch,F.fabric,.093,[-.09,0,0])
    for(let j=0;j<bays;j++){
      const x = (j-(bays-1)/2)*seatW
      box(x,.423,.068,seatW-.012,.204,.943,couch,F.fabric,.084)
      box(x,.712,-.252,seatW-.018,.596,.242,couch,F.fabric,.115,[-.235,0,.006*(j-1)])
    }
    for (const i of [-1,1]) {
      box(i*(length/2-.109),.5,.045,.235,.396,.995,couch,F.fabric,.093)
      box(i*(length/2-.46),.744,-.012,.473,.493,.183,i>0?deep:accent,F.fabric,.088,[-.32,i*-.44,i*.19])
      if (length>2.85) box(i*(length/2-.798),.679,.057,.43,.41,.168,i<0?ivory:accent,F.tapestry,.082,[-.4,i*.26,i*-.16])
    }
  }
  function sideTable(x,z) {
    place(x,0,z,0,1,()=>{
      foot(0,0,.361,.361,.6,.28)
      drum(0,.027,0,.179,.041,trim,F.wood)
      drum(0,.274,0,.146,.46,wood,F.wood,.128,28)
      drum(0,.512,0,.239,.035,trim,F.wood,.226,44)
      paper(0,.531,0,2)
      drum(0,.648,0,.051,.114,ivory)
      drum(0,.708,0,.044,.015,gold,F.brass)
    })
  }
  function table() {
    foot(0,0,1.08,.77,.57,.45)
    drum(0,.052,0,.341,.045,black)
    drum(0,.19,0,.298,.249,trim,F.wood,.37,64)
    for(let j=0;j<56;j++){
      const a=2*pi*j/56
      const c=Math.cos(a),s=Math.sin(a)
      rod([c*.365,.069,s*.365],[c*.296,.311,s*.296],.011,wood,F.wood)
    }
    drum(0,.346,0,.544,.055,0xe0ccaf,F.stone,.53,58)
    hoop(0,.318,0,.517,.008,gold,F.brass)
    paper(.185,.373,.079)
    drum(-.185,.396,.119,.134,.046,trim,F.wood)
    drum(-.185,.463,.119,.069,.101,0xede3d4,F.paint,.052)
    drum(-.185,.515,.119,.059,.004,0x653416)
    hoop(-.116,.47,.119,.031,.009,ivory,F.paint,[0,0,0])
    // Unglazed vase, stems and small flower clusters.
    place(-.064,.374,-.218,0,1,()=>{
      drum(0,.062,0,.088,.124,0xc99463,F.stone,.062)
      drum(0,.157,0,.042,.068,0xc99463,F.stone,.088)
      drum(0,.209,0,.044,.04,0xc99463,F.stone)
      hoop(0,.228,0,.043,.004,gold,F.brass)
      for(let i=0;i<12;i++){
        const a=i*2.4, x=.173*Math.sin(a), z=.14*Math.cos(a)
        const y=.509+.107*Math.cos(i*3.9)
        rod([0,.173,0],[x,y,z],.003,0x616237)
        oval(.68*x,.117+.52*y,.68*z,.021,.058,.007,deep,F.leaf,[.61,a,.27],true)
        for(let j=0;j<5;j++){
          const b=2*pi*j/5
          oval(x+.019*Math.cos(b),y,z+.019*Math.sin(b),.021,.016,.027,
            i%4===0?accent:ivory,F.paint,[.37,b,.24],true)
        }
        oval(x,y+.017,z,.012,.012,.012,gold,0,[0,0,0],true)
      }
    })
  }
  function media() {
    const open = [...'SEWN'].map(side=>longest(room,side)).find(g=>g && g.len>=1.18)
    if(!open) return
    wall(open.side,()=>{
      const length = Math.min(2.29,open.len-.05)
      const width = Math.min(1.68,length*.82)
      place(open.mid,0,0,0,1,()=>{
        box(0,1.434,.081,length,2.82,.037,trim,F.wood)
        for(let i=-.5*length+.025;i<length/2;i+=.048) box(i,1.434,.116,.03,2.82,.042,wood,F.wood)
        box(0,1.368,.15,width+.093,width*.5625+.092,.051,black,0,.02)
        box(0,1.368,.182,width,.5625*width,.013,0x121519,F.screen)
        tv = point(0,1.368,.201)
        box(0,.319,.266,length-.07,.351,.383,wood,F.wood,.018)
        for(let i=-1;i<=1;i++) box(i*length*.317,.32,.466,length*.31,.286,.021,ivory)
        box(0,.502,.368,length*.465,.049,.124,black,0,.015)
        green(-length*.378,.495,.288,.32)
        foot(0,.259,length-.1,.38,.61,.21)
      })
    })
  }
  function living() {
    const long = longest(room,'N',true)
    const length = Math.min(w*.539,3.6,long?.len??0)
    if(length>1.21 && d>1.96){
      const scale = Math.min(1,d/3.15,w/3.24)
      const z = -d/2+.218+.56*scale
      place(long.mid,0,z,0,scale,()=>sofa(length/scale))
      seat = point(long.mid,1.16,z+.175)
      if(w>4.48 && d>3.52) {
        const x = long.mid - length/2-.345
        if (x>-.5*w+.31) {
          foot(x,z,.4,.4,.47)
          drum(x,.038,z,.24,.06,black)
          rod([x,.035,z],[x,1.756,z],.021,gold,F.brass)
          accentLight = point(x,1.58,z)
          drum(x,1.58,z,.203,.395,ivory,F.glow,.341,48)
          hoop(x,1.386,z,.338,.009,gold,F.brass)
          hoop(x,1.78,z,.202,.009,gold,F.brass)
        }
        if (long.mid+length/2+1.1<w/2) green(long.mid+length/2+.636,0,z,.98,true)
      }
    }
    if(d>2.88 && w>2.35) {
      const scale = Math.min(1,w/4.6,d/4.38)
      const x = -.047*w, z = -.059*d
      box(x,.013,z,4.13*scale,.027,2.967*scale,style.rug,F.rug,.012)
      place(x,0,z,0,scale,table)
      if(w>4.92 && d>4 && windows.includes('W')) {
        easyChair(-w*.33,.061*d)
        sideTable(-w*.346,.061*d+.783)
      }
    }
    if(w>4.72 && d>4 && windows.includes('W')) green(-w/2+.738,0,d/2-.76,.97,true)
    media()
    const gallery = longest(room,'E')
    if(gallery && gallery.len>1.26 && tv && Math.abs(tv.z) > d/2-.24) {
      wall('E',()=>print(gallery.mid,1.625,Math.min(1.36,gallery.len*.71)))
    }
    if(w>2.25 && d>2.15) pendant(-.072*w,-.093*d)
  }
  function print(x,y,width) {
    const h = width*.677
    box(x,y,.092,width,h,.048,trim,F.wood)
    box(x,y,.12,width-.048,h-.048,.012,ivory)
    box(x,y,.13,width*.81,h*.767,.012,white,F.art)
  }
  function bedside(x) {
    foot(x,.478,.425,.426,.72)
    box(x,.239,.478,.48,.44,.43,wood,F.wood,.023)
    box(x,.351,.706,.426,.159,.024,ivory,0,.012)
    box(x,.158,.706,.426,.159,.024,ivory,0,.012)
    drum(x,.495,.478,.114,.052,trim,F.wood)
    rod([x,.523,.478],[x,.832,.478],.014,gold,F.brass)
    oval(x,.861,.478,.139,.139,.139,ivory,F.glow)
  }
  function teddy(x,y,z) {
    place(x,y,z,-.26,1,()=>{
      const fur = 0xbb8557
      oval(0,.16,0,.132,.165,.11,fur,F.fabric)
      oval(0,.364,0,.155,.148,.123,fur,F.fabric)
      for (const i of [-1,1]) {
        oval(i*.107,.473,0,.064,.064,.044,fur,F.fabric)
        oval(i*.152,.197,.012,.051,.106,.059,fur,F.fabric,[0,0,i*.4])
        oval(i*.094,.061,.052,.067,.063,.107,fur,F.fabric)
        oval(i*.054,.382,.111,.012,.012,.012,black)
      }
      oval(0,.334,.109,.067,.05,.027,ivory)
      oval(0,.347,.132,.025,.018,.013,black)
    })
  }
  function bedroom() {
    const slot = longest(room,'WENS') ?? longest(room,'WENS',true)
    if (!slot) return
    const child = type==='kid'
    wall(slot.side,(span,depth)=>{
      // Leave a continuous lane from adjacent doors around the foot of the bed.
      const lateral = {W:'SN', E:'NS', N:'WE', S:'EW'}[slot.side]
      const clearance = Math.min(.569,span*.31)
      const [left,right] = [...lateral].map(side=>room.doors.some(g=>g.side===side)?clearance:.18)
      const lo = Math.max(slot.mid-slot.len/2,-span/2+left)
      const hi = Math.min(slot.mid+slot.len/2,span/2-right)
      if (hi-lo>.41) {
        slot.len = hi-lo
        slot.mid = (lo+hi)/2
      }
      const scale = Math.min(1,(depth-.584)/2.25,slot.len/1.73)
      const width = child?1.245:Math.min(1.82,slot.len/scale-.145)
      const count = child?1:2
      place(slot.mid,0,0,0,scale,()=>{
        foot(0,1.21,width,2.02,.75,.38)
        box(0,.172,1.23,width-.094,.236,1.918,trim,F.wood,.04)
        box(0,.284,1.207,width+.079,.203,2.07,wood,F.wood,.041)
        box(0,.417,1.206,width,.243,2.017,ivory,F.fabric,.086)
        box(0,.637,.192,width+.113,1.025,.18,wood,F.wood,.032)
        for(let i=0;i<5;i++) box((i-2)*width/5,.765,.324,width/5-.009,.69,.146,
          child ? 0x82aba8 : couch,F.fabric,.067)
        for(let i=0;i<count;i++) {
          const x=(i-(count-1)/2)*width/count
          box(x,.662,.627,.751,.18,.48,white,F.fabric,.087,[-.33,0,.018])
        }
        box(0,.535,1.563,width+.068,.195,1.389,child?0xbed8d6:0xe3d8c7,F.fabric,.096)
        box(0,.635,.957,width+.077,.111,.296,white,F.fabric,.05)
        box(0,.651,1.788,width+.078,.048,.462,child?accent:deep,F.tapestry,.023)
        for (const i of [-1,1]){
          const x=i*width*.34
          box(x,.814,.512,.44,.417,.153,child?ivory:deep,F.tapestry,.075,[-.24,0,-i*.12])
        }
        if(child)teddy(-.238,.54,.748)
        for(const i of [-1,1]) if(slot.len/scale>width+1.27)bedside(i*(width/2+.361))
      })
      if(!windows.includes(slot.side) && slot.len>1.08) print(slot.mid,1.85,Math.min(1.36,slot.len*.6))
      if(slot.len>1.59 && depth>1.93)box(slot.mid,.015,depth*.51,slot.len*.85,.028,depth*.719,style.rug,F.rug,.012)
    })
  }
  function chair(x,z,a) {
    place(x,0,z,a,1,()=>{
      foot(0,0,.426,.43,.53,.238)
      for(const i of [-1,1]) {
        for(const j of [-1,1]) rod([i*.192,.017,j*.19],[i*.151,.41,j*.154],.022,trim,F.wood)
        rod([i*.169,.393,-.157],[i*.181,.807,-.233],.021,wood,F.wood)
      }
      box(0,.446,0,.487,.098,.453,couch,F.fabric,.044)
      box(0,.761,-.227,.478,.237,.092,deep,F.fabric,.041,[-.145,0,0])
    })
  }
  function workroom() {
    const slot = longest(room,'WNES') ?? longest(room,'WNES',true)
    if(!slot)return
    wall(slot.side,(_,depth)=>{
      const scale = Math.min(1,slot.len/1.94,(depth-.5)/1.312)
      place(slot.mid,0,.074,0,scale,()=>{
        foot(0,.361,1.81,.634,.47)
        for(const i of [-1,1])box(i*.826,.358,.36,.088,.719,.611,wood,F.wood)
        box(0,.738,.352,1.866,.079,.687,wood,F.wood,.018)
        box(0,.791,.238,.36,.033,.172,black,0,.012)
        rod([0,.811,.21],[0,1.15,.21],.039,black)
        box(0,1.136,.208,.833,.501,.064,black,0,.022)
        box(0,1.136,.243,.793,.45,.016,white,F.art)
        box(0,.795,.529,.39,.023,.12,ivory,0,.009)
        for(let i=-6;i<=6;i++)box(.027*i,.809,.528,.024,.008,.096,couch)
        paper(-.637,.785,.405,4)
        green(.667,.782,.229,.369)
        chair(0,1.003,pi)
        for(let j=0;j<2;j++){
          const h=1.608+j*.452
          box(0,h,.143,1.85,.047,.273,wood,F.wood)
          box(0,h-.03,.243,1.79,.016,.016,ivory,F.glow)
          for(let i=0;i<22;i++) {
            const height=.148+.174*random()
            const x=(i-10.5)*.07
            if((j===0 && i<8) || (j===1 && i>14))continue
            box(x,h+.026+height/2,.156,.064,height,.171,[deep,ivory,trim,accent,couch][Math.floor(random()*5)])
            box(x,h+.076,.245,.046,.008,.014,gold,F.brass)
          }
        }
        paper(.576,2.089,.144)
      })
    })
  }
  function pantry() {
    const slot = longest(room,'ENWS') ?? longest(room,'ENWS',true)
    if (!slot) return
    wall(slot.side,(_,depth)=>{
      const scale = Math.min(1,slot.len/2.08,(depth-.53)/.761)
      const length = Math.min(3.67,slot.len/scale)
      place(slot.mid,0,.063,0,scale,()=>{
        foot(0,.342,length,.602,.69,.328)
        box(0,.466,.319,length,.839,.579,trim,F.wood)
        box(0,.893,.35,length,.061,.646,ivory,F.stone,.017)
        box(0,1.285,.054,length,.751,.063,0xe0d5c7,F.tile)
        const count = Math.max(4,Math.ceil(length/.564)), delta=length/count
        box(0,1.978,.226,length,.8,.391,trim,F.wood)
        box(0,1.574,.364,length-.096,.027,.047,ivory,F.glow)
        for(let i=0;i<count;i++) {
          const x=(i-(count-1)/2)*delta
          box(x,.489,.623,delta-.014,.738,.038,wood,F.wood)
          box(x,.801,.653,delta*.564,.018,.024,gold,F.brass)
          box(x,1.983,.436,delta-.014,.78,.037,ivory)
        }
        const sink = -.252*length, cook = .245*length
        box(sink,.931,.389,.622,.021,.386,trim,0,.01)
        box(sink,.945,.389,.557,.012,.334,0x706a61,F.brass)
        rod([sink,.935,.164],[sink,1.273,.164],.021,gold,F.brass)
        rod([sink,1.273,.16],[sink,1.273,.35],.021,gold,F.brass)
        box(cook,.945,.386,.731,.037,.43,black,0,.017)
        for(const i of [-1,1]) hoop(cook+i*.175,.967,.386,.107,.006,0x766f6c)
        drum(cook+.171,1.047,.382,.133,.169,accent,F.paint,.117)
        drum(cook+.171,1.138,.382,.107,.026,trim,F.brass,.141)
        drum(cook+.171,1.171,.382,.034,.035,black)
        green(-.023,.932,.288,.293)
      })
    })
  }
  function dining() {
    const scale = Math.min(1,(Math.min(w,d)-.95)/1.837)
    const a = w>d ? pi/2 : 0
    const x = 0, z = d>4 ? .213 : 0
    place(x,0,z,a,scale,()=>{
      foot(0,0,.831,1.652,.39,.347)
      box(0,.75,0,.909,.067,1.734,wood,F.wood,.03)
      for(const i of [-1,1]){
        box(0,.381,i*.576,.591,.713,.087,trim,F.wood,.015)
        for(const j of [-1,1]){
          chair(i*.641,j*.437,i*-.5*pi)
          const x=i*.265,z=j*.437
          box(x,.793,z,.314,.014,.509,deep,F.fabric,.006)
          drum(x,.807,z,.131,.019,ivory,F.paint,.108)
          hoop(x,.818,z,.111,.004,gold,F.brass)
          drum(x,.869,z+.17,.045,.126,ivory,F.paint,.038)
          for(const p of [-1,1])box(x,.809,z-.155+p*.009,.237,.009,.008,wood,F.wood)
        }
      }
      green(0,.786,0,.432)
    })
    if(Math.min(w,d)>2.25) pendant(x,z)
  }
  function bathroom() {
    const slot = longest(room,'NWES')
    if(!slot)return
    wall(slot.side,(_,depth)=>{
      const scale=Math.min(1,slot.len/1.928,(depth-.47)/.94)
      place(slot.mid,0,.068,0,scale,()=>{
        box(0,1.379,.019,1.83,2.743,.037,0xccbcaa,F.tile)
        foot(-.38,.295,.94,.53)
        box(-.38,.493,.305,.97,.508,.494,wood,F.wood,.027)
        box(-.38,.76,.298,1,.054,.554,ivory,F.stone,.013)
        box(-.38,.842,.309,.648,.159,.36,white,F.stone,.066)
        box(-.38,.923,.309,.561,.017,.286,0xc4bbb1,0,.008)
        rod([-.38,.9,.127],[-.38,1.142,.127],.018,gold,F.brass)
        rod([-.38,1.142,.127],[-.38,1.142,.317],.018,gold,F.brass)
        hoop(-.38,1.646,.087,.426,.027,ivory,F.glow,[0,0,0])
        drum(-.38,1.646,.081,.408,.04,0x526279,F.mirror,.408,52,[pi/2,0,0])
        foot(.506,.418,.413,.75)
        box(.506,.558,.161,.409,.567,.222,white,0,.051)
        drum(.506,.845,.161,.033,.017,black)
        box(.506,.221,.454,.384,.419,.632,ivory,0,.102)
        box(.506,.461,.491,.419,.059,.54,white,0,.026)
        hoop(.506,1.6,.128,.176,.022,gold,F.brass,[0,0,0])
        box(.506,1.209,.128,.246,.549,.048,deep,F.fabric,.021)
      })
    })
  }
  function hall() {
    const slot=longest(room,'WENS')
    if(slot && slot.len>.79)wall(slot.side,(_,depth)=>{
      const span=Math.min(slot.len,2.14)
      print(slot.mid,1.65,Math.min(1.43,span*.695))
      if (depth<1.28) return
      foot(slot.mid,.235,span,.295,.69,.176)
      box(slot.mid,.463,.225,span,.696,.308,wood,F.wood,.022)
      for(let i=-1;i<=1;i++)box(slot.mid+i*.329*span,.461,.386,span*.322,.64,.016,ivory)
      green(slot.mid-span*.314,.812,.24,.271)
      paper(slot.mid+.21*span,.812,.24)
    })
    if (w>d) box(0,.015,0,w*.821,.028,d*.417,deep,F.rug,.011)
    else box(0,.015,0,w*.417,.028,d*.821,deep,F.rug,.011)
  }
  function balcony() {
    const slot=longest(room,'NWES',true)
    if(!slot) return
    wall(slot.side,(_,depth)=>{
      const scale = Math.min(1,slot.len/1.93,(depth-.48)/1.212)
      place(slot.mid,0,0,0,scale,()=>{
        green(-.536,0,.575,.813,true)
        easyChair(.313,.641)
      })
    })
  }
  shell()
  const furnishType = {living,bed:bedroom,kid:bedroom,study:workroom,dining,kitchen:pantry,bath:bathroom,entry:hall,balcony}
  furnishType[type]()
  if(!hotspots.some(h=>h.kind==='light')){
    const r = Math.min(.31,w*.18,d*.18)
    drum(0,2.804,0,r,.083,trim,F.brass)
    drum(0,2.751,0,r*.933,.042,white,F.glow)
    hotspot('light',0,2.71,0)
  }
  const geometry = kit.pack()
  const lighting = makeLighting(room,shadows,accentLight)
  const mesh = new T.Mesh(geometry,lighting.material)
  mesh.name = 'Interior / '+type
  group.add(mesh)
  return {obstacles, hotspots, tv, seat, update:lighting.update, dispose:lighting.dispose}
}
