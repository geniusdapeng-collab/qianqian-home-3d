import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'

const result=await build({
  entryPoints:['src/app.js'],write:false,bundle:true,minify:true,format:'iife',
  platform:'browser',target:'es2022',charset:'utf8',legalComments:'inline'
})
const read=path=>readFile(path,'utf8')
const [template,styles,editor,license]=await Promise.all(
  ['src/index.html','src/style.css','src/editor.css','node_modules/three/LICENSE'].map(read))
const script=result.outputFiles[0].text
const page=template.replace('<!--style-->',()=>'<style>'+styles+'\n'+editor+'</style>')
  .replace('<!--app-->',()=>'<script type="text/plain" id="third-party">'+license+'</script>\n<script id="app-script">'+script+'</script>')
if(page.includes('<!--app-->') || !page.includes(script) || !page.includes(styles))throw Error('打包失败')
await writeFile('docs/index.html',page)
console.log('docs/index.html',Buffer.byteLength(page),createHash('sha256').update(page).digest('hex'))
