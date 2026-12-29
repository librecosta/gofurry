// Control for automation overhead. No Playwright locator polling while scrolling.
const {start,origin,sleep,out}=require('./fixture.cjs')
const {setup,memory}=require('./measure.cjs')
const fs=require('node:fs')
async function main(){
 const lab=await start()
 try {
   const {p,cdp}=await setup(lab)
   const url=origin+'/workspace/gallery/'
   await p.goto(url,{waitUntil:'domcontentloaded'})
   await p.waitForFunction(()=>document.querySelector('[data-image-state=ready]'))
   await sleep(450)
   const raw={}
   const list=process.argv[2]==='list'
   if(list){
     await p.getByRole('button',{name:'List view',exact:true}).click()
     await p.locator('[data-results] li').first().waitFor()
     await sleep(400)
   }
   const tracing=process.argv[2]==='trace'||list
   if(tracing){
     const costs=new Map()
     cdp.on('Tracing.dataCollected',e=>{
       for(const a of e.value){
         if(a.ph!=='X'||!a.dur)continue
         costs.set(a.name,(costs.get(a.name)||0)+a.dur)
       }
     })
     raw.costs=costs
     await cdp.send('Tracing.start',{categories:'devtools.timeline,blink,cc,accessibility,v8',transferMode:'ReportEvents'})
   }
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]))
   const t0=await metrics()
   raw.native=await p.evaluate(async()=>{
     const before=lab.long.length
     const frame=lab.frames.length
     const port=document.querySelector('main [role=region]')
     const count=()=>document.querySelectorAll('[data-photo]').length
     const steps=[],start=performance.now()
     for(let i=0;i<20;i++){
       const n=count(),t=performance.now()
       port.scrollTo({top:port.scrollHeight,behavior:'instant'})
       while(count()===n&&performance.now()-t<4000)await new Promise(r=>requestAnimationFrame(r))
       steps.push([count(),Math.round(performance.now()-t)])
       if(count()===n)break
     }
     const frames=lab.frames.slice(frame)
     return {steps,elapsed:Math.round(performance.now()-start),long:lab.long.length-before,raf:frames.length,
       maxGap:Math.max(...frames.slice(1).map((x,i)=>x-frames[i]))}
   })
   const t1=await metrics()
   if(tracing){
     const done=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve))
     await cdp.send('Tracing.end');await done
     raw.costs=Object.fromEntries([...raw.costs].sort((a,b)=>b[1]-a[1]).slice(0,40).map(([k,v])=>[k,Math.round(v/1000)]))
   }
   for(const k of ['TaskDuration','ScriptDuration','RecalcStyleDuration','LayoutDuration'])raw.native[k]=Math.round((t1[k]-t0[k])*1000)
   await sleep(420)
   raw.mem=await memory(p,cdp)
   // Change the synthetic inventory behind two tabs, with identical account identity.
   lab.settings.count=7
   const second=await p.context().newPage()
   await second.goto(url,{waitUntil:'domcontentloaded'})
   await second.waitForFunction(()=>document.querySelectorAll('[data-photo]').length===7)
   await second.close()
   await sleep(380)
   raw.tabs={first:await p.locator('[data-photo]').count(),second:7}
   await p.reload({waitUntil:'domcontentloaded'})
   await p.waitForFunction(()=>document.querySelectorAll('[data-photo]').length===7)
   raw.tabs.afterReload=await p.locator('[data-photo]').count()
   fs.writeFileSync(out+(list?'/list.json':tracing?'/trace.json':'/control.json'),JSON.stringify(raw,null,2))
   console.log(raw)
 }finally{await lab.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
