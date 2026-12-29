// Run only after the service lab and local Edge probe. No listener or live accounts.
import { resolve, join } from 'node:path'
import { existsSync, writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const dir=resolve('.local/a1-edge')
const lab=resolve(process.env.AUDIT_DIR ?? '.')
assert.equal(resolve(lab,'..'),resolve('.local'))
assert.match(lab.slice(resolve('.local').length+1),/^service-audit-[a-f0-9]{32}$/)
const cfg=join(lab,'audit.yaml')
const manifests=join(dir,'manifests.json')
if (!existsSync(cfg)||!existsSync(manifests))throw Error('Needs isolated gofurry_account_test, Redis and probe manifests')
const overlay=join(dir,'accounting.overlay.json')
writeFileSync(overlay,JSON.stringify({Replace:{
  [resolve('services/api/internal/account/a1_edge_book_test.go')]:resolve('docs/WS1-P3-A1/tools/edge/accounting_test.go')
}}))
const src=JSON.parse(readFileSync(join(dir,'edge-results.json')))
const log=execFileSync('go',[
  '-C','services/api','test','-tags=integration','-overlay='+overlay,'-count=1','-timeout=4m',
  '-v','./internal/account','-run','^TestA1EdgeBook$','-args','-account-config',cfg
],{encoding:'utf8',windowsHide:true,env:{...process.env,GOMAXPROCS:'2',AUDIT_MANIFESTS:manifests}})
const lines=log.split(/\r?\n/)
assert(log.includes('--- PASS: TestA1EdgeBook'))
const measured=lines.filter(s=>s.startsWith('accounting ')).map((s,i)=>{
  const [,index,name,before,charge,week,after]=s.split(' ')
  assert.equal(i,Number(index))
  assert.equal(src.samples[i].name,name)
  assert.equal(src.samples[i].original,Number(charge))
  return {name,reserved:Number(before),usedDelta:Number(charge),weekDelta:Number(week),remainingReserve:Number(after)}
})
assert.equal(measured.length,src.samples.length)
const totals={samples:measured.length,accounts:Math.ceil(measured.length/50),
  usedDelta:measured.reduce((s,m)=>s+m.usedDelta,0),weekDelta:measured.reduce((s,m)=>s+m.weekDelta,0)}
assert.equal(totals.usedDelta,src.totals.original)
const statements=Object.fromEntries(lines.filter(s=>s.startsWith('sql ')).flatMap(s=>s.split(' ').slice(1)).map(part=>{
  const [k,v]=part.split('=')
  return [k,Number(v)]
}))
console.log(statements)
console.log(lines.filter(l=>l.startsWith('settled ')||l.startsWith('--- PASS:')).join('\n'))
console.log(totals)
writeFileSync(join(dir,'accounting.json'),JSON.stringify({totals,statements,measured},null,2)+'\n')
