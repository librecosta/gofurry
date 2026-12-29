param(
 [ValidateSet('TestAuditAPI','TestAuditSoak','TestAuditCleanup','TestAuditReadServer','TestAuditRecovery','TestAuditFaults','TestAuditRaces','TestAuditAttachments','TestAuditBudget','TestAuditAPIAdmitted','TestAuditPoolPressure','TestAuditRedisRestart','TestA1EdgeBook','Race','All')]
 [string]$Case='TestAuditFaults',
 [string]$PostgresBin='../identity/dev-services/postgres/bin',
 [string]$RedisBin='../identity/dev-services/redisbin'
)
# Run with pwsh from the GoFurry repository root. No existing database accepted.
$ErrorActionPreference='Stop'
if (!(Test-Path 'services/api/go.mod')){ throw 'Run from GoFurry root' }
if (Get-ChildItem Env:PG*){throw 'Do not supply PG* variables'}
$folder=Join-Path '.local' ('service-audit-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $folder -ErrorAction Stop | Out-Null
$ErrorActionPreference='Stop'
$env:GOMAXPROCS="3"
$env:GOWORK='off'
$env:GOFLAGS='-p=3'
$env:GOPRIVATE='github.com/librecosta/identity-go'
$env:GONOSUMDB=$env:GOPRIVATE
$env:GONOPROXY=$env:GOPRIVATE
$dir=(Resolve-Path $folder).Path
$db=Join-Path $dir 'pg'
$pg=(Resolve-Path $PostgresBin).Path
$rs=(Resolve-Path $RedisBin).Path
$cfg=Join-Path $dir 'audit.yaml'
$env:AUDIT_DIR=$dir
$overlay=Join-Path $dir 'overlay.json'

$env:AUDIT_BENCH_GATE=$null
$env:AUDIT_EXIT_OWNER=$null
$env:AUDIT_ADMITTED=$null
Copy-Item "$PSScriptRoot/*.go.txt" $dir
Get-ChildItem "$dir/*.go.txt" | Rename-Item -NewName {$_.Name.Substring(0, $_.Name.Length-4)}
$here=(Get-Location).Path
$started=$false
$redisStarted=$false
try {
if ((Test-Path $db) -or (Get-NetTCPConnection -State Listen -LocalPort 31383,31384,31385 -ErrorAction SilentlyContinue)) {throw 'Need unused audit data directory and ports'}
$pw=[guid]::NewGuid().ToString('N')
$rpw=[guid]::NewGuid().ToString('N')

$pw | Set-Content "$dir/pw" -Encoding utf8
@"
server:
  address: 127.0.0.1:31385
logging:
  slow_request: 1s
database:
  host: 127.0.0.1
  port: 31383
  name: gofurry_account_test
  user: audit_fixture
  password: "$pw"
  ssl_mode: disable
  connect_timeout: 3s
  max_connections: 5
  min_connections: 0
  max_connection_lifetime: 30m
  max_connection_idle_time: 5m
redis:
  address: 127.0.0.1:31384
  password: "$rpw"
"@ | Set-Content $cfg -Encoding utf8
@"
bind 127.0.0.1
port 31384
requirepass $rpw
appendonly no
save ""
maxmemory 64mb
maxmemory-policy noeviction
"@ | Set-Content "$dir/redis.conf" -Encoding utf8
Push-Location $dir
$src=Join-Path $env:TEMP ('audit-pgshare-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Junction -Path $src -Target (Resolve-Path "$pg/../share").Path | Out-Null
try { & "$pg/initdb.exe" -D pg -L $src -U audit_fixture -A scram-sha-256 --encoding=UTF8 --locale=C --pwfile pw --no-sync } finally { (Get-Item $src).Delete() }
if ($LASTEXITCODE){throw 'init failed'}
& "$pg/pg_ctl.exe" -D pg -o "-p 31383 -h 127.0.0.1 -c shared_buffers=64MB -c max_connections=40" -w -t 25 -l pg.log start
Pop-Location
if ($LASTEXITCODE){throw 'start failed'}
$started=$true
$env:PGPASSWORD=$pw
& "$pg/createdb.exe" -U audit_fixture -h 127.0.0.1 -p 31383 gofurry_account_test
$env:PGPASSWORD=$null
if ($LASTEXITCODE){throw 'create failed'}
$proc=Start-Process -PassThru -FilePath "$rs/redis-server.exe" -ArgumentList 'redis.conf' -WorkingDirectory $dir -WindowStyle Hidden -RedirectStandardOutput "$dir/redis.log" -RedirectStandardError "$dir/redis-error.log"
Start-Sleep -Milliseconds 500
if ($proc.HasExited){ throw 'Redis failed to start' }
$redisStarted=$true
Set-Location services/api
go run ./cmd/api migrate up --config $cfg --dir migrations *> "$dir/migrate.log"
Get-Content "$dir/migrate.log" -Tail 6
if ($LASTEXITCODE){ throw 'Migration failed' }
Set-Location $here
$replace=@{}
Get-ChildItem "$dir/*.test.go" | ForEach-Object {
 $name=$_.Name.Replace('.test.go','_test.go')
 $replace[(Join-Path (Resolve-Path 'services/api/internal/account').Path $name)]=$_.FullName
}
$replace[(Join-Path (Resolve-Path 'services/api/internal/support').Path 'ticket_probe_test.go')]="$dir/ticket.probe.go"
@{Replace=$replace}|ConvertTo-Json|Set-Content -Encoding utf8 $overlay
Set-Location services/api

$env:CGO_ENABLED='1'
if ($Case -eq 'TestAuditRedisRestart'){
$restart=Start-Job -ArgumentList $dir,$rs -ScriptBlock {
 param($wd,$redisBin)
 $ErrorActionPreference='Stop'
 if((Split-Path (Split-Path $wd -Parent) -Leaf) -ne '.local'){throw 'invalid fixture'}
 $conf=Get-Content -LiteralPath (Join-Path $wd 'redis.conf')
 if('save ""' -notin $conf -or 'appendonly no' -notin $conf -or 'port 31384' -notin $conf -or 'bind 127.0.0.1' -notin $conf){throw 'invalid Redis fixture'}
 $env:REDISCLI_AUTH=(($conf|Where-Object {$_ -match '^requirepass [a-f0-9]{32}$'}) -split ' ')[1]
 if(!$env:REDISCLI_AUTH){throw 'missing generated password'}
 $limit=(Get-Date).AddSeconds(60)
 while(!(Test-Path "$wd/restart.ready")){
   if((Get-Date) -gt $limit){throw 'test not ready'}
   Start-Sleep -Milliseconds 100
 }
 if((& "$redisBin/redis-cli.exe" -h 127.0.0.1 -p 31384 ping) -ne 'PONG'){throw 'fixture not reachable'}
 & "$redisBin/redis-cli.exe" -h 127.0.0.1 -p 31384 shutdown nosave
 Start-Sleep -Milliseconds 700
 $newProc=Start-Process -PassThru -FilePath "$redisBin/redis-server.exe" -ArgumentList 'redis.conf' -WorkingDirectory $wd -WindowStyle Hidden -RedirectStandardOutput "$wd/new-redis.log" -RedirectStandardError "$wd/new-redis-error.log"
 Start-Sleep -Milliseconds 650
 if ($newProc.HasExited -or (& "$redisBin/redis-cli.exe" -h 127.0.0.1 -p 31384 ping) -ne 'PONG'){throw 'fixture did not recover'}
 Set-Content -LiteralPath "$wd/restart.done" -Value ready
 $newProc.Id
}

}
if ($Case -in 'Race','All'){
 go test -race -tags=integration -v -count=1 -timeout 3m ./internal/account -args -account-config $cfg *> "$dir/race.log"
 if ($LASTEXITCODE){throw 'Race suite failed'}
}
if ($Case -eq 'All'){
 $Cases=@('TestAuditFaults','TestAuditCleanup','TestAuditAPI','TestAuditRecovery','TestAuditRaces','TestAuditAttachments','TestAuditBudget','TestAuditPoolPressure','TestAuditSoak')
} elseif ($Case -eq 'Race'){ $Cases=@() } else { $Cases=@($Case) }
foreach ($Name in $Cases) {
 Write-Host "Running $Name under $dir"
 if ($Name -eq 'TestA1EdgeBook') {
  Push-Location $here
  try {
    node docs/WS1-P3-A1/tools/edge/accounting.mjs
    if ($LASTEXITCODE){throw 'Edge accounting failed'}
  } finally {Pop-Location}
  continue
 }
 if ($Name -eq 'TestAuditAttachments'){
  go test -overlay $overlay -tags=integration -v -count=1 -timeout 1m -run "^$Name$" ./internal/support *> "$dir/$Name.log"
 } else {
  $suite=$Name
  $opts=@()
  if ($Name -eq 'TestAuditRaces') { $opts=@('-race') }
  if ($Name -eq 'TestAuditAPIAdmitted') { $suite='TestAuditAPI'; $env:AUDIT_ADMITTED='yes' }
  go test @opts -overlay $overlay -tags=integration -v -count=1 -timeout 40m -run "^$suite$" ./internal/account -args -account-config $cfg *> "$dir/$Name.log"
 }
 if ($LASTEXITCODE){throw "$Name failed"}
 if ($Case -eq 'TestAuditRedisRestart'){Receive-Job -Job $restart -Wait -AutoRemoveJob | Out-Null}
}
} finally {
 Set-Location $here
 if ($redisStarted -and (!$proc.HasExited -or $Case -eq 'TestAuditRedisRestart')) {
  $saved=$env:REDISCLI_AUTH
  $env:REDISCLI_AUTH=$rpw
  try{ & "$rs/redis-cli.exe" -h 127.0.0.1 -p 31384 shutdown nosave }finally{ $env:REDISCLI_AUTH=$saved }
 }
 if ($started) {
  Push-Location $dir
  try{ & "$pg/pg_ctl.exe" -D pg -m fast -w stop }finally{Pop-Location}
 }
 Write-Host "Private local output in $dir. Do not publish this directory."
}
