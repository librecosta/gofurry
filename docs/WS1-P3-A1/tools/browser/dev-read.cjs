// Optional. Provide one pre-verified unprotected static *test* image, never a user resource.
// Read "page" to avoid visitor/download counters. Never log the link or grant.
const fs=require('node:fs')
const {out}=require('./fixture.cjs')
async function read(){
 const origin=process.env.LOCAL_QA_ORIGIN, slug=process.env.LOCAL_QA_STATIC_IMAGE
 if(!/^http:\/\/127\.0\.0\.\d{1,3}:\d{4,5}$/.test(origin)||!/^[a-f0-9]{52}$/.test(slug))throw Error()
 const times=[]
 for(let i=0;i<2;i++){
   const t=performance.now()
   const r=await fetch(origin+'/shared-access',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slug,action:'page',page:0}),signal:AbortSignal.timeout(9000),redirect:'error'})
   if(!r.ok)throw Error()
   const d=await r.json(),u=performance.now()
   if(d.kind!=='image'||d.items?.length!==1||d.endpoint!=='/shared-media')throw Error()
   const a=await fetch(origin+d.endpoint,{method:'POST',headers:{Authorization:'Bearer '+d.items[0].grant},signal:AbortSignal.timeout(14000),redirect:'error'})
   const h=performance.now()
   const b=await a.arrayBuffer()
   times.push({page:Math.round(u-t),mediaHeaders:Math.round(h-u),mediaFull:Math.round(performance.now()-u),bytes:b.byteLength,status:a.status})
 }
 fs.mkdirSync(out,{recursive:true})
 fs.writeFileSync(out+'/network.json',JSON.stringify(times))
}
read().catch(()=>{console.error('Expected a local server and an approved private QA fixture');process.exitCode=1})
