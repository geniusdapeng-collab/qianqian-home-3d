import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {demo,scenes,simulate} from '../src/life.js'
import {generate} from '../src/plan.js'
import {program,asProgram,applyStep,narrationFor,design,villa} from '../src/show.js'
const pack=Object.fromEntries(['voice','standard','express','flex'].map(k=>[k,JSON.parse(readFileSync(`voices/${k}.json`))]))
const make=(profile=demo)=>{
  const home={rooms:generate(profile),profile};simulate(home,'home');return home
}
test('语音打包及无系统朗读依赖',()=>{
  const page=readFileSync('docs/index.html','utf8')
  const hash=s=>createHash('sha256').update(s).digest('hex')
  const embedded=JSON.parse(page.split('id="voices">')[1].split('</script>')[0])
  assert.doesNotMatch(page,/speechSynthesis|SpeechSynthesisUtterance/i)
  for(const [key,list] of Object.entries(pack)){
    assert.equal(hash(JSON.stringify(embedded[key])),hash(JSON.stringify(list)))
    for(const t of list){
      assert.equal(t.lines.length,t.times.length);assert.equal(t.times[0],0)
      assert.ok(t.times.every((time,i)=>time<(t.times[i+1]??t.duration)))
      assert.ok(Buffer.from(t.src.split(',')[1],'base64').length>5000)
    }
  }
})
test('七组生活场景和八组分层演示均有逐步配音',()=>{
  const home=make()
  for(const mode of Object.keys(scenes)){
    const show=program(home,mode,pack)
    for(let i=0;i<show.steps.length+2;i++){
      const step=show.steps[i-2],room=step&&applyStep(home,step)
      const cue=narrationFor(show,i,room,pack)
      assert.ok(cue.track.src);assert.equal(cue.track,show.track,mode+' '+i)
      if(room)assert.equal(home.devices[room.id].light,step.fx.b)
    }
  }
  for(const [i,s] of villa.scenes.entries()){
    const prog=asProgram(s,pack.voice[i]);assert.equal(s.steps.length+2,prog.track.lines.length)
    for(let j=0;j<prog.track.lines.length;j++)assert.equal(narrationFor(prog,j,null,pack).line,prog.track.lines[j])
  }
})
test('修改户型及脚本后按动作匹配，保留准确数值',()=>{
  const home=make();home.rooms[0].name='会客区'
  const prog=program(home,'home',pack)
  assert.notEqual(narrationFor(prog,3,home.rooms[0],pack).track,prog.track)
  const {scene}=design('先把餐厅吊灯调到四成，再把会客区空调设成二十五度，别放音乐',home)
  assert.equal(scene.silent,true);assert.equal(scene.steps.length,2)
  for(const [i,s] of scene.steps.entries()){
    const r=applyStep(home,s);const cue=narrationFor(asProgram(scene),i+2,r,pack)
    assert.ok(cue.track.src);assert.doesNotMatch(cue.line,/客厅/)
  }
  assert.equal(home.devices.dining.light,40);assert.equal(home.devices.living.temp,25)
  assert.throws(()=>applyStep(home,{room:'unknown',fx:{}}),/缺少/)
})
