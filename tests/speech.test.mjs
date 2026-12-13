import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {speak,stopSpeech} from '../src/speech.js'

const pack=JSON.parse(await readFile(new URL('../voices/standard.json',import.meta.url),'utf8'))
const scripts=JSON.parse(await readFile(new URL('../src/scripts.json',import.meta.url),'utf8'))
const track=pack[0],line=track.lines[0]
const settle=()=>new Promise(resolve=>setImmediate(resolve))

function setup(t){
  const sources=[],results=[],statuses=[],timers=new Map(),originals=new Map()
  let timer=0,ctx,decodes=0,systemAccess=0
  function install(key,descriptor){
    originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
    Object.defineProperty(globalThis,key,{...descriptor,configurable:true})
  }
  for(const key of ['speechSynthesis','SpeechSynthesisUtterance']){
    install(key,{get(){systemAccess++;throw Error('禁止调用系统语音')}})
  }
  const audio={
    duration:track.duration,
    resume(){return Promise.resolve()}
  }
  class TestContext {
    constructor(){ctx=this}
    currentTime=5
    destination={}
    async decodeAudioData(buffer){
      assert.ok(buffer.byteLength)
      decodes++
      return {duration:audio.duration}
    }
    resume(){return audio.resume()}
    createGain(){
      return {
        gain:{setValueAtTime(value){this.value=value},linearRampToValueAtTime(value){this.value=value}},
        connect(dest){this.dest=dest},disconnect(){this.dest=null}
      }
    }
    createBufferSource(){
      const source={
        playbackRate:{value:1},
        connect(dest){this.dest=dest},disconnect(){this.dest=null},
        stop(){this.stopped=true},start(...args){this.args=args}
      }
      sources.push(source)
      return source
    }
  }
  install('AudioContext',{value:TestContext,writable:true})
  install('setTimeout',{value:(callback,delay)=>{timers.set(++timer,{callback,delay});return timer}})
  install('clearTimeout',{value:id=>timers.delete(id)})
  t.after(()=>{
    stopSpeech()
    if(ctx)ctx.state='closed'
    for(const [key,value] of originals){
      if(value)Object.defineProperty(globalThis,key,value)
      else delete globalThis[key]
    }
    assert.equal(systemAccess,0)
  })
  function advance(){
    assert.equal(timers.size,1)
    const [id,{callback}]=timers.entries().next().value
    timers.delete(id)
    callback()
  }
  const play=(text=line,options={})=>speak(text,status=>results.push(status),{
    track,index:0,onStatus:status=>statuses.push(status),...options
  })
  return {sources,results,statuses,timers,advance,audio,play,decodes:()=>decodes}
}

test('标准包逐场逐句与讲稿一致，末句在音轨终点停止，重复事件不推进',async t=>{
  const {play,audio,sources,results,timers,decodes}=setup(t)
  assert.equal(pack.length,Object.keys(scripts).length)
  let count=0
  for(const [i,track] of pack.entries()){
    const [,intro,transition,...steps]=Object.values(scripts)[i]
    assert.deepEqual(track.lines,[intro,transition,...steps.map(step=>step[2])])
    audio.duration=track.duration
    for(const [index,text] of track.lines.entries()){
      assert.equal(play(text,{track,index}),'spoken')
      await settle()
      const source=sources.at(-1),start=track.times[index]
      assert.deepEqual(source.args,[5,start,(track.times[index+1]??track.duration)-start])
      const ended=source.onended
      ended()
      ended()
      assert.equal(results.length,++count)
      assert.equal(results.at(-1),'spoken')
      assert.equal(timers.size,0)
    }
  }
  assert.equal(decodes(),pack.length)
})
test('自定义文案、空白、错位、无效时间、网络路径和无播放接口只留字幕',t=>{
  const {play,sources,results,advance,decodes}=setup(t)
  const bad=[
    ['自定义'],[' '],[line+' '],[line,{track:null}],[line,{index:-1}],
    [line,{index:.5}],[line,{index:track.lines.length}],
    [line,{track:{...track,times:track.times.map(()=>0)}}],
    [line,{track:{...track,times:Array(track.times.length)}}],
    [line,{track:{...track,duration:1}}],
    [line,{track:{...track,src:'https://example.invalid/a.mp3'}}],
    [line,{track:{...track,src:''}}]
  ]
  for(const args of bad){
    assert.equal(play(...args),'caption')
    advance()
  }
  globalThis.AudioContext=undefined
  assert.equal(play(),'caption')
  advance()
  assert.deepEqual(results,Array(bad.length+1).fill('caption'))
  assert.equal(sources.length,0)
  assert.equal(decodes(),0)
})
test('静音、手动停止、切换房间、迟到的回调互斥',async t=>{
  const {play,sources,results,advance,timers}=setup(t)
  assert.equal(play(line,{silent:true}),'muted')
  advance()
  assert.equal(sources.length,0)
  play()
  await settle()
  const stale=sources[0].onended
  play(track.lines[1],{index:1})
  assert.equal(sources[0].stopped,true)
  stale()
  await settle()
  stopSpeech()
  assert.equal(sources[1].stopped,true)
  play()
  stopSpeech()
  await settle()
  assert.equal(sources.length,2)
  assert.equal(timers.size,0)
  assert.deepEqual(results,['muted'])
})
test('截断音频、解码超时和迟到的解码都保留字幕',async t=>{
  const {play,audio,sources,results,statuses,advance}=setup(t)
  audio.duration=1
  play()
  await settle()
  advance()
  let release
  audio.resume=()=>new Promise(resolve=>{release=resolve})
  play()
  advance()
  release()
  await settle()
  advance()
  assert.deepEqual(statuses,['caption','caption'])
  assert.deepEqual(results,['caption','caption'])
  assert.equal(sources.length,0)
})
test('播放结束事件丢失时停止声音、显示字幕并继续推进',async t=>{
  const {play,sources,results,advance,timers}=setup(t)
  play()
  await settle()
  const stale=sources[0].onended
  advance()
  assert.equal(sources[0].stopped,true)
  stale()
  advance()
  assert.equal(timers.size,0)
  assert.deepEqual(results,['caption'])
})
test('浏览器拒绝音频播放时保留字幕，重新获得权限后可播放',async t=>{
  const {audio,sources,play,statuses,results,advance}=setup(t)
  audio.resume=()=>Promise.reject(new DOMException('播放权限被拒绝','NotAllowedError'))
  const warn=t.mock.method(console,'warn',(...args)=>args)
  play()
  await settle()
  assert.equal(warn.mock.calls[0].arguments.at(-1),'NotAllowedError')
  assert.equal(sources.length,0)
  advance()
  audio.resume=()=>Promise.resolve()
  play()
  await settle()
  sources[0].onended()
  assert.deepEqual(statuses,['caption'])
  assert.deepEqual(results,['caption','spoken'])
})
