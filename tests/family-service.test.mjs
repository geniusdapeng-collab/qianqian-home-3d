import { createServer as mockServer } from 'node:http'
import { mkdtempSync, readFileSync, statSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from '../service/server.mjs'
import { generate } from '../src/plan.js'

const secret = () => randomBytes(32).toString('hex')
const token = secret(), sensorToken = secret()
const init = {type:'init',profile:{name:'阿凡',needs:'晚归'},plan:{rooms:generate(),source:'generated'}}
const config = {token,sensorToken,model:null}
function dataFile(t) {
  const dir = mkdtempSync(join(tmpdir(),'qianqian-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  return join(dir,'home.json')
}
async function open(t, server) {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>close(server))
  return 'http://127.0.0.1:' + server.address().port
}
async function close(server) {
  if (!server.listening) return
  server.close()
  server.closeAllConnections()
  await once(server,'close')
}
async function start(t, options = {}) {
  const file = options.file || dataFile(t)
  const server = createServer({...config,file,...options})
  const url = await open(t,server)
  async function call(path='/api/family', body, auth=token) {
    const res = await fetch(url + path, {
      method:body===undefined ? 'GET':'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth},
      body:typeof body==='string' ? body : JSON.stringify(body)
    })
    return {status:res.status,data:await res.json()}
  }
  const post = (revision,event) => call('/api/family',{revision,event})
  return {server,url,file,call,post}
}

test('启动前拒绝弱口令、共用令牌、公开目录、损坏档案', t => {
  const file = dataFile(t)
  assert.throws(()=>createServer({...config,file,token:'x'}),/令牌/)
  assert.throws(()=>createServer({...config,file,sensorToken:token}),/令牌/)
  assert.throws(()=>createServer({...config,file:'docs/profile.json'}),/目录/)
  writeFileSync(file,'invalid')
  assert.throws(()=>createServer({...config,file}),/无法读取/)
  assert.equal(readFileSync(file,'utf8'),'invalid')
})
test('一次启动码，错误、过期和重放均不能换取家庭令牌', async t => {
  let ms=0
  const code = secret()
  const {call} = await start(t,{launchCode:code, now:()=>ms})
  assert.equal((await call('/api/connect',{code:'wrong'},'')).status,401)
  const result = await call('/api/connect',{code},'')
  assert.equal(result.status,200)
  assert.ok(result.data.token===token)
  assert.equal((await call('/api/connect',{code},'')).status,401)
  const other = await start(t,{launchCode:code,now:()=>ms})
  ms=60000
  assert.equal((await other.call('/api/connect',{code},'')).status,401)
})
test('启动器可本地更新启动码，旧码随即作废，新码有效期独立且只用一次', async t => {
  let ms=0
  const launchCode=secret(), code=secret()
  const {server,call}=await start(t,{launchCode,now:()=>ms})
  for (const bad of [null,'abc',launchCode,token,sensorToken])
    assert.throws(()=>server.renewLaunchCode(bad),/启动码/)
  ms=59000
  server.renewLaunchCode(code)
  assert.equal((await call('/api/connect',{code:launchCode},'')).status,401)
  ms+=59000
  const results=await Promise.all([call('/api/connect',{code},''),call('/api/connect',{code},'')])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,401])
  const expired=secret()
  server.renewLaunchCode(expired)
  ms+=60000
  assert.equal((await call('/api/connect',{code:expired},'')).status,401)
})
test('仅放行规定路由、限定内容类型和请求长度，拒绝读取服务端数据文件', async t => {
  const {call,post,url} = await start(t)
  assert.equal((await call('/api/family',undefined,'')).status,401)
  assert.equal((await call('/data/family.json')).status,404)
  assert.equal((await call('/src/family.js')).status,404)
  assert.equal((await call('/api/family','{')).status,400)
  assert.equal((await call('/api/family','x'.repeat(32769))).status,413)
  assert.equal((await call('/api/family',[])).status,400)
  const headers={Authorization:'Bearer '+token}
  assert.equal((await fetch(url+'/api/family',{headers,method:'POST',body:'{}'})).status,415)
  assert.equal((await fetch(url+'/api/family',{headers,method:'DELETE'})).status,405)
  assert.equal((await post(0,{type:'say',text:'早上好'})).status,409)
  assert.equal((await post(0,{...init,profile:{name:'   '}})).status,400)
  assert.equal((await call()).data,null)
  assert.equal((await post(0,init)).status,200)
  assert.equal((await post(1,init)).status,409)
  assert.equal((await post(1,{type:'advice',text:'周末陪伴'})).status,503)
  assert.equal((await post(1,{type:'raw',state:{}})).status,400)
  assert.equal((await call()).data.revision,1)
})
test('两位家庭成员并发确认，账本只记一笔，重启后可恢复，换家庭文件隔离', async t => {
  const {file,server,post} = await start(t)
  const {data} = await post(0,init)
  assert.equal(data.plan.rooms.length,init.plan.rooms.length)
  assert.equal(data.plan.rooms[0].doors,undefined)
  const {data:pending} = await post(1,{type:'say',text:'记一笔买菜 68 元'})
  const event = {type:'accept',id:pending.tasks[0].id}
  const result = await Promise.all([post(2,event),post(2,event)])
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409])
  if (process.platform!=='win32') assert.equal(statSync(file).mode & 0o077,0)
  const raw = readFileSync(file,'utf8')
  assert.ok(!raw.includes(token) && !raw.includes(sensorToken))
  await close(server)
  const restarted = await start(t,{file})
  const {data:restored} = await restarted.call()
  assert.equal(restored.ledger.length,1)
  assert.equal(restored.ledger[0].amount,68)
  const other = await start(t,{token:secret()})
  assert.equal((await other.call()).status,401)
})
test('网关只上报，不能读写账本或读取档案，事件去重跨重启', async t => {
  const {file,server,call,post} = await start(t)
  const sample = {eventId:'evt-1',kind:'temperature',roomType:'bed',value:30}
  await post(0,init)
  assert.equal((await call('/api/family',undefined,sensorToken)).status,401)
  assert.equal((await call('/api/sensor',sample,token)).status,401)
  assert.equal((await call('/api/sensor',undefined,sensorToken)).status,405)
  assert.equal((await call('/api/sensor',{...sample,eventId:''},sensorToken)).status,400)
  assert.equal((await call('/api/sensor',{type:'say',text:'记一笔 68 元'},sensorToken)).status,400)
  assert.deepEqual(await call('/api/sensor',sample,sensorToken),{status:200,data:{received:true}})
  await close(server)
  const restarted = await start(t,{file})
  await restarted.call('/api/sensor',sample,sensorToken)
  const {data} = await restarted.call()
  assert.equal(data.revision,2)
  assert.equal(data.tasks[0].status,'pending')
  assert.match(data.tasks[0].detail,/网关上报/)
  assert.deepEqual(data.tasks[0].action,{roomType:'bed',temp:26})
})
test('无客户端连接期间后台写入提醒，重启补发漏过时间的事项且不重复', async t => {
  let ms = Date.parse('2026-12-13T13:00:00+08:00')
  const options = {file:dataFile(t), now:()=>ms, interval:10}
  const {server,file,post} = await start(t,options)
  await post(0,init)
  const first = await post(1,{type:'say',text:'1分钟后提醒我散步'})
  await post(2,{type:'accept',owner:'晨晨',id:first.data.tasks[0].id})
  const second = await post(3,{type:'say',text:'2分钟后提醒我读书'})
  await post(4,{type:'accept',id:second.data.tasks[0].id})
  ms += 60000
  await wait(70)
  const disk = JSON.parse(readFileSync(file,'utf8'))
  assert.equal(disk.revision,6)
  assert.match(disk.log[0].text,/晨晨，到时间了/)
  await close(server)
  ms += 60000
  const restarted = await start(t,options)
  await wait(35)
  const {data} = await restarted.call()
  assert.equal(data.revision,7)
  assert.equal(data.log.filter(l=>l.text.includes('到时间了')).length,2)
})
test('显式模型调用仅传本次文字，不执行返回指令，限速和异常时状态不变', async t => {
  const requests = []
  let ms=Date.now(), output='晚饭后，一起聊聊今天最想分享的事。'
  const url = await open(t,mockServer(async(req,res)=>{
    const body=[]
    for await (const c of req) body.push(c)
    requests.push(JSON.parse(Buffer.concat(body)))
    res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:output}}]}))
  }))
  const {post,call} = await start(t,{model:{url,model:'local-test'},now:()=>ms})
  await post(0,init)
  const entered = await post(1,{type:'say',text:'记一笔买菜 68 元'})
  assert.equal(requests.length,0)
  const question = {type:'advice',text:'周末怎么安排'}
  const {data} = await post(2,question)
  assert.match(data.log[0].text,/模型建议/)
  assert.deepEqual(data.tasks,entered.data.tasks)
  assert.equal(requests.length,1)
  assert.equal(requests[0].messages[1].content,question.text)
  assert.doesNotMatch(JSON.stringify(requests),/阿凡|晚归|买菜/)
  assert.equal((await post(3,question)).status,429)
  ms+=30000
  output = '<script>alert(1)</script>'
  assert.equal((await post(3,question)).status,502)
  assert.equal((await call()).data.revision,3)
  ms+=30000
  assert.equal((await post(3,{...question,text:'帮我转账'})).status,400)
  assert.equal(requests.length,2)
})
test('模型返回期间家庭已更新，拒绝覆盖新事项', async t => {
  let signal, release
  const began = new Promise(resolve=>{signal=resolve})
  const finish = new Promise(resolve=>{release=resolve})
  const url = await open(t,mockServer(async(req,res)=>{
    req.resume()
    signal()
    await finish
    res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'一起散步'}}]}))
  }))
  const {post,call} = await start(t,{model:{url,model:'local-test'}})
  await post(0,init)
  const pending = post(1,{type:'advice',text:'周末做什么'})
  await began
  await post(1,{type:'say',text:'陪爸妈看电影'})
  release()
  assert.equal((await pending).status,409)
  assert.equal((await call()).data.tasks[0].title,'陪爸妈看电影')
})
