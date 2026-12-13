import {createServer} from './service/server.mjs'
import {randomBytes} from 'node:crypto'
import {execFile} from 'node:child_process'
import {createInterface} from 'node:readline'
import {homedir} from 'node:os'
import {join} from 'node:path'

const random=()=>randomBytes(32).toString('base64url')
const file=process.env.FAMILY_FILE||join(homedir(),'.qianqian-home-3d','family.json')
const server=createServer({token:random(),file,model:null})
function open(){
  const code=random()
  server.renewLaunchCode(code)
  const url='http://127.0.0.1:'+server.address().port+'/#connect='+code
  const [cmd,...args]=process.platform==='darwin'?['open','-a','Google Chrome',url]:
    process.platform==='win32'?['rundll32','url.dll,FileProtocolHandler',url]:['xdg-open',url]
  execFile(cmd,args,{timeout:15000},err=>{
    if(!err)return
    const retry=()=>console.error('无法打开浏览器，请检查默认浏览器或本机 Chrome，按回车重试。')
    if(process.platform!=='darwin')return retry()
    execFile('open',[url],{timeout:15000},fallback=>{if(fallback)retry()})
  })
}
server.on('error',err=>{
  console.error(err.code==='EADDRINUSE'?'端口已被使用，请在原窗口按回车重新打开。':'无法启动家庭服务，请检查本机权限。')
  process.exitCode=1
})
server.listen(Number(process.env.PORT||4188),'127.0.0.1',()=>{
  console.log('千千家庭管家已启动。保持本窗口打开，按回车重新进入，按 Ctrl+C 停止。')
  const cli=createInterface({input:process.stdin,output:process.stdout})
  cli.on('line',open)
  cli.on('SIGINT',()=>{cli.close();server.close()})
  open()
})
