// End-to-end clock test. Does not shorten the service timer or leave an active family.
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'

const folder=await mkdtemp(join(tmpdir(),'qianqian-clock-'))
const file=join(folder,'house.json')
const env={PORT:'0',FAMILY_TOKEN:randomBytes(32).toString('hex'),FAMILY_FILE:file}
let child,endpoint
async function open(){
  child=spawn(process.execPath,['service/server.mjs'],{env,stdio:['ignore','pipe','inherit']})
  const [line]=await once(child.stdout,'data',{signal:AbortSignal.timeout(6000)})
  endpoint=line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
  assert.ok(endpoint)
}
async function stop(){
  if(child && child.exitCode===null && !child.signalCode){
    const done=once(child,'exit')
    child.kill()
    await done
  }
}
async function send(revision,event){
  const res=await fetch(endpoint+'/api/family',{
    method:event?'POST':'GET',signal:AbortSignal.timeout(4000),
    headers:{Authorization:'Bearer '+env.FAMILY_TOKEN,'Content-Type':'application/json',Connection:'close'},
    body:event?JSON.stringify({revision,event}):undefined
  })
  assert.equal(res.status,200)
  return res.json()
}
try{
  await open()
  const home=await send(0,{type:'init',profile:{name:'定时验证'}})
  const proposal=await send(home.revision,{type:'say',text:'1 分钟后提醒我散步'})
  const {dueAt,id}=proposal.tasks[0]
  const pending=await send(proposal.revision,{type:'accept',id,owner:'小云'})
  assert.equal(pending.tasks[0].remindedAt,undefined)
  console.log('客户端断开',new Date().toISOString(),'预定时间',new Date(dueAt).toISOString())
  await wait(dueAt-Date.now()+18000)
  const stored=JSON.parse(await readFile(file,'utf8'))
  const at=stored.tasks[0].remindedAt
  assert.ok(at>=dueAt && at<=dueAt+18000,'服务应主动写入到期提醒')
  assert.match(stored.log[0].text,/小云，到时间了/)
  console.log('无客户端期间实际提醒',new Date(at).toISOString(),'延时',at-dueAt,'ms')
  await stop()
  await open()
  const state=await send()
  assert.equal(state.log.filter(e=>e.text.includes('到时间了')).length,1)
  assert.equal(state.tasks[0].remindedAt,at)
  console.log('重启后读到同一条提醒，无重复')
}finally{
  await stop()
  await rm(folder,{recursive:true,force:true})
}
