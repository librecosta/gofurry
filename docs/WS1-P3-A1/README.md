# GoFurry · WS1-P3-A1 技术审计资料包

基线 `473cedbcca72f357ca2b8112496f48fd8e3c1e0a`。本目录独立阅读；复跑需要相应源码、锁定工具和隔离数据库。数字是本机实验及注明假设的场景估计。不是生产负载承诺，也不包含修复。

## 阅读路线

1. [00 结论与前十项](00-executive-summary.md) → [10 全部 26 项与验收条件](10-findings-and-remediation.md) → [11 运行结果及复跑](11-test-results.md)。
2. 关注卡顿时先看 [06 浏览器端到端](06-end-to-end-performance.md)，再对照 [05 数据库](05-backend-performance.md) 与 [05b API、Redis、持续负载](05b-api-and-runtime.md)。浏览器的总时钟与分层探针不可横向相加。
3. 关注数据安全时看 [01 状态与事务](01-architecture-and-business-audit.md)、[04 会员和保留](04-membership-and-retention.md)、[07 权限与滥用](07-security-and-abuse.md)、[08 恢复与上线](08-reliability-and-operations.md)。
4. 关注增长时看 [02 表级生命周期](02-database-and-data-growth.md)、[03 对象成本](03-storage-and-cleanup.md)、[03b 清理与恢复](03b-cleanup.md)、[09 容量情景](09-capacity-and-cost-model.md)。

## 资料索引

* [findings.json](findings.json) 每条含 17 个字段。001–013 数据库与运营，201–204 服务端，301–306 浏览器，401–403 Edge 与控制面。MEASURED 为测量，REPRODUCED 为实际重现，CONFIRMED 为契约与代码确认，ESTIMATED 为模型，POTENTIAL 为尚待核验风险，BLOCKED 为条件限制。P0 会阻止上线，P1 应优先消除或有明确控制，P2 是具体局部问题，P3 为低风险远期建议。
* [benchmark-results.json](benchmark-results.json) 汇总数字、单位和证据路径。`data/` 含空间、迁移、锁、计划与月模拟，`results/service/` 包含 JSON Lines 和脱敏 pprof 摘要，`results/edge/` 为 Worker 与 Admin 对照，另有 [浏览器](browser-results.json)、[对象](edge-results.json)、[预检](preflight-results.json) 实测。JSONL 每行独立记录，部分文件第一行是基线。
* `figures/browser/` 保存三个合成样例截图。`tools/db/`、`tools/service/`、`tools/browser/`、`tools/edge/` 均为独立审计工具，不能接入应用启动。11 说明命令顺序，03、05b、06、07 补充专用参数。
* 原始 Go profile 仅在审计机器的 `.local/a1-service/`，浏览器追踪抽取值在 `.local/a1-browser/trace.json`，数据库诊断在 `.local/a1-db/`。本地临时目录不在包内，不要转发。无有效授权、用户原图、数据库导出、完整 HAR 或原始内存样本。
