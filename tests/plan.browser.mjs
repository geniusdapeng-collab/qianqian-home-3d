// Run independently of the 3D renderer. All responses are served from the checkout.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { join } from 'node:path'

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
const body = `<!doctype html><html lang="zh">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:,"><link rel="stylesheet" href="editor.css">
<div id="plan" style="max-width:640px;margin:auto"></div>
<script type="module">
  import {mountEditor} from "./editor.js"
  window.profile = {members:'女儿',needs:'阅读',area:120,bedrooms:3}
  window.editor = mountEditor(document.getElementById('plan'),profile,[],(rooms,source)=>{
    window.result = {rooms,source}
  })
</script></html>`

async function exercise(width) {
  const page = await browser.newPage({viewport: {width, height: 810}, hasTouch: width < 500})
  page.setDefaultTimeout(6000)
  page.on('pageerror', err => errors.push(err.message))
  await page.route('**/*', route => {
    const id = route.request().url().replace(/^http:\/\/127\.0\.0\.1\//, '')
    if (id === '') return route.fulfill({body, contentType:'text/html'})
    if (['editor.js', 'editor.css', 'plan.js'].includes(id)) return route.fulfill({path: join('src', id)})
    errors.push('意外的网络请求 ' + id)
    return route.abort()
  })
  await page.goto('http://127.0.0.1/')
  const item = key => page.locator('[data-q=' + key + ']')
  const get = () => page.evaluate(() => window.result)
  const edit = async (key, value) => {
    await item(key).fill(value)
    await item(key).blur()
  }
  const snap = async name => {
    if (process.env.PLAN_SNAPSHOT)
      await page.locator('#plan').screenshot({path:join(process.env.PLAN_SNAPSHOT, 'plan-' + width + '-' + name + '.png')})
  }
  await page.locator('canvas').waitFor()
  assert.equal((await get()).rooms.length, 8)
  assert.equal(await page.evaluate(() => document.body.scrollWidth > innerWidth), false)
  await snap('sample')
  await page.evaluate(() => editor.update({...profile,area:35,bedrooms:1}))
  assert.match(await item('badge').textContent(), /35\.0/)
  await page.evaluate(() => editor.update(profile))
  await edit('name','家<阿青>&')
  assert.equal((await get()).rooms[0].name,'家<阿青>&')
  assert.equal((await get()).source,'drawn')
  await edit('w','10')
  assert.equal((await get()).rooms,null)
  assert.match(await item('status').textContent(), /重叠/)
  await item('undo').click()
  assert.equal((await get()).rooms[0].w,6.4)
  await item('clear').click()
  assert.equal((await get()).rooms,null)
  const { x,y,width:w,height:h } = await page.locator('canvas').boundingBox()
  await page.mouse.move(x + w * .3, y + h * .3)
  await page.mouse.down()
  await page.mouse.move(x + w * .6, y + h * .7,{steps:10})
  await page.mouse.up()
  assert.equal((await get()).rooms.length,1)
  await item('type').selectOption('study')
  assert.equal((await get()).rooms[0].type,'study')
  await item('fit').click()
  assert.match(await item('badge').textContent(), /120\.0/)
  await item('reset').click()
  assert.equal((await get()).source,'generated')
  const upload = page.getByLabel('选择户型图')
  const input = async blank => {
    const bytes = await page.evaluate(empty => {
      const c = document.createElement('canvas')
      c.width = 600
      c.height = 400
      const ctx = c.getContext('2d')
      if (!empty) {
        ctx.lineWidth = 6
        ctx.strokeRect(24, 10, 550, 380)
        ctx.fillRect(310,10,6,380)
        ctx.fillRect(310,210,265,6)
      }
      return c.toDataURL().split(',')[1]
    },blank)
    await upload.setInputFiles({name:'测试平面图.png', mimeType:'image/png', buffer:Buffer.from(bytes,'base64')})
    await item('upload').locator('xpath=self::*[not(@disabled)]').waitFor()
  }
  await input(false)
  const imported = await get()
  assert.equal(imported.source,'image')
  assert.equal(imported.rooms.length,3)
  assert.equal(imported.rooms[0].doors.length,2)
  await snap('image')
  await page.evaluate(() => editor.update({...profile,area:97}))
  assert.deepEqual(await get(),imported)
  await item('fit').click()
  assert.match(await item('badge').textContent(), /97\.0/)
  await input(true)
  assert.equal((await get()).rooms,null)
  assert.match(await item('status').textContent(), /未识别/)
  await item('undo').click()
  assert.equal((await get()).rooms.length,3)
  await upload.setInputFiles({name:'坏图.png', mimeType:'image/png', buffer:Buffer.from('not a png')})
  await page.getByText(/无法读取图片/).waitFor()
  assert.equal((await get()).rooms.length,3)
  await item('clear').click()
  const drag = async (left, right) => {
    await page.mouse.move(x + left, y + h * .3)
    await page.mouse.down()
    await page.mouse.move(x + right, y + h * .7,{steps:10})
    await page.mouse.up()
  }
  await drag(w * .24, w * .5)
  await item('add').click()
  await drag(w * .5 + 3, w * .76)
  const traced = await get()
  assert.equal(traced.rooms.length,2)
  assert.equal(traced.rooms[0].doors[0].side,'E')
  assert.equal(traced.rooms[1].doors[0].side,'W')
  await item('remove').click()
  assert.equal((await get()).rooms.length,1)
  await item('undo').click()
  assert.deepEqual(await get(),traced)
  if (width < 500) {
    await page.touchscreen.tap(x + w * .36, y + h * .5)
    assert.equal(await item('select').inputValue(),'0')
  }
  await page.evaluate(() => editor.destroy())
  assert.equal(await page.locator('canvas').count(),0)
  await page.close()
  console.log(width, '生成、重叠拦截、手绘、导图、缩放、空白及坏图、撤销通过')
}

try {
  for (const width of [1060, 356]) await exercise(width)
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
