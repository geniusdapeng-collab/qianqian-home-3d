import './quote.css'
import { mountQuote } from './quote-core.mjs'
import { quoteProject, gear, systems } from './quote-model.mjs'

export { quoteProject, gear, systems }

export function openQuote(project, container, save) {
  if (typeof save !== 'function') throw new Error('报价需要可保存的门店档案')
  project.quote ||= {}
  const node = document.createElement('div')
  const notice = document.createElement('div')
  notice.className = 'qq-save-state'
  notice.setAttribute('role','status')
  const details = document.createElement('details')
  container.replaceChildren(details, notice, node)
  const arrayPlan = Array.isArray(project.rooms)
  details.hidden = !arrayPlan
  const display = (text, failed = false) => {
    notice.textContent = text
    notice.toggleAttribute('data-error', failed)
  }
  function changed(text) {
    try {
      if (save(project) === false) throw new Error('请检查本机存储')
      display(text || '草稿已保存到本机')
    } catch (error) {
      display('本次修改仅在内存中，未保存。' + error.message, true)
    }
  }
  function mount() {
    const model = quoteProject(project)
    mountQuote(node, model, { gear, systems, changed, toast:message => display(message, true) })
    return model
  }
  if (arrayPlan) {
    details.innerHTML = `<summary>核对空间设备与数量</summary>
      <p>按户型估算，筒射灯按每 5 ㎡ 一盏向上取整，布帘按窗面数计算。共用主机和网关各列一次。请按现场条件修订，数量为零即移除。核价不改变演示效果。</p>
      <div class="qq-quantities"><select aria-label="核量房间"></select>
      <select aria-label="核量设备"></select><input aria-label="设备数量" type="number" min="0" max="9999" step="1">
      <button type="button">更新数量</button></div>`
    const [area, product] = details.querySelectorAll('select')
    const qty = details.querySelector('input')
    for (const r of project.rooms) area.add(new Option(r.name, r.id))
    function refreshProducts() {
      product.replaceChildren()
      const current = quoteProject(project).rooms[area.value]
      for (const [key,[name,unit]] of Object.entries(gear)) {
        if (['host','hub'].includes(key)) continue
        product.add(new Option(name + ' · ' + (current.items[key] || 0) + unit, key))
      }
      product.onchange()
    }
    product.onchange = () => {
      qty.value = quoteProject(project).rooms[area.value].items[product.value] || 0
    }
    area.onchange = refreshProducts
    details.querySelector('button').onclick = () => {
      const n = qty.valueAsNumber
      if (!(Number.isInteger(n) && n >= 0 && n <= 9999)) {
        display('请输入 0 到 9999 之间的整数', true)
        return
      }
      const k = product.value
      const counts = project.quote.counts ||= {}
      const row = counts[area.value] ||= {}
      row[k] = n
      mount()
      refreshProducts()
      product.value = k
      product.onchange()
      changed('数量已更新，原报价版本保持不变')
    }
    refreshProducts()
  }
  display('报价会保留客户称呼和房名。导出前请核对授权。')
  mount()
  return () => { details.remove(); notice.remove(); node.remove() }
}
