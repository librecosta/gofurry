const { start, initial, sleep, origin, out } = require('./fixture.cjs')
const fs=require('node:fs'), os=require('node:os')
const mode=process.argv[2]||'smoke'
const raw={mode,env:{node:process.version,cpu:os.cpus()[0].model},runs:[]}
const save=()=>fs.writeFileSync(out+'/'+mode+'.json',JSON.stringify(raw,null,2))
const button=(p,name)=>p.getByRole('button',{name,exact:true})
const stats=values=>({n:values.length,mean:+(values.reduce((a,b)=>a+b,0)/values.length).toFixed(2),max:Math.max(...values)})
function aggregate(events){
  const by={}
  for(const e of events){
    const x=by[e.route]??={n:0,bytes:0,input:0,errors:0,ms:0}
    x.n++;x.bytes+=e.bytes||0;x.input+=e.bytesIn||0;x.errors+=!e.status||e.status>=400?1:0
    x.ms=+(x.ms+(e.ms||0)).toFixed(2)
  }
  return by
}
function listen(){
  const t=()=>performance.now()
  const lab=window.lab={long:[],frames:[],events:[],urls:0}
  performance.setResourceTimingBufferSize(5000)
  new PerformanceObserver(l=>lab.long.push(...l.getEntries().map(o=>[o.startTime,o.duration]))).observe({type:'longtask',buffered:true})
  const watch=new MutationObserver(()=>{
    if(document.querySelector('[data-photo]')){
      lab.dom=t();watch.disconnect()
      requestAnimationFrame(()=>requestAnimationFrame(()=>lab.paint=t()))
    }
  })
  watch.observe(document,{subtree:true,childList:true})
  const loop=ms=>{lab.frames.push(ms);requestAnimationFrame(loop)}
  requestAnimationFrame(loop)
  for(const k of ['click','keydown','input'])document.addEventListener(k,e=>{
    if(k==='keydown'&&['Control','Shift','Alt','Meta'].includes(e.key))return
    lab.events.push({type:k,start:e.timeStamp,handler:t()})
  },true)
  const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL)
  URL.createObjectURL=(...args)=>{lab.urls++;return create(...args)}
  URL.revokeObjectURL=(...args)=>{lab.urls--;return revoke(...args)}
}
async function memory(p,cdp,gc=true) {
  if(gc)await cdp.send('HeapProfiler.collectGarbage')
  const {usedSize}=await cdp.send('Runtime.getHeapUsage')
  const {jsEventListeners}=await cdp.send('Memory.getDOMCounters')
  return p.evaluate(([heap,handlers])=>({
    heap,handlers,nodes:document.querySelectorAll('*').length,photos:document.querySelectorAll('[data-photo]').length,
    img:document.querySelectorAll('[data-results] img').length,urls:window.lab.urls
  }),[+(usedSize/1048576).toFixed(2),jsEventListeners])
}
async function resources(p,from=0) {
  return p.evaluate(from=>{
    const nav=performance.getEntriesByType('navigation')[0]
    const round=n=>+n.toFixed(1)
    const entries=performance.getEntriesByType('resource').filter(o=>o.startTime>=from)
    const apis=entries.filter(o=>o.name.includes('/api/v1/')||o.name.includes('/shared-access')).slice(0,12).map(o=>({
      route:new URL(o.name).pathname.replace(/^\/api\/v1\//,'').replace(/\/[0-9a-f-]{36}/g,'/:id'),
      start:round(o.startTime),end:round(o.responseEnd),server:o.serverTiming[0]?.duration,bytes:o.transferSize
    }))
    const media=entries.filter(o=>o.name.includes('/lab-media/')||o.name.includes('/shared-media'))
    const js=entries.filter(o=>o.name.split('?')[0].endsWith('.js'))
    const chunk=entries.find(o=>o.name.includes('GallerySession'))
    return {ttfb:round(nav.responseStart),fcp:round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),count:entries.length,
      chunk:chunk?[round(chunk.startTime),round(chunk.responseEnd)]:null,
      total:entries.reduce((s,o)=>s+o.transferSize,0),js:js.length,jsBytes:js.reduce((s,o)=>s+o.transferSize,0),apis,
      media:media.length,mediaBytes:media.reduce((s,o)=>s+o.transferSize,0),mediaStart:media.length?round(Math.min(...media.map(e=>e.startTime))):null,
      mediaEnd:media.length?round(Math.max(...media.map(e=>e.responseEnd))):null}
  },from)
}
async function screen(p){
  await p.waitForFunction(()=>window.lab.paint>0&&document.querySelector('[data-results] img'))
  return p.evaluate(async()=>{
    const top=document.querySelector('[data-tools]').getBoundingClientRect().bottom
    const visible=Array.from(document.querySelectorAll('button[data-photo]')).filter(b=>{
      const r=b.getBoundingClientRect();return r.top<innerHeight&&r.bottom>top
    })
    const promise=Promise.all(visible.map(async b=>{
      let img=b.querySelector('img')
      for(let i=0;i<100&&!img;i++) {await new Promise(r=>requestAnimationFrame(r));img=b.querySelector('img')}
      await img.decode()
    }))
    await promise
    return {rowsAtReady:document.querySelectorAll('[data-photo]').length,visible:visible.length,
      dom:+lab.dom.toFixed(1),paint:+lab.paint.toFixed(1),decode:+performance.now().toFixed(1)}
  })
}
async function measureEvent(p,act,condition) {
  await p.evaluate(cond=>{
    const [selector, test='present',value]=cond
    const idx=lab.events.length
    lab.result=new Promise(resolve=>{
      let dom,finished=false
      function update(){
        if(lab.events.length<=idx||finished)return
        const n=document.querySelector(selector)
        if(test==='gone'? !!n : !n || (test==='count' && document.querySelectorAll(selector).length<value) || (test==='text' && !n.textContent.includes(value)))return
        dom=performance.now();finished=true;observer.disconnect()
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          const e=lab.events[idx],f=x=>+(x-e.start).toFixed(1)
          resolve({type:e.type,handler:f(e.handler),dom:f(dom),paint:f(performance.now())})
        }))
      }
      const observer=new MutationObserver(update)
      observer.observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true})
      setTimeout(()=>{observer.disconnect();resolve(null)},6000)
    })
  },condition)
  await act()
  const value=await p.evaluate(()=>lab.result)
  if(!value)throw Error('Interaction did not settle: '+condition.join(' '))
  return value
}
async function first(lab,p,cdp,href) {
  const marker=lab.calls.length
  const timings={}
  const timers=[],timerIds=new Map()
  const trace=e=>{for(const a of e.value){
    if(a.ph==='X'&&['Paint','Layout','UpdateLayoutTree','CompositeLayers'].includes(a.name))timings[a.name]=(timings[a.name]||0)+(a.dur||0)
    const record=a.args?.data
    if(a.name==='TimerInstall'&&record.timeout>180&&record.timeout<=302)timerIds.set(record.timerId,[record.timeout,a.ts])
    if(a.name==='TimerFire'&&timerIds.has(record.timerId)){
      const [delay,start]=timerIds.get(record.timerId)
      timers.push({delay,elapsed:Math.round((a.ts-start)/1000)})
    }
  }}
  cdp.on('Tracing.dataCollected',trace)
  await cdp.send('Tracing.start',{categories:'devtools.timeline',transferMode:'ReportEvents'})
  await p.goto(href,{waitUntil:'commit'})
  const screenMs=await screen(p)
  await sleep(220)
  const perf=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.filter(o=>['ScriptDuration','LayoutDuration','RecalcStyleDuration','TaskDuration'].includes(o.name)).map(o=>[o.name,+(o.value*1000).toFixed(1)]))
  const end=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve))
  await cdp.send('Tracing.end');await end;cdp.off('Tracing.dataCollected',trace)
  const stats=await p.evaluate(()=>({long:lab.long.length,maxLong:Math.max(0,...lab.long.map(o=>o[1]))}))
  return {...screenMs,...stats,traceUs:timings,timers,perf,waterfall:await resources(p),requests:aggregate(lab.calls.slice(marker)),go:lab.calls.slice(marker).filter(e=>e.goUs),mem:await memory(p,cdp)}
}
async function select(p) {
  const images=p.locator('button[data-photo]')
  const first=await measureEvent(p,()=>images.first().click({modifiers:['Control']}),['[data-selecting]'])
  const next=await measureEvent(p,()=>images.nth(1).click(),['[data-photo][aria-pressed=true]','count',2])
  const all=p.getByRole('checkbox',{name:/Select all loaded images|Select this page/})
  const selectAll=await measureEvent(p,()=>all.click(),['[data-tools] [role=checkbox][aria-checked=true]'])
  const clear=await measureEvent(p,()=>all.click(),['[data-photo][aria-pressed=true]','gone'])
  const exit=await measureEvent(p,()=>p.keyboard.press('Escape'),['[data-selecting]','gone'])
  return {first,next,selectAll,clear,exit}
}
async function viewer(lab,p,cdp){
  const pos=lab.calls.length
  const open=()=>measureEvent(p,()=>p.locator('button[data-photo]').first().click(),['[data-viewer] [data-image-state=ready]'])
  const launch=await open()
  const mem=await memory(p,cdp)
  const next=[]
  for(let i=1;i<10;i++){
    const old=await p.locator('[data-viewer] img').getAttribute('src')
    next.push((await measureEvent(p,()=>p.keyboard.press('ArrowRight'),['[data-viewer] [data-image-state=ready] img:not([src="'+old+'"])'])).paint)
  }
  await button(p,'Zoom in').click()
  const area=await p.locator('[data-stage]').boundingBox()
  await p.mouse.move(area.x+area.width*.5,area.y+area.height*.5)
  await p.mouse.down();await p.mouse.move(area.x+area.width*.57,area.y+area.height*.57,{steps:5});await p.mouse.up()
  const old=await p.locator('[data-viewer] img').getAttribute('src')
  const cached=await measureEvent(p,()=>p.keyboard.press('ArrowLeft'),['[data-viewer] [data-image-state=ready] img:not([src="'+old+'"])'])
  await button(p,'Close preview').click();await p.locator('[data-viewer]').waitFor({state:'detached'})
  const repeated=await open()
  await button(p,'Close preview').click();await p.locator('[data-viewer]').waitFor({state:'detached'})
  await sleep(80)
  return {launch,mem,after:await memory(p,cdp),next,summary:stats(next),cached,repeated,requests:aggregate(lab.calls.slice(pos))}
}
async function scroll(p,cdp,target) {
  const start=await p.evaluate(()=>[lab.frames.length,lab.long.length,performance.now()])
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(o=>[o.name,o.value]))
  const before=await metrics()
  const sizes=[],delta=[]
  await p.mouse.move(802,612)
  for(let i=0;i<64;i++){
    const n=await p.locator('button[data-photo]').count()
    if(n>=target)break
    const stamp=performance.now()
    await p.mouse.wheel(0,1e6)
    await p.waitForFunction(n=>document.querySelectorAll('button[data-photo]').length>n,n)
    sizes.push(await p.locator('button[data-photo]').count())
    delta.push(+(performance.now()-stamp).toFixed(1))
    if(delta.at(-1)>4000)break
  }
  await p.mouse.wheel(0,1400)
  await sleep(180)
  const after=await metrics()
  const frames=await p.evaluate(([f,l,t])=>{
    const a=lab.frames.slice(f),d=a.slice(1).map((v,i)=>v-a[i]),long=lab.long.slice(l)
    const elapsed=a.at(-1)-a[0]
    return {elapsed:+(performance.now()-t).toFixed(1),raf:a.length,rafPerSec:elapsed>0?+((a.length-1)*1000/elapsed).toFixed(1):null,
      gaps25:d.filter(v=>v>25).length,gaps50:d.filter(v=>v>50).length,maxGap:+Math.max(0,...d).toFixed(1),
      long:long.length,maxLong:Math.max(0,...long.map(x=>x[1])),docY:scrollY,
      y:document.querySelector('main [role=region]').scrollTop}
  },start)
  return {target,sizes,delta,frames,scriptMs:+((after.ScriptDuration-before.ScriptDuration)*1000).toFixed(1),
    layoutMs:+((after.LayoutDuration-before.LayoutDuration)*1000).toFixed(1),mem:await memory(p,cdp)}
}
async function setup(lab,mode='continuous',viewport={width:1440,height:900},locale='en',colorScheme='light',touch=false){
  const context=await lab.b.newContext({locale:locale==='zh'?'zh-CN':'en-US',colorScheme,viewport,hasTouch:touch,isMobile:touch})
  const p=await context.newPage()
  p.setDefaultTimeout(13000)
  p.on('pageerror',e=>console.error('page',e.name,e.message.replace(/[\w-]{24,}/g,'...').slice(0,140)))
  await p.addInitScript(([mode,locale,theme])=>{
    localStorage.setItem('gofurry.cookieNotice','seen');localStorage.setItem('gofurry.workspace.locale',locale)
    localStorage.setItem('gofurry.workspace.theme',theme);localStorage.setItem('gofurry.workspace.gallery.browseMode',mode)
  },[mode,locale,colorScheme])
  await p.addInitScript(listen)
  const cdp=await p.context().newCDPSession(p)
  await cdp.send('Performance.enable')
  return {p,cdp}
}
async function run(lab,options) {
  const {p,cdp}=await setup(lab,options.mode)
  try{
    Object.assign(lab.settings,initial,options)
    const run={options}
    raw.runs.push(run)
    const href=(options.dev?await lab.vite():origin)+'/workspace/gallery/'
    run.cold=await first(lab,p,cdp,href)
    save();console.log('cold',options,run.cold.dom,run.cold.paint,run.cold.decode,run.cold.mem)
    run.warm=await first(lab,p,cdp,href)
    save()
    if(options.coldOnly)return
    run.viewer=await viewer(lab,p,cdp)
    run.select=await select(p)
    save()
    if(options.mode==='pagination'){
      const jump=p.getByRole('textbox',{name:'Go to page'})
      await jump.fill(String(Math.ceil(options.count/48)))
      await jump.press('Enter')
      await p.waitForFunction(()=>new URLSearchParams(location.search).get('page')==='1042')
      await sleep(120)
      run.jumped=await memory(p,cdp);save()
      return
    }
    const checkpoints=options.checkpoints||[Math.min(options.count,528)]
    run.depth=[]
    for(const target of checkpoints){
      const from=lab.calls.length
      const s=await scroll(p,cdp,target)
      s.requests=aggregate(lab.calls.slice(from))
      run.depth.push(s);save()
      if(s.mem.heap>370||s.mem.photos<target)break
      const v=p.locator('main [role=region]').first()
      await p.mouse.wheel(0,-1500000)
      await p.waitForFunction(()=>document.querySelector('main [role=region]').scrollTop===0)
      await sleep(170)
      s.select=await select(p);save()
      console.log(target,s.mem,s.frames,s.select.first)
      if(Math.max(...s.delta)>2500||s.select.first.paint>1800)break
    }
    const nav=await measureEvent(p,()=>p.getByRole('link',{name:'Shared links',exact:true}).click(),['main article'])
    await sleep(300)
    run.exit={nav,mem:await memory(p,cdp)}
    save()
  }finally{await p.context().close()}
}
async function main(){
  const lab=await start()
  try{
    raw.env.edge=lab.b.version()
    raw.env.media=lab.assets.map(x=>[x.width,x.height,x.thumbnail.length,x.preview.length])
    if(mode==='smoke')await run(lab,{count:100})
    if(mode==='real')for(let i=0;i<3;i++)await run(lab,{count:10000,real:true,coldOnly:true})
    if(mode==='scale'){
      for (const count of [100,1000,5000,10000,50000])await run(lab,{count})
    }
    if(mode==='compare'){
      for (const o of [{},{delay:80},{mediaDelay:55},{delay:80,mediaDelay:55},{folders:400},{dev:true}])
        for(let i=0;i<3;i++)await run(lab,{count:10000,coldOnly:true,...o})
    }
    if(mode==='depth')await run(lab,{count:50000,checkpoints:[1008,2016]})
    if(mode==='timers')await run(lab,{count:10000,coldOnly:true})
    if(mode==='paged')await run(lab,{count:50000,mode:'pagination'})
  }finally{await lab.close()}
}
module.exports={setup,aggregate,memory,measureEvent,button}
if(require.main===module)main().catch(e=>{console.error(e.stack.slice(0,620));process.exitCode=1})
