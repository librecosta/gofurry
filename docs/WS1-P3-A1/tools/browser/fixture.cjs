// Run from the GoFurry root. All control data and binary payloads are synthetic.
const fs = require('node:fs')
const http = require('node:http')
const { resolve } = require('node:path')
const { randomBytes } = require('node:crypto')
const { spawn } = require('node:child_process')
const { createRequire } = require('node:module')
const local = createRequire(resolve('apps/web/package.json'))
const { chromium, expect } = local('@playwright/test')
const sleep = ms => new Promise(r=>setTimeout(r,ms))
const out = resolve('.local/a1-browser')
const origin = 'http://127.0.0.1:17540', nitro = 'http://127.0.0.1:17545'
const id = n => '00000000-0000-7000-8000-' + String(n).padStart(12,'0')
const profile = { authenticated:true,uid:85730461,session_tag:'synthetic',display_name:'Gallery Lab',avatar:null,
  membership:{product_tier:'pro',ecosystem_tier:'none',effective_tier:'pro'}, created_at:'2026-01-01T12:00:00Z' }
const date='2026-11-02T00:00:00Z'
const initial = {count:10000, delay:0, mediaDelay:0, folders:12, real:false, mode:'continuous'}
const folder = i => ({id:id(i+1), name: 'Trail ' + (i+1), parent_id:i>0&&i<6?id(i):null})
const scopes = ['rating','share','content','share']
const albums = Array.from({length:42},(_,i)=>({id:id(i+1),name:i===2?'山海 · '+'長旅'.repeat(32):'Forest '+(i+1),description:'W'.repeat(i===1?720:80),total:96,cover:id(i+1),version:1,updated_at:date}))
const links = Array.from({length:30},(_,i)=>({
  id:id(i+1),kind:'selection', title:i===6?'山海 · '+'Winter'.repeat(20):'Trail '+(i+1),version:1,download:i%2?'view':'preview',
  created_at:date,expires:i===4?'2026-11-20T12:00:00Z':i%2?null:'2035-01-04T12:00:00Z',cover:id(i+1),locked:i===2,total:5,blocked:0,limited:i===2?1:0,
  notices:i<4?[{id:id(i+1),created:date,scope:scopes[i],reason:'A test decision. '+'Z'.repeat(300),appeal:i===3?'example':undefined}]:[],
  status:['expired','paused','revoked'][i-4]||'active',visits:16,downloads:2,
}))
async function pictures(browser) {
  const page=await browser.newPage()
  const data=await page.evaluate(()=>{
    const results=[]
    for(let i=0;i<12;i++) {
      const ratio=[1.5,0.75,1,2,1.3333,0.6][i%6]
      const canvas=document.createElement('canvas')
      const [w,h]=[Math.round(1440*Math.min(1,ratio)),Math.round(1440*Math.min(1,1/ratio))]
      canvas.width=w;canvas.height=h
      const ctx=canvas.getContext('2d')
      const x=i*19+150
      const grad=ctx.createLinearGradient(0,0,w,h)
      grad.addColorStop(0,'hsl('+x+',55%,37%)')
      grad.addColorStop(1,'hsl('+(x+55)+',68%,76%)')
      ctx.fillStyle=grad;ctx.fillRect(0,0,w,h)
      ctx.fillStyle='#fff5ce';ctx.beginPath();ctx.arc(w*.28,h*.29,80,0,2*Math.PI);ctx.fill()
      for(let r=0;r<4;r++){
        ctx.fillStyle='hsl('+(x+r*7)+',32%,'+(42-r*6)+'%)'
        ctx.beginPath();ctx.moveTo(0,h)
        for(let j=0;j<=44;j++)ctx.lineTo(w*j/44,h*(.54+.105*r+.08*Math.sin(.22*j+r*.75+i)+.03*Math.sin(j+r)))
        ctx.lineTo(w,h);ctx.fill()
      }
      let seed=17+i
      for(let t=0;t<8000;t++){
        seed=(Math.imul(1664525,seed)+1013904223)>>>0
        ctx.fillStyle='rgba(255,255,255,.17)';ctx.fillRect(seed%w,(seed>>>16)%h,2,2)
      }
      const thumb=document.createElement('canvas')
      thumb.width=Math.round(w/3);thumb.height=Math.round(h/3)
      thumb.getContext('2d').drawImage(canvas,0,0,thumb.width,thumb.height)
      results.push([w,h,canvas.toDataURL('image/webp',.85),thumb.toDataURL('image/webp',.82)])
    }
    return results
  })
  await page.close()
  return data.map(([width,height,p,t])=>({width,height,preview:Buffer.from(p.split(',')[1],'base64'),thumbnail:Buffer.from(t.split(',')[1],'base64')}))
}
async function start() {
  fs.mkdirSync(out,{recursive:true})
  const file=resolve(out,'isolated-'+process.pid+'.yaml')
  fs.writeFileSync(file, JSON.stringify({api_origin:'http://127.0.0.1:17544',web_read_token:randomBytes(32).toString('base64url'),nsfw_confirmation_key:randomBytes(32).toString('base64url')}),{flag:'wx',mode:0o600})
  const child=spawn(process.execPath,['.output/server/index.mjs'],{cwd:resolve('apps/web'),windowsHide:true,env:{...process.env,PORT:'17545',HOST:'127.0.0.1',NODE_ENV:'production',GOFURRY_WEB_CONFIG_FILE:file},stdio:'ignore'})
  let b,server,dev
  async function close(){
    if (b) await b.close()
    await dev?.close()
    server?.close();server?.closeAllConnections()
    if(child.exitCode===null)child.kill()
    fs.unlinkSync(file)
  }
  try {
    for(let i=0;;i++){
      if(i>60||child.exitCode!==null)throw Error('Check the Web build and isolated ports')
      try {if((await fetch(nitro+'/readyz')).ok)break}catch{}
      await sleep(150)
    }
    b=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true,
      ignoreDefaultArgs:['--hide-scrollbars'],args:['--disable-features=OverlayScrollbar,OverlayScrollbars','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost']})
    const assets=await pictures(b)
    const settings={...initial}, calls=[]
    let uploads=0
    const resource=(key,variant)=>({url:origin+'/lab-media/'+key+'/'+variant,expires_at:new Date(Date.now()+60000).toISOString()})
    const index=key=>Number.parseInt(String(key).slice(-6),16)%assets.length||0
    const image=i=>{
      const key=id(i+1),a=assets[index(key)]
      return {id:key,content_id:id(i+400000),original_filename:(i===29?'夜色'.repeat(48):'Forest · 山野 '+(i+1))+'.webp',created_at:date,updated_at:date,
        folder_id:null,protected:false,tag_ids:[],width:a.width,height:a.height,thumbnail:resource(key,'thumbnail'),bytes:a.preview.length,mime:'image/webp'}
    }
    async function route(req,res) {
      const u=new URL(req.url,origin),path=u.pathname,q=u.searchParams,stamp=performance.now()
      if(!path.startsWith('/api/')&&!path.startsWith('/lab-')&&!path.startsWith('/shared-')){
        if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return}
        const proxy=http.request(nitro+path+u.search,{headers:{...req.headers,host:'127.0.0.1:17545'},method:req.method},r=>{
          res.writeHead(r.statusCode,r.headers);r.pipe(res)
        })
        proxy.on('error',()=>res.writeHead(502).end());proxy.end();return
      }
      const request={route:path.replace(/^\/api\/v1\//,'').replace(/\/[0-9a-f-]{36}/g,'/:id'),method:req.method}
      if(q.has('cursor'))request.more=true
      if(q.has('q'))request.search=true
      if(path.startsWith('/lab-media/'))request.route=path.split('/').pop()
      calls.push(request)
      const chunks=[]
      for await (const c of req) chunks.push(c)
      const body=chunks.length&&req.method==='POST'?JSON.parse(Buffer.concat(chunks)):null
      const send=(d,status=200,headers={})=>{
        const binary=Buffer.isBuffer(d),buf=binary?d:Buffer.from(JSON.stringify(d))
        Object.assign(request,{ms:+(performance.now()-stamp).toFixed(2),bytes:buf.length,status})
        res.writeHead(status,{'Content-Type':binary?'image/webp':'application/json','Cache-Control':'private, no-store','Server-Timing':'lab;dur='+request.ms,...headers}).end(buf)
      }
      if(path.startsWith('/lab-media/')){
        if(settings.mediaDelay)await sleep(settings.mediaDelay)
        const a=assets[index(path.split('/')[2])]
        return send(request.route==='thumbnail'?a.thumbnail:a.preview,200,settings.real?{}:{'Cache-Control':'private, max-age=59, must-revalidate'})
      }
      if(path==='/shared-access'){
        const total=body.slug[0]==='a'?1:25
        const items=Array.from({length:total},(_,i)=>({id:String(i),name:'',width:assets[i%12].width,height:assets[i%12].height,path:null,grant:body.action+'-'+i,mime:'image/webp',bytes:assets[i%12].preview.length}))
        return send({items:body.asset?items.filter(a=>a.id===body.asset):items,total,download:'preview',save:true,bulk:true,kind:total===1?'image':'selection',title:'Forest',endpoint:'/shared-media'})
      }
      if(path==='/shared-media'){
        const [action,n]=String(req.headers.authorization||'').split('-')
        const sample=assets[Number(n)%12]
        return send(/(visit|page|thumbnail)$/.test(action)?sample.thumbnail:sample.preview,200,action.endsWith('save')?{'X-Import-Receipt':'synthetic'}:{})
      }
      if(settings.delay)await sleep(settings.delay)
      const endpoint=path.slice('/api/v1/'.length)
      if(settings.real&&req.method==='GET'&&['me','gallery/tags','gallery/folders','gallery/storage','gallery/images'].includes(endpoint)){
        const upstream=await fetch('http://127.0.0.1:31385'+path+u.search,{headers:{'X-Audit-Fixture':'browser'},redirect:'error',signal:AbortSignal.timeout(15000)})
        request.goUs=Number(upstream.headers.get('X-Audit-Us'))
        request.sqlUs=Number(upstream.headers.get('X-Sql-Us'))
        request.sqlN=Number(upstream.headers.get('X-Sql-N'))
        const data=await upstream.json()
        for(const im of data.images||[])im.thumbnail=resource(im.id,'thumbnail')
        if(endpoint==='me')Object.assign(data,profile)
        return send(data,upstream.status)
      }
      if(endpoint==='me')return send(profile)
      if(endpoint==='gallery/storage')return send({used_bytes:settings.count*100000,limit_bytes:1e11,available_bytes:1e11-settings.count*100000,reserved_bytes:0,
        weekly_bytes:1e11,weekly_files:10000,uploaded_bytes:0,uploaded_files:0,pending_bytes:0,pending_files:0,protected_bytes:0,protected_files:0,
        protected_limit:2e10,total_count:settings.count,total_bytes:settings.count*100000,folder_count:settings.folders,trash_count:links.length,tag_count:0,next_reset:'2030-01-07T00:00:00Z'})
      if(endpoint==='gallery/folders')return send({folders:Array.from({length:settings.folders},(_,i)=>folder(i)),usage:[{folder_id:null,total_count:settings.count,total_bytes:settings.count*100000}]})
      if(endpoint==='gallery/tags')return send({tags:[]})
      if(endpoint==='gallery/albums')return send({albums,limit:500})
      if(endpoint==='gallery/shares')return send(body.action==='list'?{links,used:28,limit:2000,max:2000}:{slug:'a'.repeat(52),expires:null})
      if(endpoint==='gallery/images/manifest'){
        const items=links.map(x=>({id:x.id,kind:'image',name:'Forest '+x.visits+'.webp',content_id:x.id,bytes:4500,path:[],deleted_at:date,trash_id:x.id}))
        return send({items,thumbnails:Object.fromEntries(items.map(a=>[a.id,resource(a.id,'thumbnail')]))})
      }
      if(endpoint==='gallery/images/lifecycle')return send(body.preview?{snapshot:'example',image_count:body.image_ids.length,folders:0,bytes:20,protected:0}:{trash_id:'example'})
      if(endpoint==='gallery/images/batch')return send({},204)
      if(endpoint==='gallery/uploads'){
        const k=++uploads
        return send({status:'pending',upload_url:'https://edge-dev.gofurry.com/v1/uploads/gallery',upload_id:String(k),image_id:id(k),expires_at:new Date(Date.now()+900000),confirm_before:new Date(Date.now()+1800000),upload_tokens:Object.fromEntries(['original','thumbnail','preview'].map(t=>[t,k+'-'+t]))})
      }
      if(endpoint.endsWith('/complete'))return send({status:'confirmed'})
      if(endpoint==='gallery/images/options')return send({values:['Forest']})
      if(endpoint==='gallery/images'){
        const count=q.has('album')?96:settings.count,size=Number(q.get('limit')||48)
        const offset=q.has('page')?(Number(q.get('page'))-1)*size:Number(q.get('cursor')||0)
        const images=Array.from({length:Math.max(0,Math.min(size,count-offset))},(_,i)=>image(offset+i))
        return send({images,next_cursor:!q.has('page')&&offset+size<count?String(offset+size):null,...(q.has('include_stats')?{total_count:count,total_bytes:count*100000}:{})})
      }
      if(endpoint.endsWith('/access'))return send(resource(endpoint.split('/')[2],q.get('variant')))
      return send({unread:false,items:[]})
    }
    server=http.createServer((req,res)=>{route(req,res).catch(e=>{console.error('Fixture error',e.name);res.writeHead(500).end()})})
    await new Promise((resolve,reject)=>server.once('error',reject).listen(17540,'127.0.0.1',resolve))
    async function vite(){
      if(!dev){
        const {createServer}=await import(require('node:url').pathToFileURL(local.resolve('vite')).href)
        const root=resolve('apps/workspace')
        dev=await createServer({root,cacheDir:resolve(out,'vite-cache'),server:{host:'127.0.0.1',port:17548,strictPort:true,proxy:{'/api':origin,'/lab-media':origin}},logLevel:'error'})
        await dev.listen()
      }
      return 'http://127.0.0.1:17548'
    }
    return {b,settings,calls,assets,close,vite}
  } catch(error){await close();throw error}
}
module.exports={start,expect,initial,sleep,id,out,origin}
