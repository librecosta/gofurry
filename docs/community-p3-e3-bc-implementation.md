# COMMUNITY-P3-E3-B/C 实施与本地验收

2026-12-31 · GoFurry 与 LibreCosta Admin · 本地 develop

## 范围与数据

GoFurry 拥有产品状态和内容判定，Admin 通过已有 Management API 发起操作。没有改动 Identity、会员、内容签署、私人资源归属或 Workspace 原有单独分享处置。公共社区资料和评价统一适用 SFW 要求。NSFW 开关只影响资源访问。未增加自动审核、处罚叠加或发布前审批。

GoFurry 的 `services/api/migrations/` 新增两项，本地 `gofurry_cp0` 已备份，Goose 已记录两项为 applied。Admin 无迁移。

|文件|作用|
|---|---|
|`202612310031_moderation.sql`|保留旧限制历史，增加产品状态、处置事件、资料版本和证据、申诉关联，更新公开投影、评价状态、工单及消息函数。|
|`202612310032_moderation_support.sql`|补齐图片摘要回收、分享昵称投影、申诉附件与结果通知、处置校验和管理查询。|

旧 `community_limits` 只约束部分互动。本地 1 条记录已过期，0 条有效。迁移遇到有效或永久记录会中止，须按原范围复核、等待到期或由有权人员明确处理后重试。归档表 `archived_community_limits` 保留历史，无运行时双读。支持工单自身的限制和分享治理仍然独立。

`product_status` 每个内部用户和产品至多一行，引用 `moderation_events`。无行默认为正常。`effective_products` 和 `service_status` 按数据库当前时间判断到期，保留原事件版本。冻结人工解除，封禁支持指定时间或永久。变更在账号锁下校验 revision、当前状态及关联工单，复用操作回执，处置与系统通知同事务提交。只在执行变更时产生通知，自然到期无需任务，也不额外推送。用户可见说明和内部备注分开。

## 生效边界

|产品|冻结|封禁|始终保留的能力（仍受原账号安全规则约束）|
|---|---|---|---|
|Main|阻止新增或扩大公开互动，历史内容照常公开|另外暂停公开主页、关系展示、贡献署名和正常评价统计，适用文字评价返回锁|浏览、个人中心、撤回、删除、缩小公开范围、支持和申诉|
|Start|账号菜单显示状态|同冻结|本机配置、快捷方式、公共访问。当前未找到独立受保护的 Start 在线写入，图库调用按 Workspace 处理|
|Workspace|限制新增云端写入，包括上传授权与确认，暂停已有分享的公开访问|同冻结|合法私人资源读取和下载、容量、删除、分享撤回及支持|

正常状态沿用既有功能。各产品独立。解封后重新依据当前账号、资料、原始偏好、单条处置、分享状态及有效期计算。不会恢复用户已删除的内容或关系。服务端入口包括 `internal/account/community.go`、`internal/gallery/service_status.go`、`routers/url.go`、`internal/database/queries/` 和以上迁移内的公开视图、分享与评价函数（相对 `services/api/`）。

### 单条处置和快照

- `community_reviews.status` 新增可恢复的 `banned`，仅从 published 进入。保留推荐态度、正文、点赞，更新 revision 并记录 review_actions。本人可读和删除，禁止编辑绕过。账号封禁不批量更新评价。内容锁优先于账号锁，作者同时被封禁时匿名。正常统计走 `visible_reviews`，锁只占列表行，纯态度、待审、拒绝、删除不产生锁。锁的公开响应仅含标识、时间、锁类型和允许展示的作者。个人主页有独立隐私和分级过滤。
- `profile_fields` 按具体资料值或资产版本判定。头像、封面用服务端 WebP 衍生图摘要识别完全相同内容，封面版本包含构图修订。文本使用规范化内容摘要。整改后展示新内容，解除旧限制不写回旧值。共享头像、昵称通过账号和社区身份投影降级。没有图片相似度识别。
- 举报由会话定人，服务端校验目标和可见性。评价按举报人、评价及 revision 去重，保存原文。资料举报按举报人、字段及版本去重。`internal/account/moderation.go` 只读取受信任的服务端资源，头像采用 256 规格，封面用 640 规格截取桌面公开构图，生成受控 JPEG。未另存移动构图或上传原图。资料快照默认保留 90 天，可配置数据库参数 `gofurry.report_retention`。到期即停止读取，`support_sweep` 清除快照。该期限是运行配置，评价举报与工单沿用各自既有生命周期。
- 已打开的页面没有实时推送。公开主页、评价等在重新读取或切回标签时刷新。封面按请求授权。已分发头像地址仍可能在源站或 CDN 可读，浏览器缓存一小时，共享缓存一天，源对象存续可能更长。旧签名无法即时收回。分享资源授权约 90 秒，私人缩略图和预览 10 分钟，原图 5 分钟。上传授权 15 分钟，确认窗口 30 分钟，受限期间服务端拒绝确认。开发用 `gallery.edge_base_url` 仅允许显式启用的回环开发环境与头像 Worker 同源，生产地址不变。

## 操作与支持

Admin 新增 [用户管理](http://127.0.0.1:17774/gofurry/users)，含 UID / 昵称、产品状态筛选、基本信息、公开资料、操作记录。复用[评价管理](http://127.0.0.1:17774/gofurry/tickets?view=reviews)和工单。Owner 执行产品变更，Owner 和 Operator 可处理具体内容。Admin 和 GoFurry 均检查权限。未提供后台私人图库入口。

- Admin `/api/v1/products/gofurry` 转发至 GoFurry `/internal/v1/ops`。`GET /community` 支持 users、user、image、evidence。`POST /community/{uid}/product`、`/community/{uid}/field`、`/community/{reviewID}/review` 执行处置与恢复。管理页面见 Admin `apps/web/src/features/gofurry/{users,community,tickets}.tsx`。
- Main `POST /community-data` 经 `/api/v1/community` 处理 services、profile_report、service_appeal。公开主页更多菜单可举报他人，账号管理显示服务状态、受限项和处理中工单。申诉复用支持表单、可选图片和回复。只允许关联本人的当前处置，同一处置只允许一个同时处理中的申请。分享 appeal 仍使用原契约。结单不自动变更处置，批准时须另行执行关联解封。系统消息不依赖公告订阅，删除消息不改变处置。
- 本地示例包括[封面证据](http://127.0.0.1:17774/gofurry/tickets/h0hyk85sw2wkf8hd)、[已改网站](http://127.0.0.1:17774/gofurry/tickets/c9wf24e2516p9ptw)、[旧版评价](http://127.0.0.1:17774/gofurry/tickets/e3bc000000000501)、[新版评价](http://127.0.0.1:17774/gofurry/tickets/e3bc000000000503)、[等待补充](http://127.0.0.1:17774/gofurry/tickets/g758zqqdjdg0e4g9)、[评价申诉](http://127.0.0.1:17774/gofurry/tickets/dr7q2pk36zw3d0qg)、[原处置已失效](http://127.0.0.1:17774/gofurry/tickets/661889k07msxspkk)。#10102 为复核拒绝后结单，#10103 处理中。拒绝沿用工单回复及解决状态。

## 本地验证与交付顺序

[GoFurry](http://127.0.0.5:17320/zh) 和 [Admin](http://127.0.0.1:17774/login) 使用本机隔离环境。前者通过本地 Identity 授权，后者使用独立管理登录。QA 用户、密码与测试初始化材料仅存放在本机 `%LOCALAPPDATA%/GoFurry-Community-QA`，未纳入 Git。主账号 14746537 保持正常，93100002 至 93100014 用于隔离验证。账号、评价和工单样例按固定键或版本去重，管理动作通过现有管理链路落库。

|验证|结果|
|---|---|
|代码与迁移|四个前端项目定向类型检查、GoFurry 账号及配置定向测试、Admin 回执测试通过。增量迁移在本地检查并应用。|
|真实登录和跨端|Owner 查询与操作正常，普通运营修改产品返回 403。浏览器从 Admin 封禁 QA-13 的 Armello 评价，匿名详情只显示锁，解封后恢复正文、态度和原点赞。另一次 QA-04 解封后正常文字数从 31 恢复到 32。|
|隐私与版本|账号及内容锁响应不含正文或态度。QA-05 事务内解除 Main 后独立锁保持、其余评价恢复，已回滚。QA-06 五项资料降级。QA-13 更换网站后旧举报处置返回 409。QA-12 同版举报去重，新 revision 产生独立工单。|
|举报与申诉|浏览器成功提交资料举报，冻结账号申请、补充回复及 Admin 再次要求补充成功。QA-03 通过申诉解除后再次封禁，旧申诉使用新 revision 仍返回 409。QA-14 自然到期已生效。|
|资源与界面|QA-03 的 Workspace 分享可用，QA-07/08 的分享暂停。QA-07 能读取已有图库缩略图，上传授权、确认入口及新建分享返回 403。390px 下检查封禁主页、网站评价、账号状态，未见横向溢出。|
|未覆盖|确认拦截使用测试 ID，未完整演练先签发再冻结的跨时序上传。未等待 CDN 和证据自然过期，未进行生产验证、完整构建、全仓测试或长时间回归。|

后续发布前先备份并确认旧限制已处理。安排兼容窗口，依次应用 031、032，更新 GoFurry API 和 Main、Start、Workspace，再更新 Admin API 和 Web，复核角色和回执。避免旧后端继续读归档前表名。有新处置数据后不得直接降级删除治理表。本轮仅操作本地环境。
