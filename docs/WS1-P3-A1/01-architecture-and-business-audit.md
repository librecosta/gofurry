# 01　架构、业务链与一致性

基线为 GoFurry `473cedb`。以下将 `services/api/internal/` 简写为 `I/`，`services/api/migrations/` 为 `M/`，`I/database/queries/` 为 `Q/`。本轮只读正式实现。流程表是代码结论，测试覆盖另列，不能按表格行数计算通过率。

## 权威与控制流

```mermaid
flowchart LR
  W[Workspace / Main] -->|同源会话、元数据| A[Fiber / account]
  A -->|authorize / 同步 / 邮件| ID[Identity SDK + Identity]
  ID -->|单次邮件投递| N[Notification]
  A -->|锁、预留、版本、工单| DB[(PostgreSQL)]
  A -->|准入| R[(Redis)]
  A -->|短期分变体授权| W
  W -->|上传 / 下载字节| E[Edge Worker]
  E --> O[(私有 R2)]
  E -->|按变体回执| W
  W -->|complete| A
  AD[Admin Gateway] -->|管理凭据和人员| A
  DB -->|到期、义务、租约| BG[API 内维护循环]
  BG -->|回收与复扫| O
  BG -->|受控摘要| F[飞书]
  BG --> ID
```

对外访问走 Main 受信代理与应用授权。开发交付路径与远端 Worker 的网络、缓存和签名基准不可混合。API 没有承担生产图片字节中转。数据库事务能决定引用与费用，不能涵盖已写入对象、用户磁盘或第三方投递。账号身份以产品账户为准，UI 中的 UID、展示名或链接均不能替代权限。

|链路|实现与判定点|重试、异常和实测入口|
|---|---|---|
|01 登录、初始加载|`I/account/login.go`、`session.go`、`http.go:217–304`，Workspace `src/app/App.tsx`。在线授权在事务外，锁内复核代次与有效性。|旧标签可能收到 session_changed，权威不可用应明确失败。见 05b、06 的有无会话组。|
|02 等级与余额|`users.membership_tier → storage_policy → Q/gallery_storage.sql`；原图、预留、本周确认及在途分开。|PG 与 API 同源。等级由产品维护，Identity 不按请求返回计费真值。|
|03 首屏与游标|`I/gallery/search.go → Q/gallery_search.sql:1–65`，先取 ID，再批量补资料和标签。|每页有界，统计、名称等排序仍可扫描整库。见 05 的普通与缓存计划对照。|
|04 上传|`packages/browser/gallery-image.ts → I/gallery/uploads.go → authorization.go → Edge → complete.go`。原图、缩略、预览分别上传。|15 分钟写、30 分钟确认。已提交后的重试读原结果。多变体部分失败见 03。|
|05 替换|`Q/gallery_storage.sql:119–142`、`Q/gallery_images.sql`，旧 content、字节、用户、未进回收站等共同控制 CAS，旧对象单独排队。|保留逻辑图片及其编辑，原分享不会自动指向新内容。仅存储增量预留，周流量按整张算。|
|06 展示|`I/gallery/images.go:20`，私人展示授权 10 分钟，变体与版本绑定。|缩略丢失不应该变为原图兜底。对象差异不会自动调账。|
|07 原图与导出|私人原图 5 分钟。`I/gallery/lifecycle.go`、`M/202612290002_manifest_lookup.sql`、`apps/workspace/src/features/resources/export.ts:145`。|逐页 revision 核验、保留态单独授权。清单不是二进制备份。|
|08 整理|`I/gallery/{folders,tags,manage,search}.go` 和 `Q/gallery*.sql`，批量 ID、owner、更新时间、目录祖先约束。|标签与相册只加引用。层次批量移动和删除同一账户串行。|
|09 相册|`M/202612310002_collections.sql:80–132`，成员主键、owner 复合外键、封面引用、版本和 rank。|添加幂等，删除解除关系与相册链接，不删原图。|
|10 分享|`I/gallery/collections.go:70–150,256–346`，`M/202612310003_share_governance.sql:96–234`。Gate 先查，Visit 在锁内再判断；密码证明 30 分钟绑定版本。|访问记录为 visit 次数，下载为单资源授权次数。已签发访客授权可存活 90 秒，客户端既有字节无法收回。|
|11 动态集合|`share_scope → share_sync → share_members`，保留已有成员并限制新增，分级、blocked、平台限制独立。|管理列表反映最近一次同步。高频重算和大范围耗时见 05。|
|12 下载、转存|`Q/collections.sql:10–25`，客户端接收允许版本，复用普通上传，意图附可重验的来源。|接收者独立计费。来源中止使最终校验失败。相册关联是后续动作，失败应保留图库已入账图片。|
|13 回收站|`M/202612280004_gallery_lifecycle.sql:185–298`，先验证范围及签名，逻辑删除、扣账与不可变清理键同事务。|720 小时按用户删除时间，手动永久删除另需快照。路径恢复与待清理分离。|
|14 保护与超额|`gallery_plan → gallery_review → storage_reminders`，见 04。|持续超额只选候选并提醒。触发器不具备 R2 删除权。|
|15 举报、治理、申诉|`I/account/support.go`、`M/202612310003_share_governance.sql:285–483`、Admin 工单。目标版本、同账号摘要、审批人和恢复历史独立。|工单状态不直接改变权限。新授权要再验，举报元数据不锁死原图删除。见 07。|
|16 注销|`I/account/lifecycle.go:14–167`，deleting 终止会话，deleted 先入清理，工作清空才 ACK。主动关闭另经 close_at。|墓碑防乱序，物理任务滞留会延后 ACK。大库事务超时见 05。|
|17 消息|`I/account/storage_mail.go`、`I/support/{service,feishu}.go`、`Q/publications.sql`。站内事件、邮件义务、群提醒相互独立。|幂等字段、尝试次数、失租处理见 04、08。仅上游接收不能证明收件。|
|18 维护|`I/account/lifecycle.go:225`、`Q/gallery_cleanup.sql`，另有 support 循环。|分页、SKIP LOCKED、重试有边界，串行时间箱与积压不等价于每分钟都有足额处理能力。见 03b、08。|

## 关键状态机

```mermaid
stateDiagram-v2
  [*] --> Pending: 预留并签发
  Pending --> Confirmed: 三份回执和重新核额
  Pending --> Retired: 取消、到期或拒绝
  Confirmed --> Trash: 用户移入回收站
  Trash --> Confirmed: 重新校验恢复
  Confirmed --> Held: 超额选中
  Held --> Confirmed: 额度恢复或重排
  Trash --> Retired: 720h 或手动快照确认
  Confirmed --> Retired: 主动永久删除、旧版本替换或注销
  Retired --> Claimed: 无有效引用且租约到期
  Claimed --> Claimed: 失败重试
  Claimed --> Recheck: 第一次成功
  Recheck --> [*]: 五分钟后复扫且租约相符
```

图中 Confirmed、Trash、Held 是同一已确认内容的逻辑视图。替换另起 pending，提交事务同时生成新版本与旧版清理工作。注销是独立生命周期，覆盖账户下仍有物理键的对象。没有从 Held 按超额日数直接转永久删除的边。

## 并发与失败清单

普通账户写入先 `LockLifecycle FOR UPDATE`，再 `LockSession`，锁内检查授权代次与 gallery_review。访客不依赖所有者浏览器，通过分享行锁、版本与范围复核。治理依次锁工单、生命周期、指定链接和必要相关链接。跨账户导入还触及来源分享行，尤其要看跨账户锁等待和重试。维护侧分清领取租约和物理删除，避免外部慢请求占数据库长事务。按账户串行避免部分交错，也会把读放在写后排队。另以 [TestAuditRaces](results/service/races.jsonl) 和 -race 各跑八轮相册、替换、访问、撤销、到期、注销与治理交错，结果见 [05b 第六节](05b-api-and-runtime.md)。

[双连接记录](data/collisions.json)在恢复库独立账户上以两个运行时角色会话，先取得锁，延后约 120 ms 提交。每组都用 pg_blocking_pids 确认确实阻塞。等待者 129–140 ms **含人为等待**。检验顺序与最终结果，不作为正常延迟。治理直接调用 apply_decision，未测试外侧 HTTP 重放。

|场景|证据范围|结果或剩余风险|
|---|---|---|
|撤销与授权、访客与编辑|双连接|撤销先提交则旧授权结果为空，先读可见 19 项、随后编辑推进版本至 2。|
|转存与来源被限|双连接|share_import_valid 从 true 变 false。覆盖最终门禁函数，不等同于完整传输中断。|
|限制与编辑互换先后|双连接两组|晚编辑被拒，晚处置旧版本返回 false。|
|相册删除与添加、目录移入回收站与批量移动|双连接|删除后 add 返回 gallery_changed，移动前目标合法性检查为 false，未向已删除目录写入。|
|同哈希、不同哈希、最后余额并发|Go 集成 TestConcurrentGalleryReservations、TestStorageEntitlements、TestStorageProtectionLimitRace|锁内二次检查及最后一个周名额竞争。详见 05b 的验证边界。|
|申请后降级、跨周确认|TestGalleryImageOwnershipAndDowngrade、TestStorageWeekRollover、TestGalleryReplacementDowngrade|预算不适用时不发布，确认周重算。|
|确认重复、取消、已删除、替换与移除|TestGalleryComplete、TestConfirmCancelRace、TestTrashCompetesWithPublication、TestGalleryReplacement|查旧状态与旧 Content ID，事务失败不把新内容挂回失效图片。|
|批处理版本与状态竞争、恢复与永久删除、过期与恢复|TestGalleryBatchRaces、TestTrashConfirmationAndRestoreRaces、TestTrashRestoreAndExpiry|以锁、范围、快照复核，实测结果只覆盖测试内交错。|
|替换与动态同步|TestAuditRaces、changed_bytes、share_sync 及 TestShareSyncAndRestore|旧 pinned 不等于新内容，触发器封锁旧项。未穷举事务与客户端重试的全部交错。|
|注销与确认|TestAuditRaces 的八次注销先行、TestProvisionAndDispose 和注销预算探针|已确认和待确认都入队。未在真实 Identity 运行竞态，审批、头像、网络会增加耗时。|

`03` 和 `03b` 按物理状态拆分故障。未写或部分写依赖意图到期与两扫，落库失败不能把 Worker 回执当发布完成；提交后失联要查状态再重试。反方向，已确认后外部缺物不会由预留或清理查询自动修复。数据库内已验证字节平衡≠对象可读。`08` 说明恢复前必须停掉哪些动作。

## 有实际维护成本的边界

* `share_command/share_visit/share_import_valid` 同处治理迁移，存在多处 active/paused、过期、扩权和人数计算。当前重用 share_locked、share_members 很重要。下一轮先给匿名展示、下载、转存和恢复共用同一组契约样例，避免重写历史迁移。
* 控制器把原始业务错误转 HTTP，SQL 和 Go 分担规则。`I/gallery/collections.go:139` 只转换已知异常。超时只到通用 503 时，UI 无法区分热点排队和失效链接。优先补按阶段错误计数。
* 名称搜索、总计、授予存在性判定耦合；`GalleryImages` 同时适配多种排序与统计。通用计划实测会改变成本，不能仅凭 SQL 行数拆分。前端多选、滚动与重复 DOM 的成本见 06。
* `gallery_images` 与 `gallery_uploads` 共同维持环境和 provenance。缩减重复 JSONB 必须先保留替换、删除、原图授权必要字段。原图真实字节和摘要不可通过重建一个空清单恢复。
* 编译没有 Go 包循环。未以方法长度或尚在支持的兼容分支推定死代码，也没有足够证据要求替换服务架构。优先做基于行为的优化与故障恢复。
