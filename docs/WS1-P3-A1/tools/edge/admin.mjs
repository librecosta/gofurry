// From GoFurry: node docs/WS1-P3-A1/tools/edge/admin.mjs
// Requires a sibling Admin checkout and PostgreSQL 18 tools on PATH or AUDIT_PG_BIN.
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { resolve, join, dirname } from 'node:path'
import { randomBytes } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, writeFileSync, realpathSync, rmSync, openSync, closeSync } from 'node:fs'

const root = resolve('.local/a1-edge')
mkdirSync(root,{recursive:true})
const scratch = mkdtempSync(join(root,'admin-'))
const repo = resolve('../admin')
const pg = tool => process.env.AUDIT_PG_BIN ? join(process.env.AUDIT_PG_BIN,tool) : tool
const env = {...process.env, GOWORK:'off', GOMAXPROCS:'2'}
for(const k of Object.keys(env))if(/^PG/i.test(k))delete env[k]
const run=(cmd,args,opts={})=>execFileSync(cmd,args,{cwd:scratch,env,windowsHide:true,encoding:'utf8', ...opts})
const tmp=createServer()
tmp.listen(0,'127.0.0.1')
await once(tmp,'listening')
const port=tmp.address().port
tmp.close()
const config=join(scratch,'isolated.yaml')
const ops=join(scratch,'maintenance.yaml')
const output=join(scratch,'.local','accounts.json')
const user='admin_acceptance'
const db='librecosta_admin_c3_records_test'
const pgScratch = mkdtempSync(join(tmpdir(),'gf-edge-admin-'))
const data=join(pgScratch,'data')
const owner=join(pgScratch,'bootstrap')
const password=randomBytes(24).toString('hex')
let started=false
const log=openSync(join(scratch,'start.log'),'a')
try{
  const sha=run('git',['-C',repo,'rev-parse','HEAD']).trim()
  console.log('Admin SHA',sha)
  const files=run('git',['-C',repo,'archive','--format=tar',sha,'services/api'],{encoding:'buffer',maxBuffer:32*1024*1024})
  run('tar',['-xf','-'],{input:files})
  writeFileSync(owner,password,{mode:0o600})
  const share = join(pgScratch, 'share')
  const localeArgs = []
  if (process.env.AUDIT_PG_BIN && process.platform === 'win32') {
    cpSync(resolve(process.env.AUDIT_PG_BIN, '../share'),share,{recursive:true})
    localeArgs.push('-L',share)
  }
  run(pg('initdb'),[...localeArgs,'-D',data,'-U',user,'--encoding=UTF8','--no-locale','--auth=scram-sha-256','--pwfile='+owner],{cwd:pgScratch})
  run(pg('pg_ctl'),['-D',data,'-l',join(pgScratch,'pg.log'),'-o','-h 127.0.0.1 -p '+port,'-w','start'],{stdio:['ignore',log,log],cwd:pgScratch})
  started=true
  run(pg('createdb'),['-h','127.0.0.1','-p',String(port),'-U',user,db],{env:{...env,PGPASSWORD:password}})
  const cfg=`database:
  host: "127.0.0.1"
  port: ${port}
  name: ${db}
  user: ${user}
  password: "${password}"
  ssl_mode: disable
  connect_timeout: 3s
  max_connections: 5
  min_connections: 0
  max_connection_lifetime: 30m
  max_connection_idle_time: 5m
`
  writeFileSync(ops,cfg,{mode:0o600})
  writeFileSync(config,cfg+`server:
  address: "127.0.0.1:18089"
deployment:
  region: CN
logging:
  level: info
  slow_request: 1s
auth:
  trusted_origins: ["http://127.0.0.1:18089"]
  session_lifetime: 12h
  kdf:
    memory_kib: 65536
    iterations: 3
    parallelism: 1
    concurrency: 2
`,{mode:0o600})
  const go=(...args)=>run('go',['-C','services/api',...args])
  console.log(run(pg('pg_ctl'),['--version']).trim(),run('go',['version']).trim())
  console.log(go('run','.','migrate','up','--config',ops,'--dir',join(scratch,'services/api/migrations')))
  console.log(go('test','-count=1','./internal/identity','./internal/handlers','./internal/gofurry'))
  const suite=(path,name,...args)=>{
    const out=go('test','-v','-count=1','-tags=integration','./internal/'+path,'-run','^'+name+'$','-args',...args)
    if(!out.includes('--- PASS: '+name)||out.includes('SKIP'))throw Error('Did not exercise '+name)
    console.log(out.split('\n').filter(l=>l.startsWith('--- PASS:')).join('\n'))
  }
  suite('identity','TestExportBrowserFixture','-identity-config',config,'-fixture-output',output)
  suite('handlers','TestProductAuthorizationAndOutcomeAudit','-product-config',config,'-product-fixture',output)
}catch(e){
  console.error(e.message.split('\n')[0],e.stdout?.toString()?.split('\n').filter(l=>l.includes('FAIL:')||l.includes('_test.go:')).slice(-5))
  process.exitCode=1
}finally{
  closeSync(log)
  if(started)run(pg('pg_ctl'),['-D',data,'-w','-m','fast','stop'])
  if(dirname(realpathSync(pgScratch))===realpathSync(tmpdir()))rmSync(pgScratch,{recursive:true})
  if(dirname(realpathSync(scratch))===realpathSync(root))rmSync(scratch,{recursive:true})
}
