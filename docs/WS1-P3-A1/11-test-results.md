# 11　环境、运行与证据边界

## 基线

* GoFurry `develop`，`473cedbcca72f357ca2b8112496f48fd8e3c1e0a`，开始时已跟踪与未跟踪业务工作区干净。相关历史从 P2-A `0aa52ef`、P2-B `1f43902`、B1 `59ff6d2`、B2 `24eae76`、C `09b14b7` 到 C1。Admin `52fb4130267e700790ef7c7592e30f309b2cc684` 仅用跟踪文件的独立归档测试。Identity、identity-go、Notification 限直接契约和替身。没有修改正式服务或用户数据。
* Windows 10 19045 x64，Ryzen 7 5800H 8 核 16 线程，物理 RAM 约 31.4 GiB，初测可用约 12.2 GiB，工作盘余约 429.46 GB，系统盘约 163.42 GB。Go 1.27.5，Node 24.24.0，pnpm 12.29.0，PostgreSQL 18.6，Redis 8.2.1，Python 3.10、psycopg 3.3.9、psutil，Microsoft Edge 159.0.4402.78。浏览器使用单独无头进程。当前开发 Web 为本机代理和 Vite，依赖开发内网服务；API 压测连回环独立 PG/Redis。没有接入桌面交互、真实群、外部收件人或生产主机。
* 空间库 256 MiB shared_buffers、4 MiB work_mem、115 连接、每个并行 gather 最多 1 worker、statement_timeout 120 s、lock_timeout 12 s、fsync 开启、pg_stat_statements.track=all。脚本单独设置 5/25/30 s 等更低限额。API 独立实例的池上限为 5，见 05b。检查内存低于 3 GiB 或盘余不足 35 GiB 停止下一批，热测错误阈值 10/300，浏览器深滚有独立停机条件。机器共享，30 分钟低速负载与短测、S2 单会话写入部分重合，API 并发矩阵与百万导入错开。吞吐是样本，不宜用小差异做优化结论。

## 实际执行

|项目|命令或证据|结果|
|---|---|---|
|基础工具、Go 格式、vet、单元、Edge、TS|`fnm exec --using 24.24.0 task check:fast`|成功。包含 `go vet ./...`、`go test ./...`、三个应用 typecheck、Edge 21 与 Workspace 21。Go 无测试文件的包不计通过数。|
|SQL 源与生成|`task sql:check`，sqlc v1.31.1 diff|成功。|
|原生构建|`go -C services/api build -o <隔离输出> ./cmd/api`，`pnpm --filter @gofurry/web build`|成功。Web 构建含 Start 和 Workspace。浏览器构建提示见 06。未发布镜像。|
|Go race|`go test -race` 相关包，`go test -race -tags=integration ... ./internal/account`|见 [race](results/service/race.txt)。首次 TestSupportGateway 超时 5.19 s；同项两次复跑及原整包 79 个不同顶层测试全部通过。未削弱断言。该计数包含包内单元，不能说 79 项都是端到端。|
|新增审计探针|[脚本与具体参数](tools/service/README.md)，[资料](results/service/)|7 种冲突各 8 轮、进程退出重领、依赖故障、清理效率、混合请求、池、Redis 重启、pprof 摘要见 03b、05b。|
|PG|下方复跑顺序|真实 provision、106 版、前一版升级、注入失败、恢复、校验、计划、锁、时间模型。首次初始化遇 Windows 非 ASCII 模板路径和实验 YAML 参数校验，调整审计工具后成功。首次别名授权按设计失败，原脚本只接受 gofurry。注销 5 万故意测得预算超时，见 05。|
|Worker 与费用|[03](03-storage-and-cleanup.md)、[结果](results/edge/)|131 套合成文件，两轮本地 workerd/Miniflare；另用 Go 接收夹具及真实 PG 验账。Worker 测试 21 例与快速检查部分重叠，不加总。|
|Admin|`node docs/WS1-P3-A1/tools/edge/admin.mjs`|隔离 PG 三项真实迁移，角色、审计、处理器通过，GoFurry 上游为 httptest。|
|浏览器|[06 复跑命令](06-end-to-end-performance.md)、[数据](browser-results.json)|6 套 130 例通过；11 路由 × 7 视口，44 组长内容实滚。布局使用合成响应，10k 补真实 API 与 PG 适配器，媒体替身；真实开发仅低频抽样。深滚按保护阈值停在 1,968 张，未渲染 50,000 张。|

## 空间实验重现

用当前基线的空闲工作副本，从仓库根运行，PATH 使用 PostgreSQL 18 的 **bin**、项目 Go 及 Python。无现有 PG* 环境覆盖，确认新建的 .local/a1-db 不指向任何原有数据。脚本只认 127.0.0.1、独立随机端口、隔离集群标识和允许的临时库名。setup 若已有 owner.json 或 cluster 将拒绝。密码自动生成在忽略路径。测量会改写该审计副本 data 内的 JSON，留存基线后再跑。不要把 .local 放入交付。

```powershell
$env:PYTHONUTF8='1'
$env:PYTHONDONTWRITEBYTECODE='1'
$env:GOWORK='off'
$env:GOPRIVATE='github.com/librecosta/identity-go'
$tools='docs/WS1-P3-A1/tools/db'
function Invoke-AuditMeasure($name, [string[]]$params=@()) {
    python -u "$tools/$name.py" @params
    if ($LASTEXITCODE) { throw $name }
}
Invoke-AuditMeasure lab @('setup')
Invoke-AuditMeasure seed @('0','100')
Invoke-AuditMeasure space @('S0')
Invoke-AuditMeasure seed @('100','1000')
Invoke-AuditMeasure space @('S1')
Invoke-AuditMeasure recovery
Invoke-AuditMeasure plans
Invoke-AuditMeasure retention
Invoke-AuditMeasure dynamic
Invoke-AuditMeasure hot
Invoke-AuditMeasure upgrade
Invoke-AuditMeasure dispose
Invoke-AuditMeasure history
Invoke-AuditMeasure churn
Invoke-AuditMeasure churn_space
Invoke-AuditMeasure nested
Invoke-AuditMeasure nested_stock
Invoke-AuditMeasure cache
Invoke-AuditMeasure collisions
Invoke-AuditMeasure boundaries
Invoke-AuditMeasure s2start
Invoke-AuditMeasure seed @('1000','10000')
Invoke-AuditMeasure space @('S2')
Invoke-AuditMeasure pulse
Invoke-AuditMeasure postvac
Invoke-AuditMeasure lab @('stop')
```

`lab_restore` 是合成 S1 逻辑恢复，`lab_upgrade_next` 仅用于有数据升级和月循环。`auto_explain`、`pg_stat_statements`、`pgstattuple` 需要本地扩展。模拟迁移失败会出现一次预期的 rejected 提示，脚本会严格核对回滚和后续升级。账户对账复跑入口整合到 run.ps1 的 TestA1EdgeBook，实测使用独立服务夹具直接调用 accounting.mjs，收口脚本路径做过静态校验。若测量失败，不要覆盖部分数据继续冒充洁净样本。停库后只清理本轮新建的独立目录，确认路径、集群标识、进程已退出；不用任何共享库 reset。`observe.py --read-only-dev-catalog` 是可选开发目录统计，额外需要 PyYAML，不是压测步骤。`s2start` 的目标是记录扩容前基数，其他同集群实验插入之间会改变集群 WAL 差值。全量压测不可指向正常开发实例。

## 发布门槛建议

`.github/workflows/check.yml` 的 develop push/PR 为 fast。面向 master 的 release 会按条件复用对应 SHA 的 fast，否则补跑，另有 SQL diff、Web build、catalog 和有限的浏览器场景，collection 独立。镜像检查和发布属后续工作流。`task check:fast` 没有开启完整 account integration。建议 PR 按路径跑临界预算、重复确认、跨账户授权、版本替换和删除最小集；发布前跑一次空库与升级、运行时授权、工单和分享竞态、实 Worker、本地浏览器主链。完整体量、长时压测、恢复和断电演练低频执行。不要把云端计费实验或多小时压测强塞进每次文档变更。

未执行全仓 Docker/collection、生产镜像、远端压测、多区域网络、独立 Identity / Notification 全栈真实发信、真实飞书、真实 CDN 命中/计费、跨介质 PITR、有头 GPU 及数日 soak。未采集个人交互轨迹。已有测试文件、替身、真实数据库、真实服务和生产结论分别列示；没有用一个总通过数字替代分层证据。
