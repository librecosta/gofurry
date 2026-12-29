// Use the app's real volume partitioner, then exercise the exact local Go limiter in memory.
import { resolve, join, dirname } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const dir = resolve('.local/a1-edge')
mkdirSync(dir,{recursive:true})
const path = resolve('apps/workspace/src/features/resources/volume.ts')
const { build } = createRequire(resolve('apps/workspace/package.json'))('vite')
await build({
  root:dirname(path), configFile:false, publicDir:false, logLevel:'error',
  build:{
    outDir:dir, emptyOutDir:false,
    lib:{entry:path,formats:['es'],fileName:()=> 'volume.mjs'}
  }
})
const { volumeEnd } = await import(pathToFileURL(join(dir,'volume.mjs')))
const overlay = join(dir,'window.overlay.json')
writeFileSync(overlay, JSON.stringify({Replace:{
  [resolve('services/api/internal/middleware/a1_window_test.go')]:resolve('docs/WS1-P3-A1/tools/edge/window_test.go')
}}))
for(const n of [100,144]){
  const items = Array.from({length:n},()=>({bytes:32768}))
  const counts = [Math.ceil(n/36)]
  for(let pos=0;pos<n;){
    const end=volumeEnd(items,pos)
    if(end<=pos)throw Error('Empty volume')
    counts.push(end-pos)
    pos=end
  }
  console.log('items='+n,'page_requests='+counts[0],'volumes='+counts.slice(1).join(','))
  console.log(execFileSync('go',[
    '-C','services/api','test','-overlay='+overlay,'-count=1','-v','./internal/middleware',
    '-run','^(TestA1DownloadVolumes|TestPublicReadAdmission)$'
  ],{encoding:'utf8',windowsHide:true,env:{...process.env,GOMAXPROCS:'2',AUDIT_VOLUME_COUNTS:counts.join(',')}}).trim())
}
