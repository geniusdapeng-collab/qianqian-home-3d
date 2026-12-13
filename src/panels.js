import {portrait} from './faces.js'
import {icon,esc} from './icons.js'
import {preferences,demo} from './life.js'
import {agents,monthlySummary} from './family.js'
import * as store from './projects.js'
import {mountEditor} from './editor.js'

const time=ms=>new Date(ms).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
const styles={oak:'自然原木',cream:'奶油暖白',walnut:'深胡桃木'}
const option=(k,v,current)=>`<option value="${k}" ${k===current?'selected':''}>${v}</option>`
export function designer({$,panel,bind,home,safe,notify,remote,openHouse,afterCreate}){
  if(remote){
    panel('常驻家庭',`<p>已连接 ${esc(home.profile.name)} 的家庭服务。此处的操作保存在独立服务中。请在千千管家中断开连接后再定制其他方案。</p>`)
    return
  }
  const p=home.profile
  panel('定制我的家',`
  <div class="row" id="files"><button id="new">＋ 新建家庭</button><button id="switch" ${afterCreate?'hidden':''}>${icon('switch')}本机方案</button><button id="export" ${afterCreate?'hidden':''}>导出当前体验</button></div>
  <p>${afterCreate?'启用后资料仅保存到家庭服务，不加入本机方案。':'档案保存在当前浏览器。用昵称代替真实姓名，公共电脑上体验完请移除档案。'}</p>
  <form id="profile" autocomplete="off">
    <div class="grid"><label>怎么称呼你<input required name="name" maxlength="20" placeholder="例如 林女士" value="${esc(p.name)}"></label>
    <label>家庭成员<input name="members" maxlength="120" placeholder="夫妻、女儿和奶奶" value="${esc(p.members)}"></label></div>
    <label>你希望家为你做什么？<textarea name="needs" maxlength="600" rows="2" placeholder="经常加班晚归，孩子睡了要安静。奶奶夜里会起床。">${esc(p.needs)}</textarea></label>
    <div class="grid triple"><label>面积（㎡）<input type="number" name="area" min="35" max="400" step="0.1" required value="${esc(p.area)}"></label>
    <label>居室数（含书房）<select name="bedrooms">${[1,2,3,4].map(v=>option(v,v+' 室',p.bedrooms)).join('')}</select></label>
    <label>软装风格<select name="style">${Object.entries(styles).map(([k,v])=>option(k,v,p.style)).join('')}</select></label></div>
  </form>
  <div id="matched"></div>
  <h3>户型与房间</h3>
  <div id="editor"></div>
  <div class="commit"><small id="saveHint">${afterCreate?'下一步核对后再启用。':'每次生成独立保存，不带入旧的家庭事务。'}</small><button form="profile" class="primary" id="create">${icon('star')}生成我的未来家</button></div>`,true)
  let rooms,source
  const form=$('profile')
  const read=()=>{
    const fields=Object.fromEntries(new FormData(form))
    return {...fields,name:fields.name.trim(),bedrooms:+fields.bedrooms,area:+fields.area}
  }
  let editor,submitting=false
  function markEdited(){
    $('export').disabled=true
    if(!afterCreate)$('saveHint').textContent='请先生成，再从定制面板导出新方案。'
  }
  function mount(profile,initial){
    editor?.destroy()
    const original=JSON.stringify(initial)
    editor=mountEditor($('editor'),profile,initial,(next,origin)=>{
      rooms=next
      source=origin
      $('create').disabled=!rooms||submitting
      if(!initial||!rooms||origin!==home.source||original!==JSON.stringify(rooms))markEdited()
    })
  }
  mount({...p,planSource:home.source},home.rooms)
  function matched(){
    const {quiet,late,child,elder,green,temp}=preferences(read())
    $('matched').textContent=['回家 '+temp+'℃',quiet&&'保持静音',late&&'低亮晚归',child&&'亲子共读',elder&&'夜间引导',green&&'空闲区省电'].filter(Boolean).join('　·　')
  }
  matched()
  form.oninput=()=>{markEdited();editor.update(read());matched()}
  form.onsubmit=safe(async e=>{
    e.preventDefault()
    if(submitting)return
    const profile=read()
    if(!profile.name)throw Error('请填写称呼')
    if(!rooms)throw Error('请先校准户型')
    const next=store.make(profile,rooms,source)
    submitting=true
    $('create').disabled=true
    $('sheet').inert=true
    $('create').textContent='正在生成…'
    await new Promise(resolve=>setTimeout(resolve,60))
    $('sheet').inert=false
    if(!form.isConnected)return
    try{
      if(afterCreate)return afterCreate(next)
      let warning=''
      try{store.save(next)}catch(e){warning='暂未保存 · '+e.message}
      openHouse(next)
      notify(warning||'新家已生成。点千千管家，看看为家人准备的安排。')
    }finally{
      submitting=false
      if($('create')){$('create').disabled=false;$('create').textContent='生成我的未来家'}
    }
  })
  bind('new',()=>{
    const blank={...demo,name:'',members:'',needs:''}
    for(const field of form.elements)field.value=blank[field.name]
    mount(blank)
    matched()
    form.elements.name.focus()
  })
  bind('switch',()=>{
    const list=store.projects()
    panel('本机方案',`<p>浏览器本地存储，清除站点数据会一并移除。</p>
      <button id="sample">打开示范住宅</button>
      ${list.length?list.map(it=>`<article><h3>${esc(it.name)} · ${esc(it.area)} ㎡</h3><p>${time(it.at)}</p><div class="row"><button class="primary" data-load="${esc(it.id)}">打开</button><button data-delete="${esc(it.id)}">移除</button></div></article>`).join(''):'<p>没有已保存的方案。生成新家后会出现在这里。</p>'}`)
    bind('sample',()=>openHouse(store.make(demo)))
    document.querySelectorAll('[data-load]').forEach(el=>el.onclick=safe(()=>openHouse(store.load(el.dataset.load))))
    document.querySelectorAll('[data-delete]').forEach(el=>el.onclick=safe(()=>{
      const id=el.dataset.delete
      if(!confirm('永久移除此方案及其在本浏览器的任务与账本？'))return
      store.remove(id)
      el.closest('article').remove()
      if(home.id===id){store.select({id:''});openHouse(store.make(demo))}
    }))
  })
  bind('export',()=>{
    if($('export').disabled)return
    if(confirm('导出「'+home.profile.name+'」已生成的 3D 体验。将保留户型、房间名称、软装及体验偏好，移除称呼、访谈原文、家庭任务及账本。请核对房间名称和图纸授权。'))store.customer(home)
  })
  return ()=>editor.destroy()
}

const examples=['陪家人吃晚饭','明天 17:30 提醒爸爸接孩子','亲子阅读','记一笔买菜 68 元','客厅灯调到40%','离家前检查门窗','20 分钟后提醒我走走','本月预算 3000 元','看看分工']
const byId=id=>agents.find(a=>a.id===id)||agents[0]
const badges={pending:'待确认',accepted:'进行中',declined:'已取消',done:'已完成'}
const agentLabel=id=>`<small class="agentLabel">${portrait(agents.indexOf(byId(id)))}${byId(id).name} · ${byId(id).role}</small>`
export function assistant({$,home,remote,offline,panel,send,safe,bind,notify,preview,actionRoom,connect,disconnect,controls,room}){
  panel('千千管家',`<div class="intro">${portrait(0)}<div><b>今天，有什么想一起做的？</b><p>${remote?(offline?'连接中断':'已连接常驻服务'):'本地运行 · 页面打开时提醒'} · 规则协作</p></div></div>
  <form id="talk"><textarea rows="2" id="wish" required maxlength="500" placeholder="交给千千，例如 明天 17:30 提醒爸爸接孩子" aria-label="交办家庭事务"></textarea><button class="primary" aria-label="发送">${icon('send')}</button></form>
  <div class="quick"><button data-ask="8">看分工</button><button data-ask="1">接孩子</button><button data-ask="2">亲子共读</button><button data-ask="3">记一笔</button><button data-ask="4">调灯光</button></div>
  <div id="reply" aria-live="polite"></div>
  <button hidden id="updates">有新动态 · 点击刷新</button>
  <nav class="tabs">${['家庭待办','管家团队','账本','动态'].map((n,i)=>`<button data-tab="${i}">${n}</button>`).join('')}</nav>
  <div id="inbox"></div>
  <details><summary>家庭服务与隐私</summary>
    <p>体验中只会改变屏幕里的家。提醒以北京时间为准，留在家庭动态中，不会给家人发消息。</p>
    ${remote?`<button id="unplug">断开连接</button>
      <p>可选模型须由服务方另行配置。点击下方按钮仅发送输入框里的本次问题，模型答复供参考，不能操作设备。</p>
      <button id="askModel">单次发送给配置的模型</button>`:store.hosted?`<label>同源家庭令牌<input id="secret" type="password" autocomplete="off"></label><button id="plug">连接家庭服务</button>`:
    '<p>此版本不上传家庭资料。需要在关闭网页后继续计时，请从自托管或本机家庭服务打开。</p>'}
  </details>`)
  let tab=0,busy=false
  function taskCard(task){
    const pending=task.status==='pending'
    const r=actionRoom(task)
    const lock=task.action?.roomType&&(!r||(task.action.curtain!=null&&!r.windows.length))
    return `<article data-task="${esc(task.id)}"><div class="between">${agentLabel(task.agent)}<small>${task.daily&&task.status==='accepted'?'每日 · ':task.remindedAt?'提醒已到 · ':''}${badges[task.status]}</small></div>
      <h3>${esc(task.title)}</h3><p>${esc(task.detail)}</p>
      ${task.owner?`<p>接手人 · ${esc(task.owner)}</p>`:''}
      ${lock?'<p>没有匹配的房间或外窗，暂时无法试演。</p>':r?'<p>试演房间 · '+esc(r.name)+'</p>':''}
      <div class="row">${pending&&!task.bill?'<input aria-label="接手人" placeholder="谁来做（可选）" maxlength="20" class="owner">':''}
      <button data-do="decline">${pending?'婉拒':'取消'}</button>
      ${pending?`<button data-do="accept" class="primary" ${lock?'disabled':''}>${task.bill?(task.bill.budget?'确认预算':'确认入账'):task.action?'接手并试演':'确认接手'}</button>`:'<button data-do="done" class="primary">标记完成</button>'}</div>
      ${pending?'':'<details><summary>更换接手人</summary><div class="row"><input aria-label="新的接手人" class="owner" maxlength="20" placeholder="商量好后填写昵称"><button data-do="reassign">确认交接</button></div></details>'}</article>`
  }
  function render(){
    const s=home.family
    $('updates').hidden=true
    $('reply').innerHTML=agentLabel(s.log[0].agent)+'<div>'+esc(s.log[0].text)+'</div>'
    document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.tab===tab))
    const inbox=$('inbox')
    const tasks=s.tasks.filter(t=>['pending','accepted'].includes(t.status))
    if(tab===0)inbox.innerHTML=tasks.map(taskCard).join('')||'<p>没有待处理的安排。把想做的事告诉千千吧。</p>'
    if(tab===1)inbox.innerHTML=`<p>千千把事情分给合适的伙伴。点一位伙伴，试试交办。</p>
      <div class="team">${agents.map(({name,role},i)=>`<button data-ask="${i}">${portrait(i)}<span>${name}<small>${role}</small></span></button>`).join('')}</div>
      <button id="sensor">模拟${esc(room.name)}传感信号</button>`
    if(tab===2)inbox.innerHTML=`<article><h3>本月生活预算</h3><p>${monthlySummary(s)}</p>
      <div class="row"><button data-ask="3">记支出</button><button data-ask="7">设月预算</button></div></article>
      ${s.ledger.length?s.ledger.map(e=>`<div class="event"><small>${time(e.at)}</small><div class="between">${esc(e.label)}<b>¥${e.amount.toFixed(2)}</b></div></div>`).join(''):'<p>还没有确认的支出。</p>'}`
    if(tab===3)inbox.innerHTML=s.log.map(e=>`<div class="event"><div class="between">${agentLabel(e.agent)}<small>${time(e.at)}</small></div>${esc(e.text)}</div>`).join('')
    bind('sensor',()=>controls())
  }
  async function submit(event){
    if(busy)return
    const form=$('talk')
    busy=true
    form.setAttribute('aria-busy','true')
    form.querySelector('button').disabled=true
    try{
      if(!await send(event)||!form.isConnected)return
      if(event.text)$('wish').value=''
      tab=0
      render()
      const task=home.family.tasks.find(t=>t.id===event.id)
      if(event.type==='accept'&&task?.action)preview(task)
      else if(event.text)$('sheet').scrollTop=0
    }finally{
      busy=false
      form.removeAttribute('aria-busy')
      form.querySelector('button').disabled=false
    }
  }
  $('talk').onsubmit=safe(async e=>{
    e.preventDefault()
    const text=$('wish').value.trim()
    if(!text)throw Error('请写下要交办的事')
    await submit({type:'say',text})
  })
  $('wish').onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();$('talk').requestSubmit()}
  }
  const handle=safe(async e=>{
    const b=e.target.closest('button')
    if(!b||!$('wish')||busy)return
    if(b.dataset.tab){tab=+b.dataset.tab;render()}
    if(b.dataset.ask){
      $('wish').value=examples[b.dataset.ask]
      $('wish').focus()
      $('sheet').scrollTop=0
    }
    if(b.dataset.do){
      const card=b.closest('article')
      await submit({type:b.dataset.do,id:card.dataset.task,owner:card.querySelector('input')?.value})
    }
  })
  $('sheet').addEventListener('click',handle)
  bind('updates',render)
  bind('unplug',disconnect)
  bind('plug',()=>connect({token:$('secret').value.trim()}))
  bind('askModel',()=>{
    const text=$('wish').value.trim()
    if(!text)throw Error('请先填写问题')
    if(confirm('把以下内容发给服务端配置的模型，可能产生模型使用费。请勿包含隐私。\n'+text))return submit({type:'advice',text})
  })
  render()
  return ()=>$('sheet').removeEventListener('click',handle)
}
