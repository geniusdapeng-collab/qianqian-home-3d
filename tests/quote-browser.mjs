import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {chromium} from 'playwright'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {generate} from '../src/plan.js'
import {demo} from '../src/life.js'
const result = await build({entryPoints:['src/quote.js'],bundle:true,outfile:'test.js',globalName:'Q',write:false})
const browser=await chromium.launch({channel:'chrome'})
try {
  for(const width of [1280,390,320]) {
    const page=await browser.newPage({viewport:{width,height:900}})
    page.setDefaultTimeout(5000)
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    await page.setContent('<dialog class="wide" open><div id="sheet"></div></dialog>')
    await page.addStyleTag({content:await readFile('src/style.css','utf8')+result.outputFiles.find(f=>f.path.endsWith('.css')).text})
    await page.addScriptTag({content:result.outputFiles.find(f=>f.path.endsWith('.js')).text})
    await page.evaluate(project=>{
      window.project=project
      window.openPanel=()=>Q.openQuote(project,document.getElementById('sheet'),p=>window.saved=structuredClone(p))
      openPanel()
    },{profile:demo,rooms:generate(demo),demo:true})
    const find=s=>page.locator(s)
    const note=await find('.qq-grand strong').textContent()
    assert.match(note,/¥/)
    const check=async(name)=>{
      assert.equal(await find('#sheet').evaluate(n=>n.scrollWidth<=n.clientWidth),true)
      if(process.env.PLAN_SNAPSHOT)await page.screenshot({path:join(process.env.PLAN_SNAPSHOT,'quote-'+width+'-'+name+'.png')})
    }
    await check('initial')
    await find('details:first-child > summary').first().click()
    await page.getByLabel('核量设备').selectOption('spot')
    await page.getByLabel('设备数量').fill('12')
    await page.getByText('更新数量').click()
    assert.equal(await page.evaluate(()=>saved.quote.counts.living.spot),12)
    await find('[data-qaction=public]').click()
    assert.notEqual(await find('.qq-grand strong').textContent(),note)
    await find('[data-tab=price]').click()
    await find('[data-qfield="prices.spot.unitPrice"]').fill('100.50')
    await check('price')
    await find('[data-tab=fees]').click()
    await find('[data-qfield=discount]').fill('-1')
    assert.equal(await find('[data-qaction=save]').isDisabled(),true)
    await find('[data-qfield=discount]').fill('0')
    await find('[data-qaction=save]').click()
    await find('form [type=submit]').click()
    assert.equal(await page.evaluate(()=>saved.quote.events[0].kind),'accept')
    await page.evaluate(()=>openPanel())
    await find('[data-tab=history]').click()
    await check('history')
    const file=page.waitForEvent('download')
    await find('.qq-main [data-qaction=csv]').click()
    const csv=await readFile(await (await file).path(),'utf8')
    assert.match(csv,/100\.50/)
    assert.deepEqual(errors,[])
    await page.close()
    console.log('Quote OK',width)
  }
} finally {await browser.close()}
