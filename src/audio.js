// A small original score. The sound field changes with the visitor's position.
const notes={home:[62,69,76,73,69,64,66,69],morning:[67,71,74,79,78,74,71,69],
  read:[60,67,74,76,71,67],movie:[45,52,57,60,59,52],dinner:[65,69,72,76,74,69,67,72],
  sleep:[55,62,67,69,67,62],away:[]}
export function soundscape(){
  let ducked=false,ctx,master,pan,room,playing=false,interval,i=0,mode='home'
  function tone(midi,when,duration,volume){
    for(const [ratio,gain] of [[1,volume],[2,volume*.13],[3,volume*.035]]){
      const wave=ctx.createOscillator(),env=ctx.createGain()
      wave.frequency.value=440*ratio*2**((midi-69)/12)
      wave.connect(env).connect(pan)
      env.gain.setValueAtTime(0,when)
      env.gain.linearRampToValueAtTime(gain,when+.065)
      env.gain.exponentialRampToValueAtTime(.00001,when+duration)
      wave.start(when)
      wave.stop(when+duration)
      wave.onended=()=>{wave.disconnect();env.disconnect()}
    }
  }
  function play(){
    const seq=notes[mode]
    if(!playing||document.hidden||!seq.length)return
    const at=ctx.currentTime+.025
    tone(seq[i%seq.length],at,2.8,.124)
    if(i%4===0)tone(seq[0]-12,at,4,.074)
    i++
  }
  function scene(next){
    mode=next
    i=0
    clearInterval(interval)
    if(playing){
      play()
      interval=setInterval(play,mode==='sleep'?1550:mode==='dinner'?600:900)
    }
  }
  async function toggle(on){
    if(on&&!ctx){
      ctx=new AudioContext()
      master=ctx.createGain()
      master.gain.value=0
      pan=ctx.createStereoPanner()
      room=ctx.createBiquadFilter()
      room.frequency.value=6500
      pan.connect(room).connect(master).connect(ctx.destination)
    }
    if(on)await ctx.resume()
    playing=on
    if(ctx)master.gain.setTargetAtTime(on?(ducked?.18:.58):0,ctx.currentTime,.08)
    scene(mode)
  }
  document.addEventListener('visibilitychange',()=>{
    if(playing)master.gain.setTargetAtTime(document.hidden?0:ducked?.18:.58,ctx.currentTime,.08)
  })
  return {scene,toggle,duck(value){
    ducked=value
    if(playing&&ctx)master.gain.setTargetAtTime(ducked?.18:.58,ctx.currentTime,.08)
  },get playing(){return playing},move(angle,dist){
    if(!playing)return
    pan.pan.setTargetAtTime(.55*Math.sin(angle),ctx.currentTime,.16)
    room.frequency.setTargetAtTime(8000/(1+dist),ctx.currentTime,.3)
  }}
}
