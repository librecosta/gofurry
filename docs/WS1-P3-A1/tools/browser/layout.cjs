const { start, origin, id, out, sleep }=require('./fixture.cjs')
const { setup, aggregate, button }=require('./measure.cjs')
const fs=require('node:fs')
const results=[]
const sizes=[[960,955],[390,844],[1440,900],[1280,800],[1920,1080],[768,1024],[360,800]]
const routes={
  shares:['shares/','article'], albums:['albums/','a[href*="/albums/"]'],
  album:['albums/'+id(2)+'/','[data-photo]'], gallery:['gallery/','[data-photo]'],
  folder:['gallery/?folder='+id(6),'[data-photo]'],trash:['trash/','[role=checkbox]'],
  overview:['','a[href*="/gallery/"]'],general:['settings/'],preferences:['settings/gallery/'],
  storage:['settings/storage/'],data:['settings/data/']
}
const save=()=>fs.writeFileSync(out+'/layout.json',JSON.stringify(results,null,2))
async function pause(p){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))))}
async function layout(p){
  return p.evaluate(()=>{
    const root=document.scrollingElement,m=document.querySelector('main'),h=document.querySelector('#root > header'),s=document.querySelector('aside')
    const areas=[m,...m.querySelectorAll('[role=region]')].filter(el=>/auto|scroll/.test(getComputedStyle(el).overflowY))
    const scroll=areas.sort((a,b)=>(b.scrollHeight-b.clientHeight)-(a.scrollHeight-a.clientHeight))[0]||m
    window.inspected=scroll
    const badButtons=Array.from(m.querySelectorAll('button')).filter(el=>{
      const r=el.getBoundingClientRect()
      return r.width&&r.height&&r.top<innerHeight&&r.bottom>0&&(r.left<-.5||r.right>innerWidth+.5)
    })
    const extraX=e=>e.scrollWidth-e.clientWidth
    const extraY=e=>e.scrollHeight-e.clientHeight
    return {x:Math.max(...[root,m,...areas].map(extraX)),y:extraY(root),doc:window.scrollY,
      s:s?.getBoundingClientRect().top??null,h:h?.getBoundingClientRect().top??null,
      over:areas.filter(a=>extraY(a)>1).length,scroll:extraY(scroll),top:scroll.scrollTop,bar:scroll.offsetWidth-scroll.clientWidth,
      badButtons:badButtons.length,count:m.querySelectorAll('article,[data-photo],[role=checkbox]').length,
      pictures:[...m.querySelectorAll('img')].filter(i=>i.complete&&i.naturalWidth).length}
  })
}
async function inspect(p,name,r){
  r.top=await layout(p)
  r.shift=await p.evaluate(()=>+window.shift.toFixed(4))
  if(name==='shares'){
    const rows=p.locator('main article')
    r.badges=await rows.evaluateAll(rows=>rows.slice(0,8).map(e=>[e.querySelector('[data-variant=soft]')?.dataset.tone,
      e.querySelector('strong').parentElement.querySelectorAll('button').length,
      Math.round(e.getBoundingClientRect().height)]))
    const control=rows.nth(1).getByRole('button').first()
    const before=await control.boundingBox()
    await control.hover()
    await pause(p)
    r.hoverMove=JSON.stringify(before)!==JSON.stringify(await control.boundingBox())
    await control.click()
    const dialog=p.getByRole('dialog')
    await dialog.waitFor({state:'visible'})
    r.dialog=await dialog.evaluate(d=>{
      const b=d.getBoundingClientRect()
      return {x:d.scrollWidth-d.clientWidth,off:Math.max(b.right-innerWidth,b.bottom-innerHeight,-b.left,-b.top,0),appeal:d.querySelectorAll('textarea').length}
    })
    await p.keyboard.press('Escape')
    await dialog.waitFor({state:'detached'})
    await pause(p)
    const trigger=rows.nth(7).getByRole('button').last()
    await trigger.click()
    const menu=p.getByRole('menu')
    await menu.first().waitFor()
    r.menu=await menu.first().evaluate(el=>{
      const b=el.getBoundingClientRect()
      return Math.max(b.right-innerWidth,b.bottom-innerHeight,-b.left,-b.top,0)
    })
    await p.keyboard.press('Escape')
    await menu.first().waitFor({state:'detached'})
    await pause(p)
  }
  if(r.top.scroll>2) {
    const [x,y]=await p.evaluate(()=>{const b=window.inspected.getBoundingClientRect();return [b.x+b.width*.53,b.y+b.height*.59]})
    await p.mouse.move(x,y)
    await p.mouse.wheel(0,-1e6); await pause(p)
    await p.mouse.wheel(0,Math.round(r.top.scroll/2));await pause(p)
    r.mid=await layout(p)
    for(let i=0;i<3;i++) {await p.mouse.wheel(0,1e6);await pause(p);await sleep(100)}
    r.bottom=await layout(p)
  }
}
async function main(){
 const lab=await start()
 try {
  lab.settings.count=96
  for(const [i,[width,height]] of sizes.entries()){
    const locale=[0,3,5].includes(i)?'zh':'en',theme=i%2?'light':'dark'
    const {p}=await setup(lab,'continuous',{width,height},locale,theme,width<=390)
    await p.addInitScript(()=>{window.shift=0;new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.shift+=e.value}).observe({type:'layout-shift',buffered:true})})
    p.setDefaultTimeout(3200)
    for(const [name,[path,selector='h1,h2,[role=region]']] of Object.entries(routes)){
      const n=lab.calls.length,r={width,height,locale,theme,name}
      results.push(r)
      try{
        const timer=performance.now()
        await p.goto(origin+'/workspace/'+path,{waitUntil:'domcontentloaded'})
        await p.locator('main').locator(selector).first().waitFor({state:'attached'})
        r.dom=Math.round(performance.now()-timer)
        await p.evaluate(()=>document.fonts.ready);await sleep(220)
        r.requests=aggregate(lab.calls.slice(n))
        if((width===960&&name==='shares')||(width===390&&name==='shares')||(width===1440&&name==='gallery'))
          await p.screenshot({path:out+'/'+name+width+'.png'})
        await inspect(p,name,r)
        const toggle=button(p,locale==='zh'?'收起侧栏':'Collapse sidebar')
        if(['shares','album','gallery'].includes(name)&&await toggle.isVisible()){
          await toggle.click();await sleep(260);r.compact=await layout(p)
          await button(p,locale==='zh'?'展开侧栏':'Expand sidebar').click();await sleep(260);r.expanded=await layout(p)
        }
        console.log(width,name,r.top,r.bottom?.top,r.dialog)
      }catch(e){
        r.error=e.message.split('\n')[0].slice(0,130)
        console.log('FAIL',width,name,r.error,await p.locator('main').innerText({timeout:500}).then(x=>x.slice(0,100)).catch(()=>'no main'))
      }
      save()
    }
    await p.context().close()
    if(process.argv[2]==='pilot')break
  }
  for(const r of results){
    const frames=[r.top,r.mid,r.bottom,r.compact,r.expanded].filter(Boolean)
    if(r.error||frames.some(f=>f.x>1||f.y>1||f.doc||f.h||f.over>1||f.badButtons||f.s!==r.top.s)
      ||(r.bottom&&Math.abs(r.bottom.top-r.bottom.scroll)>1)
      ||(r.badges&&(r.badges.map(b=>b[0]).join()!=='success,danger,warning,danger,neutral,warning,neutral,success'
        ||r.badges.some(b=>b[1]||b[2]!==r.badges[0][2])||r.menu>1||r.dialog.off>1||r.dialog.x>1||r.dialog.appeal!==1))){
      console.error('Review geometry:',r.name,r.width)
      process.exitCode=1
    }
  }
 }finally{await lab.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
