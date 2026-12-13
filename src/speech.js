// Only play embedded, caption-matched narration. The voice and mood are
// already in the recording, so every device hears the same performance.
const config = {enabled:true, rate:1, volume:.85}
let current, context, decoded

function segment(text,track,index) {
  if (typeof text !== 'string' || !text.trim() || typeof track?.src !== 'string' ||
    !/^data:audio\/(?:mpeg|mp3|wav|x-wav|ogg|mp4|aac|webm);base64,[a-z0-9+/]+={0,2}$/i.test(track.src) ||
    !Array.isArray(track.lines) || !Array.isArray(track.times) || !Number.isInteger(index) ||
    index < 0 || index >= track.lines.length || track.lines[index] !== text ||
    track.times.length !== track.lines.length || !Number.isFinite(track.duration)) return null
  let last = -1
  for (const time of track.times) {
    if (!Number.isFinite(time) || time < 0 || time <= last || time >= track.duration) return null
    last = time
  }
  return {src:track.src,start:track.times[index],end:track.times[index+1] ?? track.duration}
}
function decode(ctx,src) {
  if (decoded?.src === src && decoded.ctx === ctx) return decoded.promise
  const binary = atob(src.slice(src.indexOf(',')+1))
  const bytes = new Uint8Array(binary.length)
  for (let i=0; i<binary.length; i++) bytes[i]=binary.charCodeAt(i)
  const promise = ctx.decodeAudioData(bytes.buffer)
  decoded = {ctx,src,promise}
  return promise
}
function cancel(cue) {
  clearTimeout(cue.timer)
  cue.loading = false
  const source = cue.source
  if (!source) return
  cue.source = null
  source.onended = null
  if (cue.playing) {
    try {
      source.stop()
    } catch (error) {
      console.warn('配音已中断',error.name)
    }
    cue.playing = false
  }
  source.disconnect()
  cue.gain.disconnect()
}
export function stopSpeech() {
  const old = current
  current = null
  if (old) cancel(old)
}

export function speak(text,onEnd,{silent=false,track,index,mood,onStatus}={}) {
  stopSpeech()
  const cue = current = {started:Date.now()}
  const reading = Math.min(12500,Math.max(1800,String(text??'').length*195/config.rate))
  function finish(status) {
    if (current !== cue) return
    current = null
    cancel(cue)
    onEnd?.(status)
  }
  // Late decodes and playback events must never advance a newer scene.
  function fallback(status='caption') {
    if (current !== cue) return status
    cancel(cue)
    cue.timer = setTimeout(()=>finish(status),Math.max(0,reading-(Date.now()-cue.started)))
    onStatus?.(status)
    return status
  }
  async function recording({src,start,end}) {
    cue.loading = true
    cue.timer = setTimeout(()=>fallback(),4000)
    try {
      if (!context || context.state === 'closed') context = new AudioContext()
      const ctx = context
      const [buffer] = await Promise.all([decode(ctx,src),ctx.resume()])
      if (current !== cue || !cue.loading) return
      if (!Number.isFinite(buffer.duration) || buffer.duration+.08 < end || buffer.duration <= start)
        return fallback()
      const source = ctx.createBufferSource(), gain = ctx.createGain()
      cue.source = source
      cue.gain = gain
      source.buffer = buffer
      source.playbackRate.value = config.rate
      source.connect(gain)
      gain.connect(ctx.destination)
      // start() takes seconds of source content. Ramps and the watchdog
      // use elapsed playback time, which changes with the selected rate.
      const at = ctx.currentTime, length = Math.min(end,buffer.duration)-start
      const elapsed = length/config.rate, fade = Math.min(.008,elapsed/3)
      gain.gain.setValueAtTime(0,at)
      gain.gain.linearRampToValueAtTime(config.volume,at+fade)
      gain.gain.setValueAtTime(config.volume,at+elapsed-fade)
      gain.gain.linearRampToValueAtTime(0,at+elapsed)
      source.onended = () => {
        if (current !== cue || cue.source !== source) return
        cue.playing = false
        finish('spoken')
      }
      source.start(at,start,length)
      cue.playing = true
      cue.loading = false
      clearTimeout(cue.timer)
      cue.timer = setTimeout(()=>fallback(),elapsed*1000+3000)
    } catch (error) {
      if (current !== cue || !cue.loading) return
      if (decoded?.src === src) decoded = null
      console.warn('配音不可用，保留字幕',error.name)
      fallback()
    }
  }
  if (silent || !config.enabled || !config.volume) return fallback('muted')
  const clip = segment(text,track,index)
  if (!clip || typeof globalThis.AudioContext !== 'function') return fallback()
  recording(clip)
  return current === cue && (cue.loading || cue.playing) ? 'spoken' : 'caption'
}

export function speechSettings(container,{track,index=0,mood}={}) {
  const sampleLine = track?.lines?.[index]
  const hasClip = Boolean(segment(sampleLine,track,index) && typeof globalThis.AudioContext === 'function')
  container.innerHTML = `
    <div class="between"><h3 style="margin:0">神经配音</h3><button type="button" data-speech="toggle"></button></div>
    <p data-speech="hint" role="status"></p>
    <div class="grid" style="margin:12px 0">
      <label>语速 <output></output><input aria-label="讲解语速" data-speech="rate" type="range" min="0.75" max="1.35" step="0.05"></label>
      <label>音量 <output></output><input aria-label="讲解音量" data-speech="volume" type="range" min="0.05" max="1" step="0.05"></label>
    </div>
    <button type="button" data-speech="test">试听旁白</button>`
  const get = name => container.querySelector('[data-speech="' + name + '"]')
  const hint = get('hint'), toggle = get('toggle'), test = get('test')
  let sample
  function refresh() {
    toggle.textContent = config.enabled ? '关闭旁白' : '开启旁白'
    toggle.setAttribute('aria-pressed',config.enabled)
    test.disabled = !hasClip || !config.enabled
    hint.textContent = !config.enabled ? '已切换到字幕讲解。' :
      !hasClip ? '当前无法试听配音。缺少配音时保留字幕。' :
      '内嵌神经配音可离线播放。没有匹配配音或播放失败时，只显示字幕。'
    for (const field of ['rate','volume']) {
      const input = get(field)
      input.disabled = test.disabled
      input.value = String(config[field])
      input.previousElementSibling.textContent = field === 'rate' ?
        config.rate.toFixed(2) + '×' : Math.round(config.volume * 100) + '%'
    }
  }
  function stopTest() {
    if (sample && current === sample) stopSpeech()
    sample = null
    test.textContent = '试听旁白'
    refresh()
  }
  toggle.onclick = () => {
    config.enabled = !config.enabled
    stopTest()
  }
  for (const field of ['rate','volume']) {
    const input = get(field)
    input.oninput = () => {
      config[field] = input.valueAsNumber
      stopTest()
    }
  }
  test.onclick = () => {
    if (sample && current === sample) return stopTest()
    test.textContent = '停止试听'
    hint.textContent = sampleLine
    const failed = '配音播放失败，讲解时将保留字幕。'
    speak(sampleLine,status=>{
      stopTest()
      hint.textContent = status === 'spoken' ? '试听结束。可调整语速和音量后再听一次。' : failed
    },{track,index,mood,onStatus:()=>{hint.textContent=failed}})
    sample = current
  }
  refresh()
  return stopTest
}
