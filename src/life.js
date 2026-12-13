export const demo={name:'林女士',members:'夫妻和 6 岁的女儿',needs:'晚饭后和女儿读绘本，周末想一起看电影。喜欢阅读和温暖的灯光。',style:'oak',area:120,bedrooms:3,budget:0}
export const scenes={
  home:['归家',17.5,'欢迎回家','door',['living','entry']],
  morning:['晨起',7.25,'让晨光叫醒你','sun',['bed','living']],
  read:['阅读',19.5,'留一段专注时光','book',['study','kid','living']],
  dinner:['晚餐',18.5,'一起吃顿饭','cup',['dining','kitchen','living']],
  movie:['观影',20.5,'今晚，客厅是影院','film',['living']],
  sleep:['晚安',22.5,'好梦，晚安','moon',['bed','kid']],
  away:['离家',9,'安心出门','leaf',['entry','living']]
}

export function preferences(p){
  const words=(p.members??'')+' '+(p.needs??'')
  const needs=(p.needs??'').normalize('NFKC')
  return {
    quiet:/静音|不要音乐|不要放音乐|不要播音乐|安静|睡着|睡了|别放|怕吵|不放音乐|禁乐|浅眠|别吵|不吵|不播音乐/.test(needs),
    late:/晚归|夜班|加班|睡着|晚回家|很晚到家/.test(needs),
    child:/女儿|儿子|孩子|宝宝|儿童|亲子|小朋友|小孩|幼儿|小学生|孙[子女]|二胎|婴儿|学龄|上学|作业|[一二两三]娃/.test(words)&&!/无孩|无娃|没有孩子/.test(words),
    elder:/老人|长辈|起夜|爸妈|奶奶|父母|外婆|爷爷|外公|三代|老年/.test(words),
    green:/节能|省电|电费|能耗/.test(needs),
    temp:Number(needs.match(/(?<![\d.])(1[6-9]|2\d|30)\s*(?:度(?!电)|°C)/i)?.[1])||24
  }
}

export function simulate(home,mode){
  const p=preferences(home.profile)
  const rooms=home.rooms
  const targets=mode==='read'&&p.child?['kid','study','living']:scenes[mode][4]
  const first=targets.map(type=>rooms.find(r=>r.type===type)).find(Boolean)||rooms[0]
  home.adjusted=false
  home.mode=mode
  home.hour=mode==='home'&&p.late?22:scenes[mode][1]
  home.devices={}
  for(const {id,type,windows} of rooms){
    const focus=first.id===id
    const route=type==='entry'||type==='bath'
    const lounge=type==='living'
    let light=0,curtain=0,temp=p.temp
    switch(mode){
      case 'morning': light=focus?30:15;curtain=type==='kid'?30:94;break
      case 'home':
        light=p.late?(route||lounge||focus?20:0):(focus||lounge?65:route?45:30)
        curtain=p.late?0:100
        break
      case 'movie': light=focus?12:route?8:0;break
      case 'dinner': light=focus?84:type==='kitchen'?75:32;curtain=50;break
      case 'read': light=focus?95:route?25:38;curtain=20;break
      case 'sleep': light=route&&p.elder?15:focus?8:0;break
      case 'away': curtain=28;temp=28;break
    }
    if(p.green&&mode!=='away'&&!focus&&!route)light=Math.round(light*.45)
    home.devices[id]={light,curtain:windows.length?curtain:0,temp}
  }
  return first.id
}

export function story(home){
  const {profile,mode}=home,p=preferences(profile)
  const copy={
    home:p.late?'晚归时只留低灯，给睡下的家人留一份安静。':'窗外的晚霞还在，屋里的灯已经为你亮起。',
    morning:'让窗帘慢慢拉开，新的一天从自然光开始。',
    read:p.child?'今天换孩子来讲故事。一起选一本喜欢的绘本吧。':'灯光亮起来，给自己留半小时，读几页喜欢的书。',
    dinner:'放下手机，和家人说说今天最开心的一件事。',
    movie:'灯光调暗，窗帘合上。今晚轮到谁选片？',
    sleep:p.elder?'卧室的光暗下来了，夜里经过的地方留一盏小灯。':'灯光渐暗，把没做完的事留给明天。',
    away:'灯光已关闭，空调调至 28℃。出门前请再看看门窗。'
  }
  return [scenes[mode][2]+(mode==='home'?'，'+profile.name:''),copy[mode]]
}

export function clockText(hour){
  return String(Math.floor(hour)).padStart(2,'0')+':'+String(Math.floor(hour*60)%60).padStart(2,'0')
}
