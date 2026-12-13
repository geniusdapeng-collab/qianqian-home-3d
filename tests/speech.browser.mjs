// Exercise the same embedded audio pack used by all distributions.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {build} from 'esbuild'
import {chromium} from 'playwright'

const pack=(await Promise.all(['standard','voice','express','flex'].map(async name=>JSON.parse(await readFile(`voices/${name}.json`,'utf8'))))).flat()
const bundle=await build({entryPoints:['src/speech.js'],write:false,bundle:true,globalName:'narration',format:'iife'})
assert.doesNotMatch(bundle.outputFiles[0].text,/speechSynthesis/i)
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}})
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',req=>requests.push(req.url()))
  await page.setContent('<meta name="viewport" content="width=device-width"><style>'+
    await readFile('src/style.css','utf8')+'</style><dialog open id="drawer"><div id="sheet"><div id="preferences"></div></div></dialog>')
  await page.evaluate(()=>{
    window.systemAccess=0
    for(const key of ['speechSynthesis','SpeechSynthesisUtterance'])
      Object.defineProperty(window,key,{get(){systemAccess++;throw Error('禁止系统朗读')}})
  })
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const index=1, track=pack[0], duration=track.times[index+1]-track.times[index]
  const clips=await page.evaluate(async({pack,index})=>{
    const ctx=new AudioContext()
    let count=0
    for(const track of pack){
      const bytes=Uint8Array.from(atob(track.src.split(',')[1]),c=>c.charCodeAt(0))
      const buffer=await ctx.decodeAudioData(bytes.buffer)
      if(Math.abs(buffer.duration-track.duration)>.08)throw Error('配音时长不符 '+track.lines[0])
      const data=buffer.getChannelData(0)
      for(const [i,start] of track.times.entries()){
        const end=track.times[i+1]??track.duration
        const samples=data.subarray(Math.floor(start*buffer.sampleRate),Math.floor(end*buffer.sampleRate))
        if(!samples.some(s=>Math.abs(s)>.01))throw Error('静音片段 '+track.lines[i])
        count++
      }
    }
    await ctx.close()
    const original=AudioBufferSourceNode.prototype.start
    window.segments=[]
    AudioBufferSourceNode.prototype.start=function(when,offset,duration){
      const entry={offset,duration,rate:this.playbackRate.value}
      segments.push(entry)
      const time=performance.now()
      this.addEventListener('ended',()=>{entry.elapsed=(performance.now()-time)/1000})
      return original.call(this,when,offset,duration)
    }
    window.track=pack[0]
    window.cleanup=narration.speechSettings(document.querySelector('#preferences'),{track,index})
    return count
  },{pack,index})
  assert.equal(clips,pack.reduce((n,t)=>n+t.lines.length,0))
  const volume=page.locator('[data-speech="volume"]'), rate=page.locator('[data-speech="rate"]')
  const test=page.locator('[data-speech="test"]'), hint=page.locator('[data-speech="hint"]')
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:820})
    assert.match(await hint.textContent(),/神经配音/)
    assert.equal(await page.locator('#sheet').evaluate(el=>el.scrollWidth<=el.clientWidth),true)
    if(process.env.SPEECH_SCREENSHOT)await page.screenshot({path:process.env.SPEECH_SCREENSHOT+'-'+width+'.png'})
  }
  await page.click('[data-speech="toggle"]')
  for(const control of [volume,rate,test])assert.equal(await control.isDisabled(),true)
  await page.click('[data-speech="toggle"]')
  for(const control of [volume,rate,test])assert.equal(await control.isDisabled(),false)
  await volume.press('Home')
  assert.equal(await volume.inputValue(),'0.05')
  for(const [key,speed] of [['End',1.35],['Home',.75]]){
    await rate.press(key)
    await test.click()
    await page.waitForFunction(()=>document.querySelector('[data-speech=hint]').textContent.includes('试听结束'))
    const result=await page.evaluate(()=>segments.at(-1))
    assert.equal(result.offset,track.times[index])
    assert.equal(result.duration,duration)
    assert.ok(Math.abs(result.rate-speed)<1e-6)
    assert.ok(Math.abs(result.elapsed-duration/speed)<.4)
    console.log('试听',result)
  }
  await test.click()
  await page.waitForFunction(()=>segments.length===3)
  await test.click()
  assert.equal(await test.textContent(),'试听旁白')
  const result=await page.evaluate(async()=>{
    cleanup()
    const text='不同的文字'
    const status=await new Promise(resolve=>narration.speak(text,resolve,{track,index:1}))
    const invalid={...track,src:'data:audio/mpeg;base64,YWJj'}
    const error=await new Promise(resolve=>narration.speak(track.lines[1],resolve,{track:invalid,index:1}))
    narration.speechSettings(document.querySelector('#preferences'))
    return {status,error,systemAccess,count:segments.length}
  })
  assert.deepEqual(result,{status:'caption',error:'caption',systemAccess:0,count:3})
  assert.equal(await test.isDisabled(),true)
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  console.log('离线 Chrome 验证',pack.length,'条音轨共',clips,'段，降级只显示字幕，系统朗读调用与网络请求均为 0。')
}finally{
  await browser.close()
}
