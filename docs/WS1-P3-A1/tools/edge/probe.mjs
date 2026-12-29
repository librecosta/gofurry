// Run from GoFurry root after check:edge and images.py. All network targets are new loopback listeners.
import assert from 'node:assert/strict'
import { createHash, createHmac, createCipheriv, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync, readdirSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'

const app = resolve('apps/workspace')
const edge = resolve('services/edge')
const temp = resolve('.local/a1-edge')
const { build } = createRequire(join(app,'package.json'))('vite')
const { Miniflare } = createRequire(join(edge,'package.json'))('miniflare')
const { chromium } = createRequire(resolve('apps/web/package.json'))('@playwright/test')
const { samples, ...generator } = JSON.parse(readFileSync(join(temp, 'input/samples.json')))
const script = mkdtempSync(join(temp, 'lab-'))
const out = join(script,'public')
const entry = join(script,'entry.mjs')
const entryModule = join(app,'src/features/gallery/uploads/process-file.ts').replaceAll('\\','/')
const media = resolve('apps/web/src/main/shared/access.ts').replaceAll('\\','/')
writeFileSync(entry, `import {processFile} from ${JSON.stringify(entryModule)}
import {media} from ${JSON.stringify(media)}
window.processFile=processFile;window.media=media`)
await build({root:app,configFile:false,publicDir:false,logLevel:'error',build:{
  outDir:out,assetsInlineLimit:0,target:'chrome90',
  rollupOptions:{input:entry,output:{entryFileNames:'entry.js'}}
}})
const files = new Map([['/entry.js',join(out,'entry.js')]])
for(const f of readdirSync(join(out,'assets')))files.set('/assets/'+f,join(out,'assets',f))
for(const f of samples){
  if(!/^[\w-]+\.(jpg|png|webp|avif|heic|gif|bmp)$/.test(f))throw Error('Unexpected input')
  files.set('/sample/'+f,join(temp,'input',f))
}
async function start(server){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return 'http://127.0.0.1:'+server.address().port
}
const run={generator, samples:[], operations:{}, rejected:[]}
const front=createServer((req,res)=>{
  if(req.url==='/'){
    res.setHeader('Content-Type','text/html')
    return res.end('<script type="module" src="/entry.js"></script>')
  }
  if(!files.has(req.url)){res.writeHead(404); return res.end()}
  res.setHeader('Content-Type',req.url.endsWith('js')?'text/javascript':'application/octet-stream')
  res.end(readFileSync(files.get(req.url)))
})
const origin=await start(front)
const secret=randomBytes(32)
const sharedKey=createHash('sha256').update('gofurry-share-v1:').update(secret).digest()
const wasm=readdirSync(join(edge,'dist')).find(f=>f.endsWith('.wasm'))
const runtime=new Miniflare({cf:false,workers:[{config:{
  name:'gallery-local-audit',compatibilityDate:'2026-12-16',
  manifest:{mainModule:'count.mjs',modules:{
    'count.mjs':{type:'esm',contents:`
      import worker from './dist/index.js'
      export default { async fetch(req,env){
        const counts={},GALLERY={}
        for(const method of ['head','put','get','list','delete']){
          GALLERY[method]=(...args)=>{
            counts[method]=(counts[method]||0)+1
            return env.GALLERY[method](...args)
          }
        }
        let result=await worker.fetch(req,{...env,GALLERY})
        result.headers.set('X-Audit',JSON.stringify(counts))
        return result
      }}`},
    'dist/index.js':{type:'esm',contents:readFileSync(join(edge,'dist/index.js'),'utf8')},
    ['dist/'+wasm]:{type:'wasm',contents:readFileSync(join(edge,'dist',wasm))}
  }},
  env:{ENVIRONMENT:{type:'text',value:'development'},GALLERY_SIGNING_KEY:{type:'text',value:secret.toString('base64url')},
    ALLOWED_ORIGINS:{type:'text',value:origin},GALLERY:{type:'r2',name:'memory-only'}}
}}]})
let tally
const gateway=createServer(async(req,res)=>{
 try{
  const t=tally,parts=[]
  for await (const chunk of req)parts.push(chunk)
  const body=Buffer.concat(parts)
  const request={method:req.method,headers:req.headers,body:body.length?body:undefined}
  const then=performance.now()
  const response=await runtime.dispatchFetch('http://127.0.0.1'+req.url,request)
  t.calls++
  t[req.method]=(t[req.method]||0)+1
  t.inbound+=body.length
  const counts=JSON.parse(response.headers.get('X-Audit'))
  for(const [key,v] of Object.entries(counts))t.r2[key]+=v
  const data=Buffer.from(await response.arrayBuffer())
  t.outbound+=data.length
  t.service.push(performance.now()-then)
  if(response.status>=400)t.errors++
  const headers=Object.fromEntries(response.headers)
  delete headers['x-audit']
  res.writeHead(response.status,headers)
  res.end(data)
 }catch(e){
  console.error('loopback adapter',e.name)
  res.writeHead(500);res.end()
 }
})
const address=await start(gateway)
const browser=await chromium.launch({headless:true,channel:'msedge',args:['--disable-background-networking','--no-proxy-server']})
const page=await browser.newPage()
const variants=['original','thumbnail','preview']
const uuid=i=>'018fff00-0000-7000-8000-'+String(i).padStart(12,'0')
const extension=m=>m==='image/jpeg'?'jpg':m.split('/')[1]
const signer=fields=>{
 const data=fields.join('.')
 return data+'.'+createHmac('sha256',secret).update(data).digest('base64url')
}
const stamp=()=>Math.floor(Date.now()/1000)-2
const items=[]
const manifests=[]
let sequence=3000
const metric=name=>tally=run.operations[name]={calls:0,inbound:0,outbound:0,errors:0,r2:{get:0,head:0,list:0,put:0,delete:0},service:[]}
const interval=async(label,fn)=>{
 const t=metric(label)
 const then=performance.now(),before=process.cpuUsage()
 const result=await fn()
 const cpu=process.cpuUsage(before)
 t.wallMs=Math.round(performance.now()-then)
 t.nodeCpuMs=Math.round((cpu.user+cpu.system)/1000)
 t.service.sort((a,b)=>a-b)
 if(t.service.length>=10){
  t.workerWallP50Ms=+t.service[Math.ceil(.5*t.calls)-1].toFixed(2)
  if(t.service.length>=40)t.workerWallP95Ms=+t.service[Math.ceil(.95*t.calls)-1].toFixed(2)
 }
 delete t.service
 return result
}
const prepare=async(name,saved=false)=>page.evaluate(async({name,saved})=>{
 const file=new File([saved?window.saveBlob:await (await fetch('/sample/'+name)).blob()],name)
 const now=performance.now()
 try{
  window.prepared=await window.processFile(file,new AbortController().signal)
  return {metadata:Object.fromEntries(Object.entries(window.prepared).map(([k,v])=>[k,v.meta])),ms:Math.round(performance.now()-now)}
 }catch(e){return {error:e.message}}
},{name,saved})
function entryFor(metadata,owner,id){
 const uploadID=uuid(sequence++)
 const result={}
 for(const variant of variants){
  const m=metadata[variant],path=['gallery',owner,id,variant+'.'+extension(m.mime)].join('/')
  const now=stamp(), encoded=Buffer.from(path).toString('base64url')
  const token=signer(['v1','gallery-upload','development',uploadID,id,owner,variant,encoded,m.mime,m.bytes,m.width,m.height,m.sha256,now,now+900,...(m.animation?[[m.animation.frames,m.animation.duration_ms,m.animation.loops].join(',')]:[])])
  result[variant]={...m,owner,id,path,variant,encoded,token}
 }
 return result
}
async function upload(record,which=variants){
 return page.evaluate(async({which,address,tokens})=>{
  const states=[]
  for(const v of which){
   const {blob,meta}=window.prepared[v]
   const status=await new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest()
    xhr.open('PUT',address+'/v1/uploads/gallery')
    xhr.setRequestHeader('Authorization','Bearer '+tokens[v])
    xhr.setRequestHeader('Content-Type',meta.mime)
    xhr.timeout=30000
    xhr.upload.onprogress=()=>{}
    xhr.onloadend=()=>resolve(xhr.status)
    xhr.send(blob)
   })
   states.push(status)
   if(status!==200)break
  }
  return states
 },{which,address,tokens:Object.fromEntries(which.map(k=>[k,record[k].token]))})
}
function privateURL(m,nonce){
 const now=stamp()
 const token=signer(['v1','gallery-read','development',m.owner,m.id,m.variant,'inline',m.encoded,m.mime,m.bytes,m.sha256,'-',now,now+(m.variant==='original'?300:600),nonce.repeat(26)])
 return address+'/v1/gallery/'+m.id+'/'+m.variant+'?token='+token
}
async function pictures(urls){
 return page.evaluate(async urls=>{
  for(let i=0;i<urls.length;i+=4)await Promise.all(urls.slice(i,i+4).map(async url=>{
    const image=new Image();image.referrerPolicy='no-referrer';image.src=url;await image.decode()
  }))
 },urls)
}
function shareGrant(m,action,strip){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',sharedKey,iv)
 const payload={action,strip,hash:m.sha256,until:stamp()+90,key:m.path,mime:m.mime,bytes:m.bytes,width:m.width,height:m.height,variant:m.variant,link:uuid(30001),item:uuid(30002),pinned:m.id,revision:1}
 return Buffer.concat([iv,cipher.update(JSON.stringify(payload)),cipher.final(),cipher.getAuthTag()]).toString('base64url')
}
async function shared(list,action='thumbnail',strip=true){
 return page.evaluate(async({endpoint,grants,action})=>{
  let bytes=0
  for(let i=0;i<grants.length;i+=4)await Promise.all(grants.slice(i,i+4).map(async grant=>{
   const r=await window.media({endpoint},grant)
   bytes+=r.blob.size
   if(action==='save'){if(!r.receipt)throw Error('missing receipt');window.saveBlob=r.blob}
  }))
  return bytes
 },{endpoint:address+'/v1/shared',grants:list.map(m=>shareGrant(m,action,strip)),action})
}
const stats=rows=>{
 const sum=k=>rows.reduce((n,r)=>n+r[k],0)
 const original=sum('original'),thumbnail=sum('thumbnail'),preview=sum('preview')
 return {count:rows.length,original,thumbnail,preview,total:original+thumbnail+preview,
  ratio:+((original+thumbnail+preview)/original).toFixed(4),duplicateDerivatives:rows.filter(r=>r.identical).length}
}
try{
 run.browser='Edge '+browser.version()
 run.node=process.version
 await page.goto(origin)
 await page.waitForFunction(()=>typeof window.processFile==='function')
 const bucket=await runtime.getR2Bucket('GALLERY')
 const inventory=async()=>{
  const {objects,truncated}=await bucket.list()
  assert.equal(truncated,false)
  return {count:objects.length,bytes:objects.reduce((n,o)=>n+o.size,0)}
 }
 assert.equal((await inventory()).count,0)
 for(const [group,files] of [['small100',samples.slice(0,100)],['others',samples.slice(100)]]){
  await interval('upload-'+group,async()=>{
   for(const name of files){
    const {metadata,ms,error}=await prepare(name)
    if(error){run.rejected.push({name,error});continue}
    const record=entryFor(metadata,uuid(1000),uuid(1+items.length))
    const statuses=await upload(record)
    if(statuses.some(s=>s!==200)){run.rejected.push({name,statuses});continue}
    const {mime,width,height}=metadata.original
    const row={name,mime,width,height,prepareMs:ms}
    for(const v of variants)row[v]=metadata[v].bytes
    row.identical=metadata.thumbnail.sha256===metadata.preview.sha256
    row.physical=row.original+row.thumbnail+row.preview
    manifests.push({original_filename:name,...metadata})
    run.samples.push(row)
    items.push({...record,name})
   }
  })
  run['inventory-'+group]=await inventory()
  console.log(group,run['inventory-'+group],run.rejected)
 }
 writeFileSync(join(temp,'manifests.json'),JSON.stringify(manifests))
 run.totals=stats(run.samples)
 run.byFormat=Object.fromEntries(Object.entries(Object.groupBy(run.samples,x=>x.mime)).map(([k,v])=>[k,stats(v)]))
 run.byOriginalSize=Object.fromEntries(Object.entries(Object.groupBy(run.samples,x=>x.original<65536?'lt64KiB':x.original<1048576?'64KiB-lt1MiB':'ge1MiB')).map(([k,v])=>[k,stats(v)]))
 run.byGroup={tiles:stats(run.samples.filter(x=>x.name.startsWith('tile'))),art:stats(run.samples.filter(x=>/^(land|alpha|motion|poster)/.test(x.name))),boundary:stats(run.samples.filter(x=>/^(still|thin|privacy)/.test(x.name)))}
 const pick=s=>items.find(m=>m.name===s)
 const thumbs=items.slice(0,100).map(m=>privateURL(m.thumbnail,'A'))
 await interval('thumb100',()=>pictures(thumbs))
 await interval('thumb100Repeat',()=>pictures(thumbs))
 await interval('thumb100Reissued',()=>pictures(items.slice(0,100).map(m=>privateURL(m.thumbnail,'B'))))
 const detail=items.filter(m=>m.name.startsWith('land-')).slice(0,10).map(m=>privateURL(m.preview,'A'))
 await interval('open10',()=>pictures(detail))
 await interval('repeat10',()=>pictures(detail))
 await interval('share25',()=>shared(items.slice(0,25).map(m=>m.thumbnail)))
 await interval('share25Repeat',()=>shared(items.slice(0,25).map(m=>m.thumbnail)))
 await interval('album25',()=>page.evaluate(async urls=>{
  for(const url of urls){
   const res=await fetch(url,{credentials:'omit',cache:'no-store'})
   if(!res.ok)throw Error('original unavailable')
   await res.arrayBuffer()
  }
 },items.slice(0,25).map(m=>privateURL(m.original,'A'))))
 const old=pick('land-1.jpg')
 const next=pick('land-2.jpg')
 run.replace={old:run.samples.find(m=>m.name===old.name).physical}
 const nextData=await prepare(next.name)
 const replacement=entryFor(nextData.metadata,uuid(1000),uuid(999))
 await interval('replacementPut',()=>upload(replacement))
 run.replace.peak=(await inventory()).bytes-run['inventory-others'].bytes+run.replace.old
 await interval('replacementRetry',()=>upload(replacement))
 run.replace.retryPeak=(await inventory()).bytes-run['inventory-others'].bytes+run.replace.old
 for(const v of variants)await bucket.delete(old[v].path)
 run.replace.after=(await inventory()).bytes-run['inventory-others'].bytes+run.replace.old
 const source=pick('land-4.jpg')
 for(const variant of ['preview','original']){
  const name='save-'+variant
  const bytes=await interval(name+'-read',()=>shared([source[variant]],'save',true))
  const saved=await prepare('received.'+extension(source[variant].mime),true)
  if(saved.error)throw Error('save prepare '+saved.error)
  const entry=entryFor(saved.metadata,uuid(2000),uuid(variant==='original'?997:998))
  const statuses=await interval(name+'-put',()=>upload(entry))
  assert.deepEqual(statuses,[200,200,200])
  run[name]={received:bytes,charged:saved.metadata.original.bytes,physical:variants.reduce((s,v)=>s+saved.metadata[v].bytes,0)}
 }
 run.privacy=await interval('privacy',()=>shared([pick('privacy.jpg').original],'download',true))
 console.log('summary',run.totals,run.byGroup,run.replace)
} catch(e){
 run.incomplete=e.message.replace(/https?:[^\s]+/g,'[url]').slice(0,180)
 console.error(run.incomplete,e.stack.split('\n').filter(line=>line.includes('probe.mjs')).slice(-3).join(' '))
 process.exitCode=1
}finally{
 writeFileSync(join(temp,'edge-results.json'),JSON.stringify(run,null,2)+'\n')
 await browser.close()
 gateway.close()
 front.close()
 await runtime.dispose()
}
