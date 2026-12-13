import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdir} from 'node:fs/promises'
const browser=await chromium.launch({channel:'chrome'})
const url=process.env.SITE||pathToFileURL(resolve('docs/index.html')).href
await mkdir('reports',{recursive:true})
try{
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:width===390?844:900}})
    page.setDefaultTimeout(12000)
    const errors=[]
    page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
    page.on('dialog',d=>d.accept())
    await page.addInitScript(()=>{
      Object.defineProperty(window,'speechSynthesis',{value:undefined})
      Object.defineProperty(window,'SpeechSynthesisUtterance',{value:undefined})
      window.clips=[]
      const original=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(...args){window.clips.push(args);return original.apply(this,args)}
    })
    const click=s=>page.locator(s).first().click(),text=s=>page.textContent(s)
    const snap=async name=>{await page.waitForTimeout(650);await page.screenshot({path:`reports/show-${width}-${name}.png`})}
    await page.goto(url,{timeout:90000})
    await page.waitForSelector('#start',{state:'hidden'})
    await snap('home')
    await click('[data-mode=home]')
    assert.match(await text('#cueTitle'),/介绍/)
    if(await page.evaluate(()=>!!JSON.parse(document.getElementById('voices').textContent).standard[0].src)){
      await page.waitForFunction(()=>window.clips.length>0)
      if(width===1440&&process.env.REAL){
        await page.waitForFunction(()=>window.clips.length>=3,null,{timeout:30000})
        assert.match(await text('#location'),/玄关/)
      }
    }
    await click('[data-step="3"]');await click('#pauseCue');assert.equal(await text('#location'),'客厅')
    await snap('cue')
    await click('#prevCue');assert.match(await text('#location'),/玄关/)
    await click('#nextCue');await click('#stopCue')
    await click('#voice');await click('[data-speech=test]');await click('#dismiss')
    await click('#library');await snap('library');await click('[value=save]')
    await click('#nextCue');assert.equal(await text('#location'),'餐厅');assert.match(await text('#cueDetail'),/40%/)
    await click('#nextCue');assert.equal(await text('#location'),'客厅');assert.equal(await text('#temp'),'25°C')
    await click('#nextCue');await click('#quote');await snap('quote');assert.match(await text('.qq-grand'),/¥/)
    await click('#dismiss');await click('#library');await click('[data-villa="5"]');await click('[data-step="4"]')
    assert.equal(await text('#location'),'儿童房');assert.match(await text('#service'),/2 层/);await snap('floor')
    await click('#stopCue');await click('#quote');assert.match(await text('.qq-grand'),/215,640.70/);await click('#dismiss')
    await click('#returnPlan');await click('#design');await click('#openStudio')
    const frame=page.frameLocator('#studioFrame');await frame.locator('#nav button').first().waitFor()
    await frame.locator('#nav button').nth(3).click();await snap('studio')
    await frame.locator('#visit3d').click();await page.waitForSelector('#cue')
    await click('#nextCue');await snap('bridge');await click('#stopCue');await click('#library')
    const download=page.waitForEvent('download');await click('#export3d')
    const dest=resolve('reports/preview-'+width+'.html');await (await download).saveAs(dest)
    const shared=await browser.newPage({offline:true})
    await shared.goto(pathToFileURL(dest).href)
    assert.equal(await shared.locator('#studio-data,#design,#quote,#export3d').count(),0)
    await shared.locator('[data-index]').first().click();await shared.waitForSelector('#cue')
    assert.match(await shared.textContent('#cueSound'),/神经配音/)
    await shared.close();await click('#dismiss');await click('#quote')
    await frame.locator('#quote').waitFor();await click('#studioExit')
    assert.equal(await page.locator('#design').isVisible(),true)
    assert.deepEqual(errors,[])
    console.log(width,'OK',await page.evaluate(()=>window.clips.length),'clips')
    await page.close()
  }
}finally{await browser.close()}
