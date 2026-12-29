// Exercise the production applications. Never use a live account or external upload.
const fs=require('node:fs')
const {start,origin,id,out,sleep}=require('./fixture.cjs')
const {setup,aggregate,button,memory,measureEvent}=require('./measure.cjs')
async function main(){
 const lab=await start()
 const data={}
 try{
   const {p,cdp}=await setup(lab)
   p.setDefaultTimeout(4200)
   const dialog=p.getByRole('dialog')
   const tile=p.locator('button[data-photo]')
   const url=path=>origin+'/workspace/'+path
   const open=async path=>p.goto(url(path),{waitUntil:'domcontentloaded'})
   const click=async name=>button(p,name).click()
   const get=async()=>{await open('gallery/');await tile.first().waitFor();await sleep(270)}
   const step=async(k,action)=>{
     const n=lab.calls.length,t=performance.now()
     let value
     try{value=await action()}catch(e){
       console.log('FAIL',k,e.message.slice(0,185),await p.locator('body').innerText().then(v=>v.slice(-250)))
       value={failed:true}
     }
     data[k]={ms:Math.round(performance.now()-t),value,requests:aggregate(lab.calls.slice(n))}
     fs.writeFileSync(out+'/flows.json',JSON.stringify(data,null,2))
     console.log(k,data[k].ms,JSON.stringify(value)?.slice(0,200))
   }
   await step('overview',async()=>{
     await open('')
     await p.locator('main a[href*="/gallery/"]').waitFor()
   })
   await step('overviewToGallery',()=>measureEvent(p,()=>p.locator('main a[href*="/gallery/"]').click(),['[data-photo]']))
   await sleep(300)
   await step('search',async()=>{
     const search=p.getByRole('searchbox',{name:'Search images'})
     const response=p.waitForResponse(r=>r.url().includes('q=Forest'))
     await search.pressSequentially('Forest',{delay:15})
     await response
     return p.evaluate(()=>{
       const e=lab.events.filter(e=>e.type==='input')
       const req=performance.getEntriesByType('resource').find(o=>o.name.includes('q=Forest'))
       return {events:e.length,waitMs:Math.round(req.startTime-e.at(-1).start)}
     })
   })
   await step('filters',async()=>{
     await click('Filters')
     await dialog.getByLabel('Author').fill('Artist')
     await dialog.getByRole('combobox',{name:'Format'}).click()
     await p.getByRole('option',{name:'WebP'}).click()
     await dialog.getByRole('radio',{name:'Landscape'}).click()
     const ready=p.waitForResponse(r=>r.url().includes('author='))
     await click('Apply filters');await ready;await tile.first().waitFor()
   })
   await get()
   await step('viewChanges',async()=>{
     const time={}
     time.list=await measureEvent(p,()=>click('List view'),['[data-results] li'])
     time.grid=await measureEvent(p,()=>click('Grid view'),['[data-results] li','gone'])
     const selector='[aria-label="Resize inspector"]'
     time.show=await measureEvent(p,()=>click('Show inspector'),[selector])
     await tile.first().click()
     time.hide=await measureEvent(p,()=>button(p,'Hide inspector').first().click(),[selector,'gone'])
     return time
   })
   await step('deepFolder',async()=>{
     const tree=n=>p.getByRole('treeitem',{name:'Trail '+n,exact:true})
     if(!await tree(1).isVisible())await p.getByRole('treeitem').first().press('ArrowRight')
     for(let i=1;i<=5;i++)await tree(i).press('ArrowRight')
     await tree(6).press('Enter')
     await p.waitForURL(url('gallery/?folder='+id(6)))
     await tile.first().waitFor()
   })
   await step('history',async()=>{
     await p.goBack();await tile.first().waitFor()
     await p.goForward();await tile.first().waitFor()
   })
   await get()
   const second=await p.context().newPage()
   await step('secondTab',async()=>{
     await second.goto(url('gallery/'),{waitUntil:'domcontentloaded'})
     await second.locator('[data-photo]').first().waitFor({timeout:4200})
     await sleep(350)
     return second.evaluate(()=>({tiles:document.querySelectorAll('[data-photo]').length}))
   })
   await second.close()
   await step('viewerCycles',async()=>{
     const samples=[await memory(p,cdp)]
     for(let i=1;i<=12;i++){
       await tile.first().click()
       await p.locator('[data-viewer] [data-image-state=ready]').first().waitFor()
       await click('Close preview')
       await p.locator('[data-viewer]').waitFor({state:'detached'})
       if([1,6,12].includes(i)){await sleep(140);samples.push(await memory(p,cdp))}
     }
     return samples
   })
   await step('retry',async()=>{
     await p.route('**/api/v1/gallery/images?*',r=>r.abort())
     await open('gallery/')
     const retry=button(p,'Retry').first()
     await retry.waitFor()
     await p.unroute('**/api/v1/gallery/images?*')
     await retry.click()
     await tile.first().waitFor()
   })
   await p.unroute('**/api/v1/gallery/images?*')
   await get()
   for(const name of ['Move','Delete']){
     await step(name,async()=>{
       await tile.first().click({modifiers:['Control']})
       await tile.nth(2).click({modifiers:['Shift']})
       if(name==='Delete'){
         await click('Batch actions')
         await p.getByRole('menuitem',{name:'Delete',exact:true}).click()
       }else await click(name)
       const panel=name==='Move'?p.getByRole('dialog',{name:'Move',exact:true}):p.getByRole('alertdialog')
       if(name==='Move')await panel.getByRole('treeitem',{name:'Trail 1',exact:true}).click()
       const target=await panel.getAttribute('aria-labelledby')
       if(!target)throw Error('Missing accessible title')
       const timing=await measureEvent(p,()=>panel.getByRole('button',{name,exact:true}).click(),['[aria-labelledby="'+target+'"]','gone'])
       await panel.waitFor({state:'detached'})
       await tile.first().waitFor()
       return {...timing,otherDialogs:await p.locator('[role=dialog]').evaluateAll(ds=>ds.map(d=>({tag:d.tagName,toast:d.hasAttribute('data-toast')})))}
     })
     await get()
   }
   await step('restore',async()=>{
     await open('trash/')
     await p.locator('main').getByRole('checkbox').last().click()
     await click('Restore')
     await sleep(200)
   })
   await step('share',async()=>{
     await open('albums/'+id(1)+'/')
     await click('Album actions')
     await p.getByRole('menuitem',{name:'Share album'}).click()
     await dialog.getByRole('combobox',{name:'Highest content rating'}).click()
     await p.getByRole('option',{name:'General · SFW',exact:true}).click()
     await dialog.getByRole('button',{name:'Create link'}).click()
     await dialog.locator('canvas').waitFor()
     await p.keyboard.press('Escape')
   })
   // A real upload URL would leave the allow-list gate. Intercept it before network.
   await p.route('https://edge-dev.gofurry.com/v1/uploads/gallery',async route=>{
     const req=route.request(),key=req.headers().authorization.split(' ')[1]
     lab.calls.push({route:'simulatedPUT',status:200,bytesIn:req.postDataBuffer().length})
     await route.fulfill({status:200,json:{variant:key.split('-')[1],receipt:key},headers:{'Access-Control-Allow-Origin':origin}})
   })
   await get()
   await step('uploads',async()=>{
     const files=lab.assets.map((a,i)=>({name:'Forest-'+i+'.webp',mimeType:'image/webp',buffer:a.preview}))
     await p.locator('main input[type=file]').setInputFiles(files)
     const from=lab.calls.length
     const t=performance.now()
     await dialog.getByRole('button',{name:'Upload ('+files.length+')'}).click()
     await p.mouse.move(710,620)
     await p.mouse.wheel(0,1200)
     const total=()=>lab.calls.slice(from).filter(r=>r.route.endsWith('/complete')).length
     while(total()<files.length&&performance.now()-t<18000)await sleep(30)
     const elapsed=performance.now()-t
     await sleep(360)
     return {confirmations:total(),elapsed:Math.round(elapsed),memory:await memory(p,cdp),long:await p.evaluate(()=>lab.long.length)}
   })
   for(const [type,slug] of [['single','a'],['multi','b']]){
     if(type==='multi')await p.setViewportSize({width:960,height:600})
     await step(type,async()=>{
       await p.goto(origin+'/s/'+slug.repeat(52),{waitUntil:'domcontentloaded'})
       await p.locator('img[src^="blob:"]').first().waitFor()
       await sleep(200)
       return memory(p,cdp)
     })
     if(type==='single'){
       await step('download',async()=>{
         const [file]=await Promise.all([p.waitForEvent('download'),button(p,'Download preview').first().click()])
         return {error:await file.failure()}
       })
       await step('save',async()=>{
         await button(p,'Save to my gallery').first().click()
         await dialog.getByRole('button',{name:'Save to my gallery',exact:true}).click()
         await dialog.getByText(/Saved 1 · Existing 0 · Failed 0/).waitFor()
       })
     }else{
       await step('revisit',async()=>{
         const samples=[]
         await p.mouse.move(740,460)
         for(const i of [1,-1,1,-1]){
           await p.mouse.wheel(0,i*1e6);await sleep(350)
           samples.push(await p.evaluate(()=>[Math.round(scrollY),lab.urls]))
         }
         return samples
       })
     }
   }
   if(Object.values(data).some(r=>r.value?.failed)||data.uploads.value?.confirmations!==lab.assets.length)process.exitCode=1
 }finally{await lab.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
