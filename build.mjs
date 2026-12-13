import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {build as buildStudio} from './studio/scripts/build.mjs'
const read=path=>readFile(path,'utf8')
const [template,styles,editor,license,mit,bridge,css,standard]=await Promise.all(
  ['src/index.html','src/style.css','src/editor.css','node_modules/three/LICENSE','studio/LICENSE','studio/handoff.js','studio/handoff.css','src/scripts.json'].map(read))
const bank={}
for(const name of ['voice','express','standard','flex']){
  const source=name==='standard'?Object.values(JSON.parse(standard)).map(([,a,b,...steps])=>({lines:[a,b,...steps.map(s=>s[2])]})):JSON.parse(await read(name==='flex'?'src/flex.json':`studio/player/${name}.json`))
  bank[name]=JSON.parse(await read(`voices/${name}.json`))
  if(bank[name].length!==source.length||bank[name].some(({lines,src,times,duration},i)=>
    JSON.stringify(lines)!==JSON.stringify(source[i].lines)||!/^data:audio\/mpeg;base64,[a-zA-Z0-9+/]+=*$/.test(src)||
    times.length!==lines.length||times[0]!==0||times.some((t,j)=>!Number.isFinite(t)||(j&&t<=times[j-1]))||!(duration>times.at(-1))))throw Error('配音与脚本不符 '+name)
}
const studio=buildStudio().replace("indexedDB.open('qq-home-1'", "indexedDB.open('qq-studio-3d-1'")
  .replace('</style></head>',()=>css+'</style></head>')
  .replace('</script></body></html>',()=>`\n${bridge}\n</script></body></html>`)
if(!studio.includes(bridge)||!studio.includes('qq-studio-3d-1'))throw Error('工作台接口未加载')
const result=await build({entryPoints:['src/app.js'],outfile:'app.js',write:false,bundle:true,minify:true,
  format:'iife',platform:'browser',target:'es2022',charset:'utf8',legalComments:'inline'})
const script=result.outputFiles.find(f=>f.path.endsWith('.js')).text
const extra=result.outputFiles.find(f=>f.path.endsWith('.css')).text
const page=template.replace('<!--style-->',()=>'<style>'+styles+'\n'+editor+'\n'+extra+'</style>')
  .replace('<!--app-->',()=>`<script type="text/plain" id="third-party">${license}\n${mit}</script>
<script type="application/json" id="voices">${JSON.stringify(bank).replaceAll('<','\\u003c')}</script>
<script type="text/plain" id="studio-data">${Buffer.from(studio).toString('base64')}</script>
<script id="app-script">${script}</script>`)
if(page.includes('<!--app-->')||!page.includes(script)||!page.includes(styles))throw Error('打包失败')
const out='docs/index.html'
await writeFile(out,page)
console.log(out,Buffer.byteLength(page),createHash('sha256').update(page).digest('hex'))
