# 隔离 Go 复跑

只在受控本机测试工作区运行。所有命令从 **GoFurry 仓库根目录** 执行。使用 Windows x64、PowerShell 7、Go 1.27.5（含可用 CGO/race 编译器）、已能解析项目 Go 依赖、PostgreSQL 18 原生二进制、带 redis-cli 的 Redis 8、Node 22+。默认使用当前工作区已有的相邻二进制目录，可以通过 `-PostgresBin` 和 `-RedisBin` 指定**程序目录**。没有数据库 URL 参数。勿指定现有数据目录。

```powershell
$tool = 'docs/WS1-P3-A1/tools/service/run.ps1'
pwsh -NoProfile -File $tool -Case TestAuditFaults
pwsh -NoProfile -File $tool -Case TestAuditAPI
pwsh -NoProfile -File $tool -Case TestAuditAPIAdmitted
pwsh -NoProfile -File $tool -Case TestAuditPoolPressure
pwsh -NoProfile -File $tool -Case TestAuditRedisRestart
pwsh -NoProfile -File $tool -Case TestAuditBudget
pwsh -NoProfile -File $tool -Case TestAuditCleanup
pwsh -NoProfile -File $tool -Case TestAuditRecovery
pwsh -NoProfile -File $tool -Case TestAuditAttachments
pwsh -NoProfile -File $tool -Case TestAuditRaces
pwsh -NoProfile -File $tool -Case Race
pwsh -NoProfile -File $tool -Case TestAuditSoak
node docs/WS1-P3-A1/tools/service/recovery.mjs
```

- **每次只选一项**。每次启动包装脚本都创建新的 `.local/service-audit-<随机后缀>`，不读取已运行的数据库配置。单次完整复跑可选 `-Case All`，复用一个临时实例，不含浏览器服务、Redis 重启和额外准入对照。保守预留 2 GiB 可用内存和 3 GiB 磁盘（含已缓存依赖的前提）。确认 31383/31384/31385 本机端口未占用，不设置任何 PG* 环境变量。磁盘、内存或其他项目负载异常时用 Ctrl+C 结束，不加压共享设施。
- PostgreSQL 在独立工作目录用 initdb、UTF8、C locale、随机本地密码，64 MiB shared_buffers，40 连接，Go 服务池 5，独立 Redis 64 MiB noeviction 不持久化。Windows 非 ASCII 安装路径通过一次性目录联接传递 initdb 共享模板，仅移除这次创建的联接。脚本调用正式迁移和 Go `-overlay`，不复制用户数据库。不修改仓库内真实 Go 包。新合成账号使用项目身份测试夹具。序号、各批规模、请求模式固定；UUID、时间、会话、调度及注入延迟的实测误差自然变化。
- 仅 `TestAuditReadServer` 另启 127.0.0.1:31385 的只读测试适配器，最多 25 分钟。浏览器代理端在回环内设置 `X-Audit-Fixture: browser`，不携带浏览器 Origin，路由采用 `audit_read.test.go.txt` 的硬编码白名单，albums POST 只取列表。自动创建 10k 合成资源。此入口只能供该合成服务，禁止公网绑定或代理到真实凭据。提前停止可在此次脚本打印的独立目录创建空文件 `stop-browser`。重叠请求的 SQL 时间和调用数字段可能互相包含，禁止对并发请求直接求和。
- `TestAuditAPI` 固定 10k 和 50×61 图片元信息，GOMAXPROCS=3，最大 100 路访客模拟，只测 CPU/数据库和授权。新样本账号的近期上传数会影响准入，速度较慢的机器可能超过 63 s 窗口。`TestAuditAPIAdmitted` 额外等待 65 秒并将上传降至每档每用户 2 个，避免达到同时 8 个 pending 的上限。两种结果以逐组 status 为准，不能只读 go test 的 PASS。签发后没有上传实际媒体。测试网关和授权串只使用合成数据。
- `TestAuditRedisRestart` 会实际停止并重启本次生成随机口令的 31384 专用无持久化 Redis 验证在途登录和共享限流状态消失。不可用于已有 Redis、业务配置或开发实例。
- `TestAuditRaces` 用 -race，子进程在领取成功后主动以 23 退出，父进程必须验证恢复。`Race` 执行未注入任何代码的包级 `go test -race -count=1 -tags=integration -timeout 3m -v ./internal/account -args -account-config $cfg`。另在 services/api 运行 `go test -race -count=1 ./internal/gallery ./internal/account ./internal/support ./internal/storage ./routers`。`TestAuditSoak` 每 250 ms 一次，30 分钟，40 分钟安全截止。其他测试使用更短的请求/任务截止。该包装脚本将各组顺序运行，报告中的原始短测与低频 soak 另有时间重叠。
- `recovery.mjs` 只计算到期排队，不访问磁盘数据库或网络。每档 5/20/25/30 组每分钟，到期后每 60 s 最多 50 次领取，以第 6 个调度刻度复查。到达率不低于 25 时只算旧队列完成时间，`steady_min=null`。边缘服务及网络时延不在模型内。
- `finally` 只停止本次启动的进程。脚本不递归删除目录，便于复核。重跑后只保留脱敏指标。确认本次临时服务已退出、路径在 `.local` 下且为本次输出，再清理该独立目录；不要复制至正式文档。**禁止分享**临时 YAML、口令、服务器日志、PG 数据、原始响应或 pprof 二进制。输出脚本及测试仅限本地审计。官方报告只保留脱敏摘要及结果。
- 复跑画像用 `go tool pprof -top -nodecount=15 <本次文件.pprof>` 或 `go tool pprof -top -cum -nodecount=20 <本次文件.pprof>`，无须监听调试端口。JSONL 时延基准为微秒，除非字段名指定 ms、ns 或 s。RSS 是 Windows 进程 WorkingSet，handles 是进程句柄总数，不能当作 POSIX 打开文件数。小组的 20 ms 定时采样可能为 0，P95 以下按最近秩计算，少于 1,000 个样本不计算 P99。
