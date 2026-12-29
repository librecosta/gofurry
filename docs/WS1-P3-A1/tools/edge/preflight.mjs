// Loopback CORS control. No Worker/service traffic, cookies or reusable credentials.
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'

const { chromium } = createRequire(resolve('apps/web/package.json'))('@playwright/test')
const listen = async server => {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return 'http://127.0.0.1:'+server.address().port
}
const front = createServer((_,res) => res.end('<title>Control</title>'))
const origin = await listen(front)
const counts = {}
const service = createServer((req,res)=>{
  const row = counts[req.url]
  if(!row || req.headers.origin!==origin || !['OPTIONS','POST'].includes(req.method)){
    res.writeHead(403)
    return res.end()
  }
  row[req.method]++
  res.setHeader('Access-Control-Allow-Origin',origin)
  res.setHeader('Cache-Control','private, no-store')
  if(req.method==='OPTIONS'){
    res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type')
    res.setHeader('Access-Control-Allow-Methods','POST')
    if(row.age)res.setHeader('Access-Control-Max-Age',String(row.age))
    res.writeHead(204)
    return res.end()
  }
  if(!req.headers.authorization)res.writeHead(401)
  res.end(String(row.POST))
})
const endpoint = await listen(service)
const browser = await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--no-proxy-server']})
try{
  const page = await browser.newPage()
  await page.goto(origin)
  for(const cache of ['no-store','default']){
    for(const age of [0,60]){
      const path = '/'+cache+'-'+age
      counts[path]={cache,age,OPTIONS:0,POST:0}
      await page.evaluate(async ({cache,url,ids})=>{
        let n=0
        for(const id of ids){
          const res=await fetch(url,{cache,method:'POST',headers:{Authorization:'Bearer '+id},
            redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'})
          if(!res.ok || Number(await res.text())!==++n)throw Error('Missing POST')
        }
      },{cache,url:endpoint+path,ids:Array.from({length:25},()=>randomUUID())})
    }
  }
  const out=JSON.stringify({browser:browser.version(),calls:Object.values(counts)},null,2)
  console.log(out)
  mkdirSync('.local/a1-edge',{recursive:true})
  writeFileSync('.local/a1-edge/preflight-results.json',out+'\n')
}finally{
  await browser.close()
  front.close()
  service.close()
}
