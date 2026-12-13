// A shared, deterministic event reducer for one household. Nothing here talks to a device.
import { prepare } from './plan.js'
import { preferences } from './life.js'
export const agents = [
  { id: 'host', name: '千千', role: '家庭管家' },
  { id: 'care', name: '暖暖', role: '家人陪伴' },
  { id: 'study', name: '小禾', role: '学习伙伴' },
  { id: 'money', name: '阿栗', role: '家庭账本' },
  { id: 'energy', name: '柚子', role: '能源管理' },
  { id: 'guard', name: '安安', role: '居家安防' },
  { id: 'health', name: '小满', role: '健康习惯' }
]
const rooms = {
  living: '客厅', bed: '卧室', kid: '儿童房', study: '书房', kitchen: '厨房',
  dining: '餐厅', bath: '卫生间', entry: '玄关', balcony: '阳台'
}
const modes = ['home', 'read', 'movie', 'sleep', 'away', 'morning', 'dinner']
const day = 86400000, minute = 60000, china = 480 * minute
const clock = ms => new Date(ms + china).toISOString()
const yuan = cents => '¥' + (cents / 100).toFixed(2)
const active = task => ['pending', 'accepted'].includes(task.status)
const between = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
export class FamilyError extends Error {}
function check(condition, message) {
  if (!condition) throw new FamilyError(message)
}
function string(value, max, required = true) {
  check(typeof value === 'string' && value.length <= max && (!required || value.trim()), '请核对文字内容和长度')
  return value.trim()
}
function profileFields(p) {
  const name = string(p?.name, 80)
  const needs = string(p.needs ?? '', 2000, false)
  const members = string(p.members ?? '', 500, false)
  const {style = 'oak', area = 120, budget = 0, bedrooms = 3} = p
  check(['oak', 'cream', 'walnut'].includes(style) && between(area, 35, 400) &&
    Number.isInteger(bedrooms) && between(bedrooms, 1, 4) &&
    between(budget, 0, 1e9), '请核对面积、居室数、预算和风格')
  return {name, needs, members, area, style, budget, bedrooms}
}
function planFields(plan) {
  const source = string(plan.source, 60)
  try {
    return {source, rooms:prepare(plan.rooms).map(({doors, windows, ...room}) => room)}
  } catch (err) {
    throw new FamilyError(err.message)
  }
}
function log(s, now, agent, text) {
  s.log.unshift({ id: 'e' + ++s.next, at: now, agent, text })
  s.log.length = Math.min(s.log.length, 200)
}
function propose(s, now, agent, title, detail, extra = {}) {
  check(s.tasks.filter(active).length < 200, '待办已满，请先处理已有安排')
  const task = {id: 't' + ++s.next, createdAt: now, status: 'pending', agent, title, detail, ...extra}
  s.tasks.unshift(task)
  log(s, now, agent, '待确认 · ' + title)
}

function hasKids(p) {
  return preferences(p).child
}
function welcome(s, now) {
  const {needs} = s.profile
  const {green,elder,late,quiet}=preferences(s.profile)
  if (green) {
    propose(s, now, 'energy', '出门前一起走一圈', '谁最后离家，谁负责看看灯和空调。先在家里试试离家模式。', {action:{mode:'away'}})
  }
  if (elder) {
    propose(s, now, 'health', '夜里起身，留一盏小灯', '和长辈一起看看卧室 15% 的灯光是否合适，再决定夜间的亮度。', {action:{roomType:'bed', roomId:s.plan?.rooms.find(r=>r.type==='bed'&&/长辈|老人|父母/.test(r.name))?.id, light:15}})
  }
  if (hasKids(s.profile)) {
    propose(s, now, 'study', '今天换孩子来讲故事', '让孩子选一本喜欢的书。大人读一页，再听孩子讲一页。可以先试试阅读场景。', {action:{mode:'read'}})
  }
  if (late || quiet) {
    propose(s, now, 'care', '晚归时，给家人留点安静', '先试试只把玄关灯调到 20%，不改变卧室灯光。', {action:{roomType:'entry', light:20}})
  } else if (/电影|观影|影院/.test(needs)) {
    propose(s, now, 'care', '轮流挑一部喜欢的电影', '这次让平时最忙的那个人选片。开场前先问问大家是否喜欢这样的光线。', {action:{mode:'movie'}})
  } else {
    propose(s, now, 'care', '为今天留一顿慢晚餐', '把手机放下，轮流说一件今天想分享的小事。先看看晚餐时的家。', {action:{mode:'dinner'}})
  }
  log(s, now, 'host', '欢迎回家。说一句“明天 18:00 提醒我给家里打电话”，确认后我会在这里提醒你。')
}

export function createFamily(profile, now = Date.now(), plan = null) {
  const s = {
    schema: 1, revision: 1, next: 0, profile: profileFields(profile),
    plan: plan == null ? null : planFields(plan), mode: 'home', tasks: [], log: [], ledger: [],
    monthBudget: 0, sensors: {}, received: [], scenes: {}, briefDate:clock(now).slice(0,10)
  }
  welcome(s, now)
  return s
}

export function monthlySummary(s, now = Date.now()) {
  const month = clock(now).slice(0, 7)
  const entries = s.ledger.filter(e => clock(e.at).startsWith(month))
  const spent = entries.reduce((sum, e) => sum + Math.round(100 * e.amount), 0)
  const remaining = Math.round(100 * s.monthBudget) - spent
  const balance = !s.monthBudget ? '还没设每月生活预算' : remaining < 0 ?
    '超出预算 ' + yuan(-remaining) : '预算还剩 ' + yuan(remaining)
  return '本月已记 ' + entries.length + ' 笔支出，共 ' + yuan(spent) + '。' + balance + '。'
}
function account(s, text, now) {
  const budget = text.includes('预算')
  const parts = text.match(/[+-]?\d+(?:\.\d+)?/g) || []
  if (!parts.length && !/记一笔|记账|记帐/.test(text)) return log(s, now, 'money', monthlySummary(s, now))
  check(parts.length === 1 && /^\d+(?:\.\d{1,2})?$/.test(parts[0]) &&
    !/[,，]\d|万|千|百|收入|退[款钱]|美元|美金|欧元|[$€]/.test(text) &&
    between(Number(parts[0]), .01, 9999999), '请一次填写一笔人民币金额，最多两位小数。如“记一笔买菜 68 元”')
  const amount = Number(parts[0])
  const label = text.replace(parts[0], '').replace(/记一笔|记账|记帐|支出|花了|元钱?|块钱?|[¥￥]/g, '').trim() || '日常支出'
  const title = (budget ? '设置每月生活预算 ' : '记账 · ' + label + ' ') + yuan(Math.round(100 * amount))
  propose(s, now, 'money', title, monthlySummary(s, now) + '确认后按北京时间记录。', {bill:{budget, amount, label}})
}

// Read only explicit relative or clock expressions. The same instant must be
// scheduled by the browser in China and a server whose system timezone is UTC.
function chineseNumber(text) {
  const value = text.replace(/[零一二三四五六七八九两]/g, c =>
    c === '两' ? '2' : '零一二三四五六七八九'.indexOf(c))
  if (!value.includes('十')) return value
  const [tens, ones] = value.split('十')
  return (tens || '1') + (ones || '0')
}
function parseTime(text, now) {
  const hint = '请用“明天 17:30 提醒我接孩子”或“20 分钟后提醒我休息”。时间按北京时间计算。'
  if (!/提醒|明天|后天|明早|明晚|今天|今晚|早上|上午|中午|下午|晚上|\d+点|[:：]|小时后|分钟后/.test(text)) return null
  check(!/每周|周[一二三四五六日末]|星期|\d+[月日号]|\d+\.\d+\s*(小时|分钟)/.test(text), hint)
  text = text.replace(/[零一二两三四五六七八九十]+(?=点|小时|分)/g, chineseNumber)
  const later = text.match(/(\d+)\s*(分钟|小时)后/)
  if (later) {
    const delay = Number(later[1]) * (later[2] === '分钟' ? 1 : 60) * minute
    check(between(delay, minute, 30 * day) && !/[:：点]|(分钟|小时).*(分钟|小时)|明天|后天/.test(text), hint)
    return now + delay
  }
  const match = text.match(/(\d+)(?:[:：](\d+)|点(半|\d+)?分?)/)
  if (!match) {
    check(!/[:：]|[零一二两三四五六七八九十]点|[时分钟刻]后|明天|后天|明早|明晚/.test(text), hint)
    return null
  }
  let hour = Number(match[1])
  const mm = match[2] || match[3] || 0
  const mins = mm === '半' ? 30 : Number(mm)
  check(hour < 24 && mins < 60 && !/\d+[:：点].*\d+[:：点]|点一刻|点三刻/.test(text), hint)
  if (/下午|晚上|今晚|明晚|傍晚|中午/.test(text) && hour < 12) hour += 12
  const offset = /明天|明早|明晚/.test(text) ? 1 : text.includes('后天') ? 2 : 0
  let dueAt = (Math.floor((now + china) / day) + offset) * day - china + (hour * 60 + mins) * minute
  if (dueAt <= now) {
    check(!/今天|今晚|今早/.test(text), '这个时间已经过了，请换一个时间')
    dueAt += day
  }
  return dueAt
}
function roomIn(text) {
  return Object.keys(rooms).find(k => text.includes(rooms[k])) ??
    (/主卧|次卧/.test(text) ? 'bed' : /孩子房|小孩房/.test(text) ? 'kid' : 'living')
}
function lightOrAir(s, text, now) {
  const candidates = (s.plan?.rooms || []).filter(r => text.includes(r.name))
  const matches = candidates.filter(r => !candidates.some(other => other.name !== r.name && other.name.includes(r.name)))
  check(matches.length <= 1, '请每次只写一个房间，同名房间请从地图进入后调节')
  const target = matches[0]
  if (target) text = text.replace(target.name,'')
  const roomType = target?.type ?? roomIn(text)
  const action = target ? {roomType, roomId:target.id} : {roomType}
  if (s.plan && !target) {
    const options = s.plan.rooms.filter(r => r.type === roomType)
    check(!/主卧|次卧|长辈房|客卧/.test(text) && options.length <= 1, '请按地图上的完整房间名指定一间房')
    if (options.length) action.roomId = options[0].id
  }
  const air = /空调|温度|\d+\s*(度|°C|℃)/i.test(text)
  const light = /灯|亮度/.test(text)
  const curtain = /窗帘|开度/.test(text)
  const count = (text.match(/客厅|卧室|儿童房|书房|厨房|餐厅|卫生间|玄关|阳台|主卧|次卧|孩子房|小孩房/g) || []).length
  text = text.replace(/[零一二两三四五六七八九十]+(?=成|度|%)/g, chineseNumber)
  const number = text.match(/[+-]?\d+(?:\.\d+)?/g) || []
  const command = text.replace('玄关','')
  check(number.length <= 1 && count + Number(!!target) <= 1 && [light,curtain,air].filter(Boolean).length === 1 &&
    !/然后|接着|再|和|以及|并|打开.*关|关.*打开|拉上.*拉开|拉开.*拉上/.test(command), '每次只安排一个房间的一项设备动作')
  const value = number.length ? Number(number[0]) : null
  let title
  if (air) {
    check(!/关闭|关掉|%|成/.test(text), '请直接指定温度')
    check(Number.isInteger(value) && between(value, 16, 30), '请用 16 到 30 之间的整数指定温度')
    action.temp = value
    title = '空调设为 ' + value + '℃'
  } else {
    const close = /关|拉上/.test(command)
    const open = /打开|拉开|开灯/.test(command)
    check(!(close && (open || value > 0)), '请直接写目标开度或亮度')
    const v = value == null ? (close ? 0 : open ? 100 : null) : value * (text.includes('成') ? 10 : 1)
    check(Number.isInteger(v) && between(v, 0, 100), '请写明开关或 0 到 100 的百分比')
    action[curtain ? 'curtain' : 'light'] = v
    title = (curtain ? '窗帘开度 ' : '灯光亮度 ') + v + '%'
  }
  propose(s, now, 'energy', (target?.name ?? rooms[roomType]) + title, '确认后仅在 3D 家中试演。', {action})
}
function specialist(text, child) {
  if (/作业|学习|阅读|绘本|读书|复习|数学|背单词|考试/.test(text))
    return ['study', child ? '留出一段专注时间，结束后让孩子说说最想分享的收获。' :
      '给自己留一段专注时间，结束时记下今天的收获。', 'read']
  if (/睡觉|睡眠|睡前|晚安|休息|早睡/.test(text))
    return ['health', '先和家人约好安静时间，把今天剩下的事写下来，明早再一起看。', 'sleep']
  if (/喝水|走走|运动|健康|散步|久坐/.test(text))
    return ['health', '邀请家人一起做件小事，结束后回来打个勾。']
  if (/安全|安防|门窗|门锁|巡查/.test(text))
    return ['guard', '请家人现场核对，确认后再标记完成。这里不会控制门锁或联络第三方。']
  if (/离家|出门|省电|节能/.test(text))
    return ['energy', '和最后离开的人核对照明和空调，看看离家模式合不合适。', 'away']
  if (/电影|观影/.test(text)) return ['care', '请家人一起选片，先看看观影时的灯光。', 'movie']
  if (/晚饭|晚餐|吃饭|聚餐|生日/.test(text)) return ['care', '先问大家几点方便，给团聚留一段不被打扰的时间。', 'dinner']
  if (/接|陪|爸|妈|奶奶|爷爷|家人|孩子|家务|分工|电话/.test(text))
    return ['care', '请和家人确认谁来负责。接手后在这里标记完成，不会自动发消息。']
  if (/回家|到家/.test(text)) return ['host', '一起试试回家时的灯光和窗帘。', 'home']
  if (/起床|早安|清晨/.test(text)) return ['host', '先看一眼清晨的家，和家人商量起床时间。', 'morning']
  return ['host', '收进家庭待办，由家人处理。没有自动执行或对外发送。']
}
function say(s, raw, now) {
  const text = string(raw, 500).normalize('NFKC')
  if (/转账|汇款|交易|下单|买股|投资|开锁|开门|解锁|诊断|处方|吃药|用药|药量|报警|支付|付款/.test(text))
    return log(s, now, 'host', '这件事要由你亲自判断和办理。我只能协助日常安排、记账和室内试演。')
  if (/不要|别再|取消|不用|不想|禁止|不许|别开|别关/.test(text))
    return log(s, now, 'host', '我没有增加安排。若要撤销已有事项，请找到对应卡片取消。')
  if (/谁最忙|谁能分担|看看分工|家庭分工|今天的安排|今天要做什么|还有什么事|家庭早报|今天有什么事/.test(text))
    return log(s,now,'host',coordinationSummary(s,now))
  if (!text.includes('提醒') && /记一笔|记账|记帐|支出|账本|花了|预算|花费/.test(text))
    return account(s, text, now)
  const dueAt = parseTime(text, now)
  const daily = /每天|每日/.test(text)
  if (daily) check(dueAt && !/分钟后|小时后|明天|后天|今天|今晚|明晚/.test(text),
    '重复提醒请用“每天 20:00 提醒我陪孩子读书”')
  if (!dueAt && !text.includes('提醒') && /灯|亮度|开度|窗帘|空调|温度/.test(text)) return lightOrAir(s, text, now)
  const [agent, detail, mode] = specialist(text, hasKids(s.profile))
  if (dueAt) {
    const when = clock(dueAt).slice(0,16).replace('T', ' ')
    if (daily) return propose(s, now, agent, text,
      '每天 ' + when.slice(-5) + '（北京时间）提醒，完成或取消后停止重复。' + detail, {dueAt, daily})
    return propose(s, now, agent, text, '确认后于 ' + when + '（北京时间）在这里提醒。' + detail, {dueAt})
  }
  propose(s, now, agent, text, detail, mode ? {action:{mode}} : {})
}

const limits = {motion:[0,1],door:[0,1],power:[0,100000],temperature:[-50,80],humidity:[0,100]}
function sensor(s, event, now, gateway) {
  const {kind, roomType, value} = event
  check(typeof kind === 'string' && Object.hasOwn(limits, kind) &&
    typeof roomType === 'string' && Object.hasOwn(rooms, roomType), '传感器或房间无效')
  check(between(value, ...limits[kind]) && (!['motion','door'].includes(kind) || Number.isInteger(value)), '传感数值超出范围')
  if (gateway) {
    check(typeof event.eventId === 'string' && /^[a-zA-Z0-9._-]{1,80}$/.test(event.eventId), '请提供网关事件编号')
    s.received = [event.eventId, ...s.received.slice(0, 511)]
  }
  const prefix = gateway ? '网关上报' : '体验事件'
  const location = {roomType}
  let where = rooms[roomType]
  if (event.roomId != null) {
    check(typeof event.roomId === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(event.roomId), '请检查房间编号')
    if (s.plan) {
      const room = s.plan.rooms.find(r => r.id === event.roomId)
      check(room?.type === roomType, '请核对房间用途和编号')
      where = room.name
    } else {
      check(!gateway, '请先提供户型')
      where = string(event.roomName,16)
    }
    location.roomId = event.roomId
  }
  const key = [prefix,roomType,location.roomId ?? '',kind].join('.')
  const hour = Number(clock(now).slice(11,13))
  let title, agent, detail, action
  if (kind === 'door' && value) {
    agent = 'guard'
    title = where + '门处于开启状态'
    detail = '请和家人确认是否有人正在进出。系统不操作门锁。'
  } else if (kind === 'motion' && value) {
    if (s.mode === 'away') {
      agent = 'guard'
      title = '离家期间，' + where + '有活动'
      detail = '先核对家人的安排。单次活动信号无法判断是谁。'
    } else {
      agent = 'care'
      title = where + '有人经过'
      const prefs = preferences(s.profile)
      const quiet = prefs.late || prefs.quiet || prefs.elder
      const resting = s.mode === 'sleep' || hour >= 22 || hour < 6
      const gentle = quiet && (s.mode === 'home' || resting)
      const light = gentle ? 10 : resting ? 15 : 55
      detail = (gentle ? '按家里的安静偏好，只照亮经过的地方。' : '') +
        '是否在这里试试 ' + light + '% 的引导灯光？'
      action = {...location, light}
    }
  } else if (kind === 'power' && value >= 1500) {
    agent = 'energy'
    title = where + '当前功率 ' + value + ' W'
    detail = '如果持续一小时，约消耗 ' + (value / 1000).toFixed(2) + ' 度电。核对大功率设备是否仍在使用。'
  } else if (kind === 'temperature' && (value >= 28 || value <= 16)) {
    agent = 'energy'
    title = where + '温度 ' + value + '℃'
    const temp = value >= 28 ? 26 : 21
    detail = '问问家人冷暖是否合适，再在 3D 房间里试试 ' + temp + '℃ 的设定。'
    action = {...location, temp}
  } else if (kind === 'humidity' && (value >= 75 || value <= 30)) {
    agent = 'health'
    title = where + '湿度 ' + value + '%'
    detail = '和家人聊聊在这个房间的感受，检查一下仪表和通风条件。'
  }
  // Keep the latest reading. Withdraw stale, unreviewed prompts when a condition clears.
  s.sensors = {...s.sensors, [key]:{at:now, value}}
  const existing = s.tasks.find(t => t.sensor === key && t.status === 'pending')
  if (existing && existing.title === title && existing.detail === prefix + ' · ' + detail) return
  if (existing) {
    existing.status = 'declined'
    existing.reason = '新读数替代'
    log(s, now, existing.agent, prefix + ' · 读数更新，撤回待确认项「' + existing.title + '」')
  }
  if (!title) return log(s, now, 'host', prefix + ' · ' + where + '读数已更新，暂无新安排。')
  propose(s, now, agent, title, prefix + ' · ' + detail, {sensor:key, ...(action ? {action} : {})})
}
function scene(s, mode, now) {
  check(modes.includes(mode), '场景无效')
  s.mode = mode
  const today = clock(now).slice(0,10)
  if (s.scenes[mode] === today) return
  s.scenes = {...s.scenes, [mode]:today}
  const child = hasKids(s.profile)
  const messages = {
    home: ['care','把回家的第一分钟留给彼此','放下手里的东西，先问一句今天有没有好玩的事。'],
    read: child ? ['study','读完，一起画张小地图','让孩子画出故事里的地方，请家人猜一猜主人公下一站去哪儿。'] :
      ['study','为今天留一句摘抄','挑一句打动自己的话，下次见面时读给家人听。'],
    away: ['guard','今天谁最后出门？','请最后离开的人现场核对门窗和电器，再回来标记完成。'],
    sleep: ['health','明早最重要的一件事','把明天要带的东西放到玄关，一起道声晚安。'],
    dinner: ['care','晚饭后谁来收拾？','一个人收碗，另一个人擦桌，今天下厨的人先休息。'],
    morning: ['host','看看今天的家庭安排','核对今天谁先出门、谁晚归。' + monthlySummary(s, now)],
    movie: ['care','片尾留给家人','电影结束后，一人说一件最喜欢的事。']
  }
  const [agent,title,detail] = messages[mode]
  if (!s.tasks.some(t => active(t) && t.scene === mode)) propose(s, now, agent, title, detail, {scene:mode})
}
function review(s, event, now) {
  const task = s.tasks.find(t => t.id === event.id)
  check(task && active(task), '这项安排不存在或已结束')
  if (event.type === 'reassign') {
    check(task.status === 'accepted', '只能更换进行中事项的接手人')
    const owner = string(event.owner, 20)
    check(owner !== task.owner, '请填写新的接手人')
    log(s, now, task.agent, (task.owner || '家人') + '交给' + owner + ' · ' + task.title)
    task.owner = owner
    task.reviewedAt = now
    return
  }
  const accept = event.type === 'accept', done = event.type === 'done'
  check(!(accept && task.status !== 'pending' || done && task.status !== 'accepted'), '请检查确认顺序')
  if (accept && event.owner != null) task.owner = string(event.owner, 20, false)
  let result = accept ? '已接手' : done ? '已完成' : task.status === 'accepted' ? '已取消' : '已婉拒'
  task.status = accept ? 'accepted' : done ? 'done' : 'declined'
  if (accept && task.bill) {
    const {budget,amount,label} = task.bill
    if (budget) s.monthBudget = amount
    else {
      check(s.ledger.length < 5000, '已达到 5000 笔账目上限，请先备份并归档')
      s.ledger = [{id:task.id, at:now, amount, label}, ...s.ledger]
    }
    task.status = 'done'
    result = '已记录'
  }
  task.reviewedAt = now
  log(s, now, task.agent, (task.owner || '') + result + ' · ' + task.title)
  if (accept && task.bill) log(s, now, 'money', monthlySummary(s, now))
}
const isDue = (task, now) => task.status === 'accepted' && task.dueAt <= now && (task.daily || !task.remindedAt)

// No duration is inferred. Only a shared clock minute counts, and a recurring
// reminder overlaps a one-off event only after its first scheduled occurrence.
function sameMinute(a, b) {
  const x = Math.floor(a.dueAt / minute), y = Math.floor(b.dueAt / minute)
  if (x === y) return true
  return (x < y ? a.daily : b.daily) && Math.abs(x - y) % 1440 === 0
}
function coordinate(s, now, acceptedId) {
  const byOwner = new Map()
  for (const task of s.tasks) {
    if (task.originalDetail) {
      task.detail = task.originalDetail
      delete task.originalDetail
    }
    if (task.status !== 'accepted' || !task.owner || !task.dueAt) continue
    if (!task.daily && Math.floor(task.dueAt / minute) < Math.floor(now / minute)) continue
    const key = task.owner.normalize('NFKC').replace(/\s/g,'').toLowerCase()
    if (!byOwner.has(key)) byOwner.set(key, [])
    byOwner.get(key).push(task)
  }
  for (const list of byOwner.values()) {
    if (list.length < 2) continue
    for (const a of list) {
      const b = list.find(item => item !== a && sameMinute(a, item))
      if (!b) continue
      const time = a.daily && b.daily ? '每天 ' + clock(a.dueAt).slice(11,16) :
        clock(a.daily ? b.dueAt : a.dueAt).slice(5,16).replace('T',' ')
      const short = Array.from(b.title).slice(0,36).join('')
      const note = a.owner + '在' + time + '还要忙「' + short + '」。提醒都保留了，谁能帮忙分担一件？'
      a.originalDetail = a.detail
      a.detail += ' ' + note
      if (a.id === acceptedId) log(s, now, 'host', '时间重叠 · ' + note)
    }
  }
}
function coordinationSummary(s, now) {
  const active = s.tasks.filter(t=>t.status==='accepted')
  const waiting = s.tasks.filter(t=>t.status==='pending').length
  const loads = new Map()
  for(const task of active){
    if(task.owner)loads.set(task.owner,(loads.get(task.owner)||0)+1)
  }
  const sorted = [...loads].sort((a,b)=>b[1]-a[1])
  const next = active.filter(t=>t.dueAt>=now).sort((a,b)=>a.dueAt-b.dueAt)[0]
  const unclaimed=active.filter(t=>!t.owner).length
  const info = ['进行中 '+active.length+' 件，还有 '+waiting+' 件待确认。']
  if(sorted.length)info.push(sorted.slice(0,4).map(([name,n])=>name+' '+n+' 件').join('、')+(sorted.length>4?'等。':'。'))
  if(next)info.push('下一件在 '+clock(next.dueAt).slice(5,16).replace('T',' ')+'，'+(next.owner||'家人')+'负责「'+Array.from(next.title).slice(0,42).join('')+'」。')
  const overlap = active.find(t=>t.originalDetail)
  if(overlap)info.push(overlap.owner+'的时间有冲突。商量好后，点卡片上的“更换接手人”。')
  else if(unclaimed)info.push('还有 '+unclaimed+' 件没写接手人，先商量谁做。')
  else if(sorted[0]?.[1]>=2 && (sorted.length===1 || sorted[0][1]>sorted.at(-1)[1]+1))
    info.push('可以先问问'+sorted[0][0]+'，哪一件需要帮忙。')
  else if(!active.length&&!waiting)info.push('今天可以留一段时间给彼此。')
  return info.join('')
}
function morningBrief(s, now, today) {
  s.briefDate = today
  const open = s.tasks.filter(t => t.status === 'accepted')
  if (!open.length) return
  const todayList = open.filter(t => t.dueAt && clock(t.dueAt).slice(0,10) === today)
  const owners = new Set(open.map(t => t.owner).filter(Boolean))
  const handoff = owners.size === 1 && open.length >= 2 ?
    '今天可以和' + [...owners][0] + '商量，分担一件小事。' : '一起核对分工，看看谁需要搭把手。'
  log(s, now, 'host', '家庭早报 · 已接手 ' + open.length + ' 件，今天到期 ' + todayList.length +
    ' 件。' + handoff + (s.monthBudget ? monthlySummary(s,now) : ''))
}

// Gateway identity is supplied by the authenticated server route, never derived from event data.
export function dispatch(state, event, now = Date.now(), gateway = false) {
  check(state?.schema === 1 && event && typeof event.type === 'string', '请先初始化家庭档案')
  const date = clock(now)
  const brief = state.briefDate !== date.slice(0,10) && Number(date.slice(11,13)) >= 8 &&
    state.tasks.some(t => t.status === 'accepted')
  if (event.type === 'tick' && !brief && !state.tasks.some(t => isDue(t, now))) return state
  if (event.type === 'scene' && state.mode === event.mode && state.scenes[event.mode] === clock(now).slice(0,10)) return state
  if (gateway && state.received.includes(event.eventId)) return state
  const s = {...state, revision:state.revision + 1, tasks:state.tasks.map(t => ({...t})), log:state.log.slice()}
  if (brief) morningBrief(s,now,date.slice(0,10))
  switch (event.type) {
    case 'say': say(s, event.text, now); break
    case 'sensor': sensor(s, event, now, gateway); break
    case 'scene': scene(s, event.mode, now); break
    case 'accept': case 'reassign': case 'decline': case 'done': review(s, event, now); break
    case 'tick': break
    default: throw new FamilyError('不支持此项操作')
  }
  let reviewSchedule = ['accept','reassign','decline','done'].includes(event.type)
  for (const t of s.tasks) {
    if (!isDue(t, now)) continue
    reviewSchedule = true
    t.remindedAt = now
    if (t.daily) t.dueAt += (Math.floor((now - t.dueAt) / day) + 1) * day
    log(s, now, t.agent, (t.owner ? t.owner + '，' : '') + '到时间了 · ' + t.title)
  }
  if (reviewSchedule) coordinate(s,now,['accept','reassign'].includes(event.type) ? event.id : null)
  let closed = 0
  s.tasks = s.tasks.filter(t => active(t) || ++closed <= 150)
  return s
}

// Server-only result path. Text remains untrusted and never enters the command parser.
export function withAdvice(state, text, now = Date.now()) {
  const s = {...state, revision:state.revision + 1, log:state.log.slice()}
  log(s, now, 'host', '模型建议 · ' + string(text, 1000))
  return s
}
