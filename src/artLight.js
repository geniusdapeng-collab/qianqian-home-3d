// Room-space lighting for the portable showroom. One packed material texture,
// a cylindrical skyline and a footprint atlas keep the GPU work independent
// of the number of lamps, movable doors or furnishings in adjacent rooms.
import * as T from 'three'
import { randomSequence } from './artMesh.js'

const clamp = n => Math.max(0, Math.min(1, n))
const range = (a, b, n) => clamp((n - a) / (b - a))

function surfaceMap() {
  const n = 512, pixels = new Uint8Array(n * n * 4), random = randomSequence(3505)
  const intensity = x => 255 * clamp(x)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (x + n * y) * 4
    const u = Math.PI * 2 * x / n, v = Math.PI * 2 * y / n
    const warp = Math.sin(3 * v + Math.sin(u)) * .5 + Math.cos(3 * u + 7 * v) * .07
    const rings = v * 39 + 9 * warp + Math.sin(v * 13 + u) * .95
    const fleck = random() - .5
    pixels[i] = intensity(.58 + .23 * Math.sin(rings) + .12 * Math.cos(1.4 * rings + 3 * u)
      + .12 * Math.cos(3 * rings) + fleck * .25)
    pixels[i + 1] = intensity(.5 + fleck * .68 + .14 * (Math.sin(x * Math.PI / 2) + Math.cos(y * Math.PI / 2)))
    const vein = Math.sin(v * 2 + u + Math.sin(3 * u + v) + .39 * warp + .18 * Math.sin(v * 20 + 9 * u))
    pixels[i + 2] = intensity(.59 + .18 * vein - .45 * Math.max(0, 1 - Math.abs(vein) * 18) + fleck * .12)
    pixels[i+3]=intensity(.51+.19*Math.sin(5*u+Math.sin(6*v))+.14*Math.cos(v*9+3*u)+
      .078*Math.sin(u*19+13*v)+.049*Math.cos(24*v+u*32)+.042*fleck)
  }
  return texture(pixels, n, n, true)
}
function texture(pixels, w, h, repeat) {
  const t = new T.DataTexture(pixels, w, h)
  t.wrapS = T.RepeatWrapping
  if (repeat) t.wrapT = T.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}

// A single continuous skyline across corners. Store depth, facade shading
// and emissive windows separately so sunset can turn into night in place.
function skyline() {
  const w = 3072, h = 512, pixels = new Uint8Array(w * h * 4), random = randomSequence(403)
  const paint = (x, y, air, shade, light = 0) => {
    const i = ((x + w) % w + y * w) * 4
    pixels[i] = air
    pixels[i + 1] = shade
    pixels[i + 2] = light
    pixels[i + 3] = 255
  }
  for (let x = 0; x < w; x++) {
    const u = x * Math.PI * 2 / w
    for (let layer = 0; layer < 4; layer++) {
      const peak = 283 - 12 * layer + 14 * Math.sin(u * 11 + 4 * layer)
        + 6 * Math.cos(u * 33 + layer) + 3 * Math.cos(u * 84 + layer) + random() * 2
      for (let y = Math.max(0, Math.floor(peak) - 60); y <= peak; y++) {
        paint(x, y, 225 - 15 * layer, 160 + 8 * random())
      }
    }
  }
  for (let layer = 0; layer < 3; layer++) {
    let x = 0
    while (x < w) {
      const b = Math.floor((3 + random() * 10) * (1 + layer * .8))
      const top = Math.floor(208 - layer * 19 + random() * 54 + 53 * Math.pow(random(), 7))
      const depth = 160 - layer * 38 + random() * 13
      const step = 2 + layer
      const shade = 110 + Math.floor(105 * random())
      for (let a = 0; a < b; a++) for (let y = 123; y < top; y++) {
        const glass = a % step && (top - y) % step
        const side = a < b * .34 ? .66 : 1
        paint(x + a, y, depth, shade * side * (glass ? .66 : 1), glass && random() < .4 ? 72 + random() * 183 : 0)
      }
      if (random() > .58) for (let y = 0; y < 5 + 6 * random(); y++) paint(x + 1, top + y, depth, 140)
      x += b + Math.floor(1 + random() * 5)
    }
  }
  for (let x = 0; x < w; x++) {
    const top = 170 + 17 * Math.sin(x / 32) + 8 * Math.sin(x / 6) + random() * 9
    for (let y = 0; y <= top; y++) {
      const foliage = 81 + random() * 72 + 19 * Math.sin((x - y) / 4) + 21 * Math.cos(x / 8)
      paint(x, y, 32, foliage, y < 150 && y % 40 === 0 && random() > .76 ? 165 : 0)
    }
  }
  return texture(pixels, w, h, false)
}

function footprintMap(room, shadows) {
  const n = 192, pixels = new Uint8Array(n * n * 4).fill(255)
  for (const {x, z, w, d, strength, softness} of shadows) {
    const u = (x / room.w + .5) * n, v = (z / room.d + .5) * n
    const rx = w * n / (2 * room.w), ry = d * n / (2 * room.d)
    const sx = n * softness / room.w, sy = n * softness / room.d
    for (let j = Math.max(0, Math.floor(v - ry - sy)); j < Math.min(n, v + ry + sy); j++) {
      for (let i = Math.max(0, Math.floor(u - rx - sx)); i < Math.min(n, u + rx + sx); i++) {
        const dx = Math.max(0, Math.abs(i + .5 - u) - rx) / sx
        const dz = Math.max(0, Math.abs(j + .5 - v) - ry) / sy
        pixels[(i + n * j) * 4] *= 1 - strength * Math.pow(clamp(1 - dx * dx - dz * dz), 2)
      }
    }
  }
  return texture(pixels, n, n, false)
}

let fabrics, skylineMap, users = 0
// Display-balanced RGB anchors for a warm-white interior. Interpolated per
// room on the CPU, independent from the HVAC setpoint and outdoor daylight.
// This is a visual preview model, not a photometric fixture calibration.
const whites = [
  [1800,1.62,.345,.066], [2700,1.40,.564,.202],
  [3300,1.118,.717,.435], [4200,.899,.823,.769],
  [5500,.69,.874,1.16], [6500,.515,.869,1.48], [7000,.471,.862,1.63]
]
function whitePoint(target, kelvin) {
  const k = Number.isFinite(kelvin) ? kelvin : 3300
  let upper = 1
  while (upper < whites.length-1 && k > whites[upper][0]) upper++
  const a = whites[upper-1], b = whites[upper]
  const t = range(a[0],b[0],k)
  target.set(a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2]),a[3]+t*(b[3]-a[3]))
}

export function makeLighting(room, shadows, fixture = null) {
  const {w, d, windows} = room
  fabrics ??= surfaceMap()
  skylineMap ??= skyline()
  users++
  const footprint = footprintMap(room, shadows)
  const uniforms = {
    grain: { value: fabrics }, city: {value: skylineMap}, ao: {value: footprint},
    size: {value: new T.Vector2(w, d)},
    opening: {value: new T.Vector4(...['N','S','W','E'].map(s => +windows.includes(s)))},
    sun: {value: new T.Vector3()}, day: {value: 1}, dusk: {value: 0},
    lamp: {value: .65}, draw: {value: .9}, clock: {value: 0}, movie: {value: 0},
    led: {value: new T.Vector3(...whites[2].slice(1))},
    accentLight: {value: fixture ?? new T.Vector3(0,-1,0)}
  }
  const material = new T.ShaderMaterial({
    uniforms, side: T.DoubleSide, vertexShader, fragmentShader, toneMapped: false
  })
  let released = false
  return {
    material,
    update({hour, light, curtain, kelvin, mode}, seconds) {
      const daylight = range(5, 7, hour) * range(19.65, 17.62, hour)
      const sunset = Math.max(range(14, 17.65, hour), range(9, 6.2, hour)) * daylight
      const azimuth = hour < 12 ? .95 - (hour - 6) * .11 : -.51 - (hour - 12) * .116
      const altitude = Math.max(-.12, Math.min(.84, (6.17 - Math.abs(hour - 12)) * .153))
      uniforms.sun.value.set(Math.sin(azimuth), altitude, -Math.cos(azimuth)).normalize()
      uniforms.day.value = daylight
      uniforms.dusk.value = sunset
      uniforms.lamp.value = clamp(light / 100)
      uniforms.draw.value = clamp(curtain / 100)
      whitePoint(uniforms.led.value,kelvin)
      uniforms.clock.value = seconds
      uniforms.movie.value = +(mode === 'movie')
    },
    dispose() {
      if (released) return
      released = true
      footprint.dispose()
      material.dispose()
      if (!--users) {
        fabrics.dispose()
        skylineMap.dispose()
        fabrics = skylineMap = null
      }
    }
  }
}

const vertexShader = /* glsl */ `
attribute float surface;
attribute vec3 tint;
uniform float draw, clock;
varying vec3 p, n, eye, dye;
varying vec2 st;
varying float kind;
void main() {
  p = position;
  n = normal;
  st = uv;
  kind = surface;
  dye = tint;
  if (abs(surface-6.0)<0.1) {
    // The outer pleat is fixed. Stretch from that anchor, perpendicular to
    // the wall normal. The moving inner pleats overlap slightly when closed.
    bool alongX = abs(tint.b-0.5)<0.2;
    float offset = st.x * tint.r * (1.0 - draw*0.79);
    float ripple = sin(st.x*63.0 + 0.1*clock*st.y) * 0.032;
    float lean = sin(0.85*clock + st.x*8.0)*st.y*0.009;
    p.xz += alongX ? vec2(offset*tint.g,ripple+lean) : vec2(ripple+lean,offset*tint.g);
    dye = vec3(0.84,0.75,0.62);
  }
  vec4 world = modelMatrix*vec4(p,1.0);
  eye = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`

const fragmentShader = /* glsl */ `
uniform sampler2D grain, city, ao;
uniform vec2 size;
uniform vec4 opening;
uniform vec3 sun, led, accentLight;
uniform float day, dusk, lamp, draw, clock, movie;
varying vec3 p, n, eye, dye;
varying vec2 st;
varying float kind;

float sat(float a){ return clamp(a,0.0,1.0); }
float sq(float a){return a*a;}


vec3 scenery(vec3 dir) {
  float a = atan(dir.x, -dir.z) / 6.283185 + 0.5;
  float band = exp(-abs(dir.y)*4.6);
  float d = max(0.0, dot(dir,sun));
  vec3 horizon = mix(vec3(1.24,1.28,1.35), vec3(1.56,0.63,0.34), dusk);
  vec3 sky = mix(vec3(0.26,0.57,0.95), vec3(0.21,0.16,0.42), dusk);
  vec2 airUV = vec2(a*4.0,dir.y*3.4);
  float cloud = texture2D(grain,airUV).a*.67 + .33*texture2D(grain,airUV*2.4).a;
  float mist = smoothstep(.56,.84,cloud)*smoothstep(.02,.31,dir.y);
  sky = mix(sky,horizon,band + 0.12*cloud*cloud);
  sky = mix(sky,vec3(1.36,1.16,1.04),mist*.46);
  sky += vec3(0.54,0.13,0.03)*dusk*pow(d,14.0);
  vec3 night = mix(vec3(0.008,0.015,0.052), vec3(0.095,0.17,0.29), band);
  vec3 town = mix(night,sky,day);
  vec4 buildings = texture2D(city, vec2(a,0.59+max(dir.y*1.56,dir.y*0.26-0.42)));
  float air = buildings.r;
  vec3 stone = mix(vec3(0.21,0.30,0.4),vec3(0.19,0.13,0.16),dusk);
  vec3 facade = mix(vec3(0.04,0.115,0.07),stone,smoothstep(0.14,0.27,air));
  facade *= 0.24 + 1.2*sq(buildings.g);
  facade = mix(vec3(0.004,0.009,0.025),facade,day);
  facade = mix(facade,town,air*air*0.78 + 0.035);
  facade += vec3(1.51,0.74,0.29)*buildings.b*(1.0-day+0.64*dusk);
  vec3 result = mix(town,facade,buildings.a);
  result += day * vec3(1.3,0.76,0.39)*(0.48*pow(d,84.0)+pow(d,1500.0)+5.0*pow(d,9200.0));
  return result;
}

float aperture(float a, float h) {
  float x = abs(a)/0.36;
  float edge = 1.0 - smoothstep(0.71*draw,0.81*draw+0.02,x);
  float bar = 0.27+0.73*smoothstep(0.0,0.055,abs(x-0.333));
  return edge*bar*smoothstep(0.08,0.24,h)*(1.0-smoothstep(2.52,2.76,h))*draw;
}

float sunPatch(vec3 dir) {
  vec2 t = (sign(dir.xz)*0.5*size-p.xz)/(dir.xz + 0.00001);
  if(t.x<t.y) {
    return aperture((p.z+t.x*dir.z)/size.y,p.y+dir.y*t.x)*(dir.x<0.0?opening.z:opening.w);
  }
  return aperture((p.x+t.y*dir.x)/size.x,p.y+dir.y*t.y)*(dir.z<0.0?opening.x:opening.y);
}

vec3 picture(vec2 coords, float t) {
  // A moving ink landscape on the media panel; the wall print stays still.
  vec2 a = coords - 0.5;
  vec3 col = mix(vec3(.70,.37,.17),vec3(.96,.85,.64),st.y);
  float radius = length((a-vec2(0.15*sin(t+1.3),0.14))*vec2(1.42,1.0));
  col = mix(col, vec3(1.33,0.8,0.4), 1.0-smoothstep(0.142,0.147,radius));
  for (int i=0;i<4;i++) {
    float k = float(i);
    float height = -0.10*k + 0.1*sin(a.x*5.2 + 2.1*k + t) + 0.03*cos(a.x*13.0+3.0*k);
    vec3 ink = mix(vec3(0.45,0.31,0.19),vec3(0.015,0.055,0.061),k/3.0);
    col = mix(col,ink,1.0-smoothstep(height,height+0.004,a.y));
  }
  return col;
}

vec3 shadeRoom() {
  vec3 N = normalize(n);
  vec3 V = normalize(eye);
  if(dot(N,V)<0.0) N = -N;
  int k = int(floor(kind+0.5));
  if (k==13) return scenery(-V);
  if (k==5 && movie>0.5) return picture(st,clock*0.19);
  vec3 color = dye;
  vec2 uv = abs(N.y)>0.65 ? p.xz : vec2(abs(N.x)>0.65?p.z:p.x,p.y);
  vec2 corner = abs(size*0.5-abs(p.xz));
  float boundary = min(corner.x,corner.y);
  float height = max(0.0,p.y);
  float ground = texture2D(ao,p.xz/size+0.5).r;
  float contact = mix(pow(ground,1.2),1.0,smoothstep(0.01,0.44,height));
  float spec = 0.027;
  float gloss = 19.0;
  if(k==9 || k==1) {
    float plank = floor(uv.y*6.3);
    vec2 board = k==9 ? vec2(uv.x+0.47*plank,uv.y) : uv;
    float wood = texture2D(grain,board*vec2(0.48,0.89)).r;
    float pores = texture2D(grain,board*vec2(.77,3.81)).r;
    color *= .85+.24*pores;
    N=normalize(N+vec3(.025*(pores-.58),0.,.104*(wood-.58)));
    color *= 0.71 + 0.48*wood;
    if (k==9) {
      vec2 edge = abs(fract(board*vec2(0.58,6.3))-0.5);
      color *= 0.92 + 0.11*sin(plank*15.3 + 6.9*floor(board.x*.58));
      vec2 groove = max(fwidth(board*vec2(.58,6.3)),vec2(.0014,.016));
      vec2 gap = smoothstep(vec2(.50)-groove,vec2(.50),edge)*vec2(.0014,.016)/groove;
      color *= 1.0-.42*max(gap.x,gap.y);
      spec = 0.09;
      gloss = 36.0;
    }
  } else if(k==2 || k==7 || k==17 || k==18) {
    float weave = texture2D(grain,uv*0.74).g;
    float fibre = texture2D(grain,uv*.294).g;
    color *= (.77 + weave*.46) * (.74+.52*fibre);
    float rim = pow(1.0-sat(dot(N,V)),3.0);
    color += vec3(.12,.095,.076)*rim;
    if(k==17) {
      float hem = smoothstep(.008,.011,abs(st.y-.91));
      color = mix(color,vec3(.75,.62,.4),1.0-hem);
      color *= .91+.085*sin(st.x*380.0+sin(st.y*106.0));
    }
    if(k==18){
      vec2 motif = abs(fract((st-.5)*4.5)-.5);
      float stripe = 1.0-smoothstep(.055,.115,abs(motif.x+motif.y-.43));
      color=mix(color,vec3(.77,.57,.33),stripe*.66);
    }
    if (k==7) {
      float border = max(abs(st.x-0.5),abs(st.y-0.5));
      vec2 local = st-.5;
      float arcs=length((local+vec2(.13,-.16))*vec2(.82,1.0));
      float arc = smoothstep(.29,.3,arcs)-smoothstep(.35,.36,arcs);
      color *= .875 + .048*cos(117.0*uv.y) - .15*arc;
      color *= .97 + .045*sin(94.*arcs);
      color *= .76+.24*smoothstep(.002,.006,abs(border-.445));
      color *= 1.0-0.18*smoothstep(0.46,0.465,border);
    }
    spec = 0.009;
  } else if(k==10 || k==15) {
    color *= 0.67+0.52*texture2D(grain,uv*0.7).b;
    if(k==15) {
      vec2 tile = abs(fract(uv*1.67)-0.5);
      color *= 1.0-0.32*smoothstep(0.494,0.5,max(tile.x,tile.y));
    }
    spec = 0.17;
    gloss = 68.0;
  } else if(k==3 || k==5 || k==16) {
    spec = k==3 ? 0.85 : 0.22;
    gloss = k==3 ? 42.0 : 124.0;
    vec3 r = reflect(-V,N);
    if(k==16) color += vec3(0.56,0.50,0.43)*(0.72+0.42*r.y+0.23*smoothstep(0.21,0.42,r.x));
    else color += 0.055*scenery(r);
  } else if(k==11) {
    color *= 0.94 + 0.1 * texture2D(grain,uv*0.38).g;
    boundary = abs(N.x)>0.8 ? corner.y : corner.x;
    contact *= (0.65+0.35*smoothstep(0.0,0.39,height))*(0.74+0.26*smoothstep(0.0,0.45,2.9-height));
  } else if(k==14) color = picture(st,0.0);

  float windowArea = sat(dot(opening,vec4(0.85)));
  float daylight = (0.09 + 0.91*windowArea*draw)*day;
  float skyLight = 0.72 + 0.28*N.y;
  vec3 ambience = mix(vec3(0.049,0.063,0.114),vec3(0.36,0.395,0.53),daylight)*skyLight;
  float fill = lamp * (0.46 + 0.11*N.y);

  vec3 L = vec3(-p.x,2.54-height,-p.z);
  vec3 H = normalize(normalize(L)+V);
  float bulb = (0.07+0.93*sat(dot(N,normalize(L))))/(0.94+dot(L,L)*0.16);
  vec3 light = ambience + fill*led + lamp*1.5*bulb*led;
  if(accentLight.y>0.0) {
    vec3 delta=accentLight-p;
    float distance2=dot(delta,delta);
    float angle=sat(dot(N,delta)*inversesqrt(max(.0001,distance2)));
    light+=led*lamp*(.15+.63*angle)/(.36+distance2*1.7);
  }
  float sunMask = sunPatch(sun)*day;
  vec3 sunlight = mix(vec3(1.03,0.89,0.73),vec3(1.53,0.64,0.26),dusk);
  float front = sat(dot(N,sun));
  float wrap = 0.215*daylight*(0.12+front);
  light += sunlight*(wrap + sunMask*(front*1.41+0.077));
  // Warm indirect light reflected through the windows on the polished floor.
  if(k==9 || k==15) {
    float mirrored = sunPatch(reflect(-V,N));
    light += mirrored * ((1.0-abs(V.y))*0.33*day+0.055) * mix(vec3(0.35,0.52,0.80),sunlight,day);
  }
  // Soft footprints cast away from the window; no additional render pass.
  if(height<.08){
    float trace=0.0;
    for(int i=1;i<=5;i++){
      vec2 pos=(p.xz+sun.xz*float(i)*.22)/size+.5;
      trace+=1.0-texture2D(ao,clamp(pos,.01,.99)).r;
    }
    contact*=1.0-.164*trace*daylight;
  }
  float shine = pow(sat(dot(N,normalize(sun+V))),gloss);
  vec3 highlights = sunlight*(0.18*daylight+sunMask)*shine*spec
    + led*lamp*spec*pow(sat(dot(N,H)),gloss);
  contact *= 0.53 + 0.47*smoothstep(0.0,0.57,boundary);
  if (k==6) {
    float pleat = 0.62+0.35*sin(st.x*63.0+1.34+0.1*clock*st.y);
    light = (light*0.52 + vec3(1.15,1.04,0.90)*day*(0.42+0.42*draw))*pleat;
    float fibre=texture2D(grain,uv*.36).g;
    color*=.87+.24*fibre;
    light+=led*lamp*.38*exp(-4.8*abs(2.78-height));
  } else if(k==8) {
    float rib=1.0-smoothstep(.0,.032,abs(st.x-.5));
    color*=.83+.18*st.y+.28*rib;
    light+=daylight*.28;
  } else if(k==4){
    float edge=sat(dot(N,V));
    vec3 diffuser=mix(color,vec3(.975),.55);
    return diffuser*(light*.29+led*lamp*(1.12+.57*edge));
  }
  if(k==11) {
    // Pool the ceiling spots on the wall beneath the actual track spacing.
    float along=abs(N.x)>.8 ? p.z : p.x;
    float span=abs(N.x)>.8 ? size.y : size.x;
    float count=clamp(floor(span/1.55),1.0,8.0);
    float pitch=(span-.7)/count;
    float dx=along-clamp(floor(along/pitch+.5*count),0.0,count-1.0)*pitch+(count-1.0)*pitch*.5;
    float drop=2.88-height;
    float pool=exp(-sq(dx/(.19+.42*drop)))*smoothstep(.04,.57,drop)*(1.0-smoothstep(.6,2.17,drop));
    light += lamp*led*(.55*exp(-6.2*abs(2.81-height))+.375*pool);
  }
  if(k==12) {
    light += lamp * led * (1.0-smoothstep(0.01,0.46,boundary)) * 1.27;
  }
  vec3 glow = color*light*contact + highlights;
  // Soft shoulder keeps highlights on upholstery below the glint of fixtures.
  glow = min(glow,vec3(0.64)) + 0.34*(1.0-exp(-max(glow-0.64,vec3(0.0))*2.6));
  return glow;
}
void main() {
  gl_FragColor = vec4(shadeRoom(),1.0);
  #include <colorspace_fragment>
}`
