# COMMUNITY-P3-E3-A · 跨产品举报、治理与处置架构审计

**交付性质**　只读审计和决策建议。以 E2.3 完成后的本地工作树为准。本文没有对应的 E3 表、路由或运营权限变更。

## 1. Executive Summary

**建议选择 B，统一案件视图和处置台账，证据和内容变更留在各业务领域。** 首先把“正在处理的举报”“已经移除的具体内容”和“现在禁止做什么”区分开。继续使用 GoFurry 内的工单作为举报人沟通入口，用现有 Management 作为运营入口，优先补齐服务端权限判定与操作留痕。

- **已确认**　Main、Start、Workspace 在同一仓库，共享产品账号和会话。撤销产品会话会波及三者。现有社区限制只覆盖部分写入，还影响公开关系投影。分享治理已经能做证据关联、限权、通知和申诉，但只针对分享领域。
- **已确认**　Admin 独立登录，通过受保护的内部 HTTP 接口操作 GoFurry。普通运营有评价审核和部分分享治理权限。已有受审计的特定举报缩略图访问，未发现通用私人图库浏览入口。
- **缺失**　没有统一的资料举报、按版本安全移除、可叠加的能力限制、GoFurry 业务停用状态或跨领域处罚详情。当前评价举报会保存当时正文，但重复提交可能只复用旧工单。
- **关键决策**　共享资料和公开主页资料分开限权。社区治理不应连带私人存储、会员资格或 Identity 其他应用。先确定证据保留、申诉范围和运营授权，再上线不可逆移除或全产品限制。

## 2. 涉及仓库及审计基线

|代号|本地仓库与版本|核查位置与边界|
|---|---|---|
|G|gofurry · develop · `359bc20`，上轮 `89e4d0b`|Main `apps/web/src`、Start `apps/start/src`、Workspace `apps/workspace/src`、`packages/account`、API、数据库、`services/edge/src`。本机开发库结构已到 `202612310030`，仅 E2.3 增量。|
|A|admin · develop · `3bb62f8`|`apps/web/src/features/gofurry`、`services/api/internal`、迁移、`contracts`、架构说明。|
|I|identity · develop · `e1e6f8b`|`services/api/internal/router/url.go`、token、数据库及迁移。|
|S|identity-go · develop · `bf67742`|`accounts.go`、`validate.go`、`tokens.go`。G 的 `services/api/go.mod` 引用 v0.1.2，实际行为以 G 调用点和 I 契约为准，未假定本地 SDK HEAD 就是依赖版本。|
|N|notification · `c627de2`|核对仓库职责，独立邮件传输与站内消息分开。未核查实际投递。|

下文 `API/` 表示相应仓库 `services/api/internal/`，`Q/` 表示 G 的 `services/api/internal/database/queries/`，`M/` 表示相应仓库 `services/api/migrations/`。G 的 `Web/` 指 `apps/web/src/main/`，`Edge/` 指 `services/edge/src/`。SQL 函数以本地 PostgreSQL 当前定义核对，迁移号标注定义或后续替换位置，不能只看初次创建版本。

**方法与限制**　核对路由、调用点、生成查询、当前库表约束及函数、配置校验和项目文档。E2.3 的本地数据验证独立于本审计。未访问生产、私人文件或线上桶，未执行封禁、资产清除、案件、申诉、发信、部署。生产角色实配、真实 CDN 清除时效、历史备份和法定保留期均未核实。下文“建议”“拟”均未实现。

## 3. 真实产品与身份架构图

```mermaid
flowchart TB
  subgraph GF["GoFurry 同源产品"]
    Main["Main · TanStack SSR / 浏览器"]
    Start["Start · 独立 React 应用"]
    WS["Workspace · 独立 React 应用"]
    AC["共享 packages/account"]
    Relay["Web /community-data · 内容模式校验"]
  end
  Main --> AC
  Start --> AC
  WS --> AC
  Main --> Relay
  Relay --> G["GoFurry API · Fiber"]
  AC --> G
  Start -->|公共背景、天气和搜索| G
  WS -->|图库及分享授权| G
  G -->|授权交换、校验、刷新、生命周期拉取及确认| I["LibreCosta Identity"]
  I --> IDB[("Identity PostgreSQL / Valkey")]
  G --> DB[("GoFurry PostgreSQL")]
  G --> V[("Valkey · 限频等")]
  Main -->|签署上传| Edge["既有 Edge Worker"]
  WS -->|授权上传及读取| Edge
  G -->|受控封面读取和清理| Edge
  Edge --> Pub[("头像公共存储")]
  Edge --> Priv[("私人存储 · 分用途对象")]
  G -->|对象清理及受控访问| Priv
  AUI["Admin Web"] --> A["Admin API"]
  A --> ADB[("Admin PostgreSQL")]
  A -->|内部 HTTP · 操作员断言和请求号| MG["GoFurry Management 独立监听"]
  MG --> DB
  MG --> Assets[("目录及编辑资源")]
```

|域|主体、会话和授权|资料、缓存与接入|
|---|---|---|
|Identity|I `M/00001_identity.sql`、`00016_application_accounts.sql`。统一用户、浏览器会话、应用与应用会话分开，受管应用得到独立 UUID。|I `API/token/{exchange,session,validate,refresh,revoke}.go`。PostgreSQL 持有状态，Valkey 支持短期状态，应用凭据认证服务。未见 Admin 依此操作统一账号。|
|GoFurry Account|G `services/api/routers/url.go:RegisterAccounts`、`API/account/{login,http,session,read}.go`。会话 Cookie 定位产品会话，`X-GoFurry-Session` 是防旧页面错写的前置条件，不能单独认证。|`/api/v1/me` 为正式本人资料。浏览器请求 no-store，写入核对来源、主体、有效期和生命周期。管理面另走 Management。|
|Main|`Web/main-site-shell.tsx` 及 `packages/account/current.ts`。浏览器与 SSR 不共享私有快照。`Web/community.server.ts` 校验同源、转发会话和经校验内容模式至 `POST /api/v1/community`。|`API/account/community.go:Community` 区分公开、WithRead 和 WithUser。中继 private/no-store、noindex。管理员经 Management 操作评价、投稿和工单。|
|Start|`apps/start/src/App.tsx` 使用共享账号，独立本机配置，无独立用户数据库。|`account/menu.tsx` 使用共享档案。官方壁纸由公共 API 读取，Admin 管理官方素材。个人设备内容不进入运营面。|
|Workspace|`apps/workspace/src/app/App.tsx` 绑定登录态，`app/shell/menus.tsx` 显示当前资料。图库读写均属 G 产品账号。|`features/gallery/GallerySession.tsx` 及 `images/ImageLinks.ts` 管理资源视图与链接。私有对象另有短期授权。Admin 通过举报工单接触受限证据。|
|Edge|G `Edge/index.ts`、`authorization.ts`、`gallery.ts`、`read.ts`、`cover.ts`。验证用途、时限、对象和签署，不直接查产品数据库。|绑定头像和私人存储，缓存策略按资产类型不同。未发现供运营任意调用的用户资产浏览 API。|
|Admin|A `API/identity/session.go`、`handlers/auth.go`。独立账号、Cookie、CSRF、固定能力、PostgreSQL。|`API/gofurry/client.go:do` 传服务身份、操作人及请求号。G `API/management/management.go` 二次校验。客户端能力仅控制显示。|

## 4. 账号状态及生命周期

|已确认层次|定义及调用链|运营含义|
|---|---|---|
|统一身份|I `M/00001_identity.sql` 的 `users.status` 为 active / suspended / deleting。`applications.status` 为 active / disabled。`API/token/session.go:family.valid` 验证用户状态、安全版本、撤销、空闲期及应用绑定。|suspended 是统一身份的状态，disabled 在此指应用。不能把它们当作 Main 禁言。未确认可供 GoFurry 运营使用的跨产品封禁命令。|
|应用账号|I `M/00016–00018`、`API/database/queries/account_sync.sql`。`application_accounts.state` 为 active / deleting / deleted，按应用账号版本同步。|I 的全局安全状态可能影响多个应用令牌有效性。它不等于生成了一条社区违规记录，也未证明 suspended 会自动产生删除同步。|
|GoFurry|G `M/202612210001_product_accounts.sql`、`API/account/session.go:establish`。`users.id` 对应 ApplicationAccountID，`users.uid` 是公开号，`allocated_uids` 保留号段占用。`account_lifecycle` 记录 state、revision、close_at 等。|未发现 GoFurry 用户主表有独立 banned / suspended 处罚状态。`community_limits`、`support_limits` 和 `share_decisions` 是不同业务约束。|
|产品会话|G `API/account/session.go:encrypt/authorize/rotate/revoke`、`Q/accounts.sql`。浏览器只持产品会话，服务端按摘要查 `user_sessions`，加密保存持久应用凭据，按代次轮换。使用 SDK Authoritative，核对应用、账号、会话。|Start、Workspace 没有额外独立长期登录令牌。只改 Main UI 不影响既有会话、直接 API 或已签发链接。产品登出和统一账号登出不同。|
|注销请求|G `API/account/http.go:Closure/access/recent`，`Q/accounts.sql:SetClosure`。明确确认、近半小时认证、720 小时恢复期。请求使待确认头像/封面授权失效并结束会话。|重登后可进入恢复流程，常规私有业务受阻。公开作者投影要求 active 且 close_at 为空。取消恢复期不重建旧会话或关系。|
|最终处置|G `API/account/lifecycle.go:apply/scan/closeDue/disposeProfile/Run`。生命周期行锁、版本防倒退，先设置终态屏障，分批退役图库、头像、删除用户并处理待清理媒体，再完成同步确认。|恢复期只隐藏关系，最终删除才清除。不能用注销、冻结同步或账号清理器执行普通处罚。|

**删除后的真实依赖**　`M/202612310015–17、028–030`、`M/202612300001_support.sql` 和本地外键显示，关注两端、偏好、点赞人、profile_details、个人收件状态及单行互动限制随用户删除。评价作者和工单 owner 置空；`visible_reviews` 依赖有效作者，署名贡献读取也要求有效所有者。评价、投稿工单和关联事实不等于被物理清空。`review_reports` 挂工单，评价外键可置空；`review_actions`、`management_operations`、`share_decisions` 并非全都由 users 外键级联清理。历史正文、主体标识与证据的脱敏、留存仍须单独制定，不能承诺全部即时抹除。

**关键判断**　真正禁止登录会阻断现有依赖账号的工单、资源访问和账号管理。匿名反馈和游客查询不能证明申诉人就是原账号。建议 L4 采用保留认证的受限服务模式。若 Identity 因安全原因已拒绝认证，走独立的身份找回及人工核验流程，不把游客码升级为申诉授权。会员 `users.membership_tier` 由 G `API/account/membership/membership.go:Resolve` 解析，当前 ecosystem 为 none，处罚不改档位。

## 5. 用户公开资料领域归属矩阵

G `API/account/http.go:profile`、`Q/profile.sql`、`Q/community.sql:PublicProfile`、`Web/profile/identity.tsx` 是私人身份、编辑资料和公开投影的三条读取链。表中 `me` 指 `/api/v1/me`，社区动作均经 `POST /community-data`。Start 对照 `apps/start/src/account/menu.tsx`，Workspace 对照 `apps/workspace/src/app/shell/menus.tsx` 和 `features/settings/StorageDetails.tsx`。“无”表示未见该产品业务面直接展示，不能由共享登录推断它有该字段的公开权限。

|字段与 GoFurry 持久化|本人修改|Main 公开读取、展示与边界|Start / Workspace|Admin 现状|
|---|---|---|---|---|
|昵称 `users.display_name`|PATCH me/display-name|community_identity、公开页、评价作者、贡献署名。空值按 UID 格式化|两端账号菜单|审核可读部分身份，未见重置命令|
|头像 `users.avatar_prefix`|me/avatar/uploads、complete、DELETE me/avatar|公开作者和资料按前缀拼衍生图，关闭主页不撤销其他合法作者投影|两端账号菜单|未见用户头像重置|
|封面 `profile_details.cover_prefix/cover_width/cover_height/framing/cover_revision`|me/cover 上传、确认、PATCH、DELETE|公开 profile 与 profile-cover 逐次授权，私有编辑走本人接口|无 / 无|未见移除命令|
|简介 `profile_details.bio`|PATCH me/profile 单字段|公开页纯文本，关系行截取首行最多 100 字符，私密占位不返回|无 / 无|未见清空命令|
|网站 `profile_details.website`|同上，空串清除|公开 profile，HTTP(S) 规范化，不抓取。非作者摘要字段|无 / 无|未见清空命令|
|公开号 `users.uid`|保留分配，无自助修改|URL、作者、关系、复制。跨服务写入仍以内部应用主体绑定|两端账号菜单|可用公开号查评价，非管理员账号主键|
|会员 `users.membership_tier`、`community_preferences.show_membership`|本人只能改展示偏好|`community_authors` 隐藏时为 null，Free 无公开标记。E2.3 在横幅元信息下展示|未见公开徽章 / 私人容量按实际配额|未发现当前产品档位调整入口|
|主页 `community_preferences.profile`|preferences/profile|关页拒绝公开 profile、封面及关系列表，既有公开评价与署名独立|无 / 无|无强制关页|
|评价历史 `history`|preferences/history|关掉后主页无该栏目和数量，详情页仍按评价本身判断|无 / 无|可审评价，不能改用户偏好|
|贡献 `show_contribution_history`、`credit`、`submissions.credit`|前两项 preferences，单笔 credit，投稿记忆只写默认值|主页历史需获准、已采纳、公开署名和至少一个可见目标。详情页 Contributors 不依赖历史开关|无 / 无|可处理采纳及撤销，非用户署名设置|
|关系 `show_following/show_followers`、`profile_follows`|preferences 分字段、follow/unfollow|E2.3 分别默认关/开。可见性要求双方主页及账号有效；枚举再要求出边方允许正在关注、入边方允许关注者。人数不按名单许可扣减|无 / 无|未见关注管理接口|

**更新传播**　`packages/account/{client,current,events}.ts` 负责身份重取、前台恢复、BFCache 与跨文档通知。`Web/profile/details.ts`、`Web/account/preferences.tsx` 和 `Web/community/visibility.ts` 发失效提示后重读，`Web/profile/relations.tsx:useFollowSync` 通知其他打开的页面。公开列表仅在当前组件按会话、模式、语言、目标及查询复用，详情返回保存位置。服务端没有专用关系缓存。客户端通知不能替代逐请求授权，已经显示的页面不保证跨设备瞬时更新。

**E2.3 实施核对**　E2.2 的 PK 为两端 UUID，禁止自关注，两向索引，删除账号级联清理。此前无主动总量及第三方总量上限，匿名也能查询公开关系。两版均为创建时间、对端 UID 倒序的键集游标，每批固定最多 20，额外探测 1 条，弹窗滚动追加；关注和取消分别每分钟 30 次，冲突忽略、删除单向，重试不刷新时间。E2.3 在账号事务锁内按全部实际出边限制 5,000，入边无总量上限。公开列表只对登录者开放，先按两端隐私过滤，再固定最近 100 人窗口，最后应用游标。`more` 和末批 `limited` 分开。管理视角仅 `my_relations`，不接收目标 UID 或突破授权的开关。本人公开页与访客预览仍走公开窗口，隐藏列表先显示锁。恢复期、受社区限制者和私密者不进公开关系投影，未删除的关系仍计配额。证据见 G `M/202612310029_profile_follows.sql`、`M/202612310030_follow_privacy.sql`、`Q/follows.sql`、`API/account/community.go:changeFollow`。

## 6. 当前评价举报及审核实现

### 6.1 事实链

1. **对象**　G `M/202612310017_reviews.sql` 的 `community_reviews` 在网站和游戏中二选一，作者和目标的部分唯一索引排除 deleted。当前态 published / pending / rejected / hidden / deleted，独立 revision、created_at、edited_at、explanation。态度必填，正文可空，剧透只允许有正文的游戏。`community_rules` 的词条可触发 pending 或 rejected。`021_review_resubmission.sql:review_hold` 保留审核期间删除的标记，防止简单删后重发直接公开。
2. **发起**　`Web/community/reviews.tsx:ReviewActions/Report` 在详情和公开主页复用。`API/account/community.go:ticket` 限 spam、harassment、inappropriate、spoiler、privacy、other。`CommunitySubmit → community_submit` 锁定经 community_authors、community_targets 过滤的他人已发布文字评价，绑定当前主体，禁止自报。客户端提交原因和说明，不能自行指定证据内容。
3. **记录与去重**　`M/202612310018_community_tickets.sql` 使用 `support_requests` 主体、请求标识与意图指纹防重放。`support_tickets.kind=review` 承载类别、状态及举报人；`review_reports(ticket,review,revision,excerpt)` 存当时完整正文，不包括完整作者资料、态度、剧透和目标的不可变上下文。按举报人和评价查 open / in_progress / waiting 的已有工单，未按 revision 分组。无现存工单时受 UTC 每天 10 单及写入限频约束。
4. **查看与处理**　`support_view` 仅 staff 分支附加评价快照，举报人只能读本人票据；被举报人收内容处理通知，未见对其公开举报人。授权工单运营可接触提交者资料和自由文本，不能承诺对运营匿名。A `apps/web/src/features/gofurry/tickets.tsx` 中 `?view=reviews` 调用 `community.tsx:Moderation`，可按评价 ID、UID、目标或文本查。工单处理、审核动作彼此独立，处置评价不必然结案。
5. **审核**　G `API/management/community.go:changeCommunity`、`community_manage`（含 `M/202612310024_message_center.sql` 更新）按 expected revision 通过 publish、reject、hide、delete，拒绝对 deleted 再次变更，隐藏可经 publish 恢复。`restore` 用于解除互动限制。`review_actions`、管理回执和 Admin 审计提供不同层面的记录。用户修改会增加版本，旧举报快照不改写。当前活跃重复举报可能沿用旧版本案件，运营若只看现稿易误判。
6. **后果**　`review_change` 在用户清空正文、删除时清点赞，管理员删除也清理。隐藏和拒绝阻断公开展示，不能推断点赞被物理删除。`visible_reviews` 依赖有效作者与发布态；公开主页另要求正文、栏目及目标可见。`community_review_item` 只计有效作者的点赞。个人页按真实 created_at 排序，热门同赞数按发布时间与 ID 稳定排序。贡献按 accepted_at，纠错归原投稿种类，一个 ticket 多目标计一笔，过滤不可见目标后才统计。`Q/community.sql:PublicProfile` 仅查当前批次的展示资料。
7. **消息**　`community_notice` 面向作者；`support_operate → support_notify` 对可见工单进展通知提交者。评价类工单不会因为发生了另一条审核操作就自动获得专用结论。最终注销影响见第 4 节。

### 6.2 已有分享举报可复用的部分

`Web/shared/ReportDialog.tsx`、`API/gallery/collections.go:Report`、`API/account/support.go:ticketPayload`、`M/202612310003_share_governance.sql` 与 `M/202612310022_ticket_conversations.sql` 跟踪分享链接、版本及具体内容。`support_submit` 校验举报目标、限额、case_key，同主体 24 小时去重，关联未结同案。`share_reports` 和 `share_decisions` 分离举报与决定，`apply_decision` 检查当前版本、decision_stamp、可用范围及权限。`freeze` 限扩展，`suspend` 限分享，另有 share、content、rating、restore。这里的 suspend 不会冻结 Identity 登录。

这是可借鉴的成熟样板。分享处置依赖链接、摘要与分级语义，直接拿来移除个人封面会引入错误授权。普通反馈和投稿也有工单，但没有核实到独立的用户资料举报模型。

|备选|数据迁移与审核复用|Admin 与维护成本|判断|
|---|---|---|---|
|A 扩展 review_reports 为统一表|现有 review 外键、revision、excerpt 和工单分支需泛化。初期保留评价入口，后续大量可空字段|案件 UI 改动起初较小，图片证据、分享版本与评价规则易相互污染|仅适合仍只做文字评价|
|B 统一案件与处置，证据分域|保留老票据和评价审核，按需链接历史案；资料新增专门快照|复用列表、权限和运营动作，统一关联及查询。工单状态、决定和限制分别有唯一责任方|**推荐**，新增范围最小，分享域可晚接|
|C 新通用举报域并迁移|需迁移票据、快照、去重键、历史消息和链接|重做队列、访问与审计，切换期易双写、双状态|当前规模不值得承担|

## 7. Main 业务能力矩阵

下表前四列为现状，末列为建议。`C` 为同源中继后的 `API/account/community.go:Community`，读走 WithRead、写走 WithUser。`P` 为 `API/account/http.go:Private` 加具体会话入口，`T` 为 `API/account/support.go:withParticipant`。表中“允许”仍须满足原所有权、对象状态、版本和安全检查。

|行为|当前 API 与鉴权|判定点与已有约束|范围|建议限制及受限期间行为|
|---|---|---|---|---|
|发布评价|C save|review_change 检目标、互动限制、唯一性、规则|Main 评价|禁止新增时拒绝|
|修改评价|C save|本人 ID、revision、可见目标、重新审核|同上|禁止公开写入时拒绝，另留撤回|
|删除评价|C delete|免互动限制，仍校验目标、本人、版本|同上|允许撤回，核查目标下架后自删路径|
|点赞 / 取消|C like|两方向现均受 community_limits，限他人公开文字评价|互动|禁止新增，允许撤销|
|评价举报|C report|community_submit 校验对象、原因、重复与日限；未走 review_change|举报工单|仅专项滥用限制或限频，保留紧急求助|
|投稿、纠错|C submit|CommunitySubmit、submission_check、重复目标和活跃工单限制|投稿|可禁新增，允许撤回、必要补充|
|反馈|P + T POST /api/v1/support|support_admit 限反馈、频率与活跃数，支持游客|支持|保留必要反馈通道，不让营销或投稿限制误伤|
|工单回复|T reply、/support/files|工单归属、状态、频率、附件资格；feedback 另查限制|支持|允许申诉及必要回复，限制滥用附件|
|单笔署名|C credit|Q/community.sql:ContributionCredit 限本人已采纳票据|贡献|可禁新增公开，允许收回；默认值独立|
|改昵称|P PATCH me/display-name|Rename/access、30 天冷却，未见 editable|三端共享|单独共享资料限制，保留运营重置及必要纠错|
|改头像|P me/avatar 上传、确认、删除|Avatar、LockAvatarUser、额度和收据，未见社区 editable|三端共享|申请与确认都查，允许移除|
|改简介|P PATCH me/profile|SaveProfile、editable、200 码点及 5 行|公开资料|禁发布时允许清空|
|改个人网站|同上|ProfileWebsite、editable、单字段|公开资料|同上，拒绝带凭据地址|
|改封面|P me/cover 系列|CoverChange、editable、资产与修订检查，当前移除也走此门|公开资料|禁申请、确认、调整；允许移除|
|开启 / 关闭主页|C preferences/profile|CommunitySettings 单字段，当前无强制关页策略|公开投影|停用时拒绝扩大曝光，允许关闭，读取强制过滤|
|关注 / 取消|C follow、unfollow|changeFollow、editable 只用于关注。公开目标和配额见第 5 节|关系|禁止新增，允许解除，包括不可访问对端|
|查看消息|C messages、P GET me/notifications|message_page、Notifications、inbox_visible|产品收件箱|保留必要通知与处置详情|
|隐私及偏好|C preferences；P POST me/notifications|字段白名单，来源和订阅独立|账号/社区|允许收紧隐私和管理接收，禁通过开关绕过强制限制|
|注销 / 恢复|P POST me/closure|Closure → access、近期验证和恢复窗口|GoFurry 全产品|保留法定及安全操作，恢复不自动解除未到期限制|

**权限差异**　当前 `community_limits` 按人一行，有时间、原因和版本。它不等于 Main 全站只读。`review_change` 允许删除但阻止取消点赞；资料 editable 也阻止部分清空。`community_submit`、署名更新、昵称、头像、隐私开关未见相同的统一判定。现行绑定关系公开资格的 `public_relation_users` 还会隐藏受限者，公开主页本身另按 `community_authors` 判断。这些是新增作用域前必须明确的差异。

## 8. Start 服务边界

|场景|已确认的依赖|限制判断|
|---|---|---|
|外观、语言、布局、小组件、时钟、搜索引擎、快捷入口|`apps/start/src/preferences.tsx`、`quick-access-data.tsx`、`widget-state.tsx`、`search-box.tsx`。本机设置及交互，实际外部搜索要联网。|未见用户对外发布这些设备配置的接口。不要用运营处罚清除本地数据。|
|本机壁纸|`local-wallpapers.ts:handleStore/scan/pick` 使用 IndexedDB 保存目录句柄，经授权读取本地文件；`wallpaper-state.tsx` 管理展示。|设备权限和本地资源不属于云端发布。浏览器可能收回权限，不能保证所有离线状态都可恢复。|
|官方壁纸、搜索建议、定位、天气及城市|`wallpaper-api.ts:wallpaperRequest` 通过 `/api/v1/start/backgrounds` 省略账号凭据。`services/api/routers/url.go` 另注册 search/suggestions、location、weather、cities、cities/nearest，具公共流量约束。`weather-snapshot.ts` 有本地天气快照。|服务端能力不等于登录能力。停用账号不能可靠禁用匿名可用的公共 API。滥用优先按请求、来源与现有预算处理。|
|登录、账号菜单|`App.tsx`、`account/menu.tsx`、`packages/account/current.ts`。同源产品登录和 auth/logout，统一头像昵称与 UID。|无独立长期 Start 登录凭据。在线限制查产品会话和具体 API，登出后本地偏好仍可用。|

**未发现**　运行时没有确认 Start 在调用私人图库、Workspace 壁纸池或云端壁纸分组。`apps/workspace/src/ui-gallery/SidebarSamples.tsx` 的 Wallpaper pool 是展示样例；Start 的同名 Workspace 布局组件也不能作为调用证据。图库相册、官方壁纸、本机目录三者要分开。当前没有独立 Start 处罚的充分需求。今后若接入在线分享或公开快捷入口，只在真实发布或签发授权处设限制。Main 社区限制不应影响 Start，唯共享昵称或头像被重置会正常传播。设备状态保持，无法由账号处罚远程收回已复制文件。

## 9. Workspace 私人资源及配额边界

### 9.1 实际读写路径

- G `services/api/routers/url.go:RegisterAccounts`，`API/gallery/{folders,images,manage,tags,collections,protection,lifecycle}.go`。`/api/v1/gallery` 下管理 folders、tags、images、albums、shares、storage。`gallery_images` 的图像 ID 与当前内容 ID 分开，关联 folders、tags、gallery_albums/album_members。`OwnedGalleryImage`、`Batch/checkTargets` 等以当前 user 和目标版本限定操作。未见通用按账号禁存开关或单张私人原图的运营隔离状态。
- `API/server/server.go` 分别构造目录 objects、avatarStore、galleryStore。`API/platform/upload.go:GalleryConfig.valid` 校验专用私人桶，要求无公共 base。共享底层存储不代表共享 API。公开分享走 `POST /api/v1/shared`、`API/gallery/collections.go:Guest/readShare` 和 `share_locked`，分享证明与私人账号登录不同。分享中的内容/分级限制不等于禁止本人读取原图。
- `API/gallery/authorization.go`、`uploads.go:Start`、`complete.go:Complete`、`Q/gallery_storage.sql`。签发分用途授权，创建待确认任务并计入预留。Worker `Edge/gallery.ts` 检查对象、规格和时效，上传窗口 15 分钟，确认窗口 30 分钟。确认重新检查任务、归属、替换目标和配额，成功才形成当前资源；已有确认的重试应返回原结果。
- `API/gallery/images.go:readLink/Image/Thumbnails` 和 `Edge/read.ts`。原图约 5 分钟，缩略图及预览约 10 分钟，校验签名、时间、用途及对象，响应 private/no-store。`images/:id/access`、批量 thumbnails 和分享读取是不同入口。已签发 URL 不逐次回查社区状态。无法承诺立即撤销，已下载副本也无法收回。
- `apps/workspace/src/features/resources/resources.ts:manifest/access`、`export.ts:transfer/original` 分页拉清单、申请访问、浏览器写出文件或元数据。`images/manifest` 是 POST，但语义包含读取和导出。确有资源导出，不等于已经有全账号数据导出。`i18n/galleryPreferences.ts` 按 UID 隔离本机上传隐私，普通布局独立。
- `Q/gallery_storage.sql:GalleryStorage` 从 `storage_policy`、`user_storage`、`gallery_uploads`、`storage_overages` 计算上限、已用、预留和周预算。开发库读取的容量为 Free 2 GB、Go 15 GB、Plus 50 GB、Pro 100 GB（十进制），以实际策略为准。权益与公开徽章开关无关。
- `API/gallery/lifecycle.go:Lifecycle` 区分回收、恢复、取消保护、彻底移除等，破坏性确认绑定快照。`Q/gallery_lifecycle.sql`、`API/account/lifecycle.go:maintainRetention` 的自动清除针对达到期限的回收站，超额复核不等于自动删除。最终注销另走 `RetireGallery` 和 `gallery_cleanup` 可重试任务。

### 9.2 建议按操作判断

|拟限制|必须执行的检查|应保留的能力|
|---|---|---|
|暂停上传|Start 签发和 Complete 生效均查。事件发生在上传期间时，阻止未确认资源入库，取消或到期回收预留并排清理，不能删除上一个正式版本。|本人查看、导出、取消上传、删除。旧授权到期前 Worker 仍可能接收字节。|
|禁止新增占用|检查原图替换净增、预留、复制、导入及恢复等实际增长路径。按权威计量判断，不能仅按 HTTP 方法。|允许减少占用。整理、清理及负增长替换按具体规则放行。|
|Workspace 只读|覆盖上传、改名、元数据、批量、文件夹、相册、保护及分享扩张。读取清单和预览即使采用 POST 也应放行。|读取、下载、导出、撤回公开分享。是否允许用户主动销毁需明确单独授权。|
|单项专项调查|先用分享层的 link、content、digest、rating 范围。若必须隔离私人资源，再按 owner + content_id 校验所有读、缩略图、清单和导出路径。|不将相同文件名、同一用户的其他资源纳入隔离。普通运营不应有私人原图入口。|
|全产品服务限制|不得把账号直接放入注销回收逻辑。保留有限认证和导出服务，不能消耗或清零购买额度。|基本账号、申诉和数据处理路径。特定安全例外需单独审批、时限、访问审计。|

支付与合同规则未核实，需产品方决定长期冻结时的保留与通知责任。没有证据支持将 Main 的普通 SFW 规则扩展为私人文件清理政策。

## 10. Admin 当前运营及权限架构

### 10.1 现状

A 的 `M/202611050001_identity.sql`、`202611050002_product_audit.sql` 持有 admin_accounts、admin_sessions 和 admin_audit_logs。`API/routers/url.go` 的 `/admin/accounts`、会话撤销和 `/admin/audit` 面向运营账号。`API/handlers/auth.go` 校验会话、来源、CSRF 与 capability，`API/identity/session.go:CapabilitiesFor` 给出固定角色。未发现对 GoFurry 终端账号进行统一封禁、任意资料重置或调整个人会员档位的正式页面。

|角色|实际能力摘要|
|---|---|
|owner|运营账号管理、审计、目录/壁纸/运营管理和 PolicyManage。|
|operator|具备 OperationsManage、目录及壁纸管理，不具备 PolicyManage 和账号管理。|
|developer|部分读权限和 audit.read，OperationsRead 不能代替要求 OperationsManage 的举报工单入口。|

A `API/routers/router.go` 将 `/api/v1/products/gofurry` 转给产品适配器。`handlers/gofurry_tickets.go:registerTickets` 的 /community、/tickets、工单附件和举报预览使用 OperationsManage；govern-owner、restrict、release 及告警策略使用 PolicyManage。G `API/management/{management,operations,tickets,community}.go` 核验专用服务身份和操作员断言，editOnly 仅 owner/operator，ownerOnly 更严格。`catalog.go` 支持站点、游戏取消发布与归档，`publications.go` 有撤回类操作，它们不是用户处罚。

A `API/identity/operation_audit.go:BeginOperation/FinishOperation` 记录发起和结果，可表达结果未知；`API/gofurry/client.go:do` 传请求号、操作员身份和角色。G `receipt`、`Q/management.sql`、`management_operations` 保存业务侧回执，评价另有 review_actions。跨库并非一个事务。Admin 前端 `community.tsx` 有 ConfirmAction，不能由此认定所有操作都有二次认证。**GoFurry 运营业务走内部 API，未发现 Admin 直接读写 GoFurry 业务库。** 继续沿用此边界。

### 10.2 私人资产访问的实际例外

- G `API/management/storage.go`、`API/storage/assets.go:Browse` 查询注入的目录资产存储，支持按前缀列举，非 galleryStore。应持续验证桶分离和最小凭据，不能以运维命名推断权限安全。生产 IAM、实际网络 ACL 与管理员直连数据库权限未核实。
- `API/server/server.go` 把 galleryStore 交给 support。`API/management/tickets.go:ticketFile/reportPreview`、`Q/support.sql:SupportAccess/ReportPreview` 为已授权运营提供关联附件和**特定被举报分享对象的缩略图**。后者限有效举报或关联申诉、未结状态和当前匹配内容，排除高风险类别及同目标相关风险，写 report_access 后才读缩略图。A `governance.tsx` 显示审计提示。不是通用原图浏览能力。
- 未发现通过正式运营 API 任意按 UID 浏览全部图库的路径。这里只核查静态权限边界，没有验证实际桶授权，也没有读取任何私人图片。工单附件、举报缩略图和未来原图调查须分权。

### 10.3 最小扩展建议

沿用现有角色和服务身份，新增操作能力白名单并由 A、G 两端同时执行，不能仅在前端折叠菜单。

|拟能力|默认授权建议|对应界面与校验|
|---|---|---|
|查看举报|指定运营|沿用 tickets 过滤、摘要脱敏；访问证据另记日志|
|处理举报|有处理权的运营|指派、结论、回复。不能隐式获得处罚权|
|处置公开资料|明确获授权的内容运营|用户概览与公开资料，显示目标版本，危险确认|
|限制社区能力|资深运营或 owner|明确范围、期限、原因，普通运营不默认拥有无限期权限|
|查看处置历史|相关审核及审计人员|时间线按案授权，排除举报人及私密附件|
|撤销处罚|具备同级或更高权限的复核人|说明理由，绑定原 action ID 和版本|
|GoFurry 账号限制|owner 专项权限，建议独立复核|不可下放为通用 OperationsManage|
|私人资产专项调查|默认无人持有，单案审批后短期授权|只读指定对象和版本，访问逐次记账，禁止按用户浏览|

先复用审核页与工单详情，新增轻量用户检索、公开资料、Main 限制及历史。Start 没有独立治理对象，不建空 Tab。Workspace 首先只显示与本案相关的公开分享决定，容量摘要亦须有业务理由。

## 11. 用户资产生命周期和证据保留

|环节|头像|封面|
|---|---|---|
|输入与处理|`Web/ui/avatar` 本地裁剪并编码 64、256、512 静态 WebP。`Edge/index.ts`、`webp.ts` 验结构、尺寸、元数据和解码。三份由客户端提交，不能认为视觉一致已获验证。|`Web/profile/details.ts:prepare/saveCover` 做方向、像素与规范化。`Edge/cover.ts` 从同一上传图生成最长边 640、1280、2560 的 WebP，不预裁横幅。|
|授权与临时态|`API/account/{avatar,avatar_token}.go`、`Edge/authorization.ts`。申请及确认目的分开，授权约 5 分钟、确认约 15 分钟。|共享 avatar_uploads，前缀中区分 cover 和 avatar，确认绑定 UID、上传标识、尺寸、旧修订和收据。|
|持久化与版本|`users.avatar_prefix` 指向 `{uid}/avatar/{upload_id}/` 版本，衍生图直达公共桶。|`profile_details` 指向 `{uid}/cover/{asset}/` 私人桶用途，版本化 framing 的 desktop 7:2、mobile 4:3 共用底图，zoom 1–4。仅调构图也更新版本。|
|公开读取|`avatar.go:urls`、`Edge/index.ts` 设置 public，浏览器 3600 秒、共享缓存 86400 秒。关页不封锁已知 URL 或详情署名头像。|`API/account/cover_media.go:PublicCover/OwnCover/lookupCover`、`Q/profile.sql:VisibleCover` 每次核对当前资产及授权，公开 URL `/api/v1/profile-cover/{uid}/{asset}/{size}`。代理私有读取，no-store，关页或替换后旧地址应失效。|
|替换、清理|`Q/avatars.sql:QueueAvatar/ConsumeAvatarUpload`、`avatar_cleanup.go:cleanAvatars` 处理待确认、过期和退役版本，失败重试。|`M/202612310028_profile_details.sql:retire_profile_cover` 在替换或删除时排清理任务。封面专用删除能力不操作头像或私人图库记录。|

**重要边界**　当前不是把原始文件长期留在统一 temporary 目录。主要临时态是未生效的上传记录和版本对象，确认消费记录后才切换数据库引用。公共头像对象在确认前和退役清理前可能已具备已知地址可读性。不能用清除引用代替 CDN 清除，也不能保证撤回浏览器已取得的副本。默认封面由头像模糊或 UID 渐变生成，重置头像可能同时改变默认背景。技术校验不等于内容审核。

**建议移除顺序**　先核对证据版本，再在账号锁内比对头像前缀或封面 asset + revision，作废相关未确认授权、清引用并排原有清理，写决定与回执。不能误删稍后上传的新资源。随后失效 Main 公开页、评价作者、贡献署名、关系摘要、Account、消息中实际嵌入的身份、Start/Workspace 账号菜单和管理侧投影；核实头像 CDN 刷新权限。客户端广播只传失效提示。未发现现成运营重置链路。

**证据**　保留实际公开展示版本的受控副本，记录摘要、来源规格、构图、版本和捕获时间。头像可按被举报展示尺寸记录，必要时保留该版本各公开规格。封面原底图可能包含裁剪区外内容，默认留举报时的可见构图，完整底图仅在必要且授权时保全。证据使用隔离私有前缀、独立授权和审计；禁复制个人图库、浏览器临时授权或外部网站内容。捕获失败记缺失或重试，不能以新版本补旧案。普通退役不能清掉已保全证据，证据到期也不得删除现行资产。

## 12. 消息与申诉复用分析

### 12.1 现状与接入点

- `M/202612310024_message_center.sql`、`M/202612310025_message_sources.sql`、`Q/publications.sql`、`API/account/notifications.go:Notifications` 和 `Web/messages/{center,feed}.tsx`。收件事件与来源分开。`message_index` 把公告放 official，带评价引用的 community 放 community，投稿票据归 submission，其他票据多归 support，restrict/release 和未专门映射的更新、治理类等归 system。`message_page` 用来源和时间游标读取。
- `inbox_visible` 排除撤回、过期、非本人/不合资格和本人删除的事件。storage、ticket、governance、community 不受普通公告与产品更新的订阅序号门槛控制。`share_publish_notices` 已有重要 governance 消息和到期提醒。`community_notice` 属于互动语义，不能保证具有治理原因和申诉入口。
- `inbox_source_preferences` 允许 support、submission、community 的置顶、静音、隐藏到某个序号；hide 同步已读，静音不阻止生成。`ChangeInbox` 在个人 inbox_state 写删除标记，并未删除业务决定。官方、系统来源与可自定义来源存在区别。
- `support_tickets`、`support_history`、`support_requests`、`support_files` 已有参与人、工单号、对象、版本、处理人、关联、优先级、消息、附件和防重放。feedback、submission、review、report、appeal 并非同一对象。`support_submit/operate/view` 分别处理参与人变更、运营动作与投影。状态 open / in_progress / waiting / resolved / closed / cancelled，用户回复 waiting 可返回处理队列；已结束不能随意回复。运营另有 reopen。
- `apps/workspace/src/features/collections/Decisions.tsx` 已能针对分享决定创建申诉。`support_submit` 按登录 owner 锁定 `share_decisions`，拒绝 restore 类目标，查同一决定的旧申诉，首次创建还要求决定有效。现逻辑比“同时最多一件”更严格。`report_source/report_context/apply_decision` 和 Admin `governance.tsx` 有分享专用假设，直接传个人资料的处罚编号不会形成合法申诉。

### 12.2 建议

1. 首期继续使用 system 来源，增加清晰的社区治理事件语义，绑定本人处置公开号。不复用 announcement/update 或点赞开关。不将现有分享治理事件直接改跳 Main。若要分出单独来源，须一起修改 message_index、来源白名单、分页、摘要、未读、深链与双语文案，明确其不可静音规则。
2. 允许用户删除站内通知，删除只影响个人收件视图。处置账本独立存在。在 `/account/security` 的 `Web/account/{centre,shell}.tsx` 扩展“账号管理 / 账号状态”分栏。提供本人可见的范围、原因、起止、编号、复核与申诉进度。禁止返回运营备注、举报人、内部键和证据对象 URL。必要送达记录须与已读标记分开。
3. 复用 appeal 工单和对话，新增明确的目标种类。服务端从会话解析本人并锁定对应决定。将领域和对象 ID 纳入关联，公开编号只是查找条件。对活跃申诉用目标种类 + 决定 ID + owner 的部分唯一约束，并复用请求指纹。并发返回已有工单。是否允许终结后再申诉、过期后多长时间可以申诉由产品决定。
4. 区分限制投稿、限制滥报、限制普通反馈和必要支持。L4 必须保留 `/me` 的最小认证视图、本人决定、申诉创建/回复/必要附件及安全退出。按对象类别授权，不能因开放申诉而放开所有普通工单。建设前先验证 `support_admit`、`support_stage`、附件读取、`withParticipant` 和前端恢复守卫，不允许客户端通过更换 kind 冒充申诉。Identity 无法验证时不降级到游客身份。

## 13. 建议的处罚层级及作用域矩阵

以下为建议，当前只有第 6、9、10 节列出的部分能力。

|层级|目标与适用动作|范围与保留|解除语义|
|---|---|---|---|
|L1 内容处置|具体版本的昵称重置、头像恢复默认、移除封面、清空简介/网站、隐藏评价|昵称和头像影响三端及历史署名显示。其他资料只改指定字段。原有评价审核继续由 review_change / community_manage 所属领域执行。|移除不自动恢复。评价重新公开走显式审核。纠错不得回填过期资产。|
|L2 能力限制|共享资料编辑、公开资料编辑、暂停主页、评价、点赞、新增关注、投稿、举报、图库上传|每项独立作用，限制发布与扩大可见性，允许相应撤回。强制停页同时影响 profile、媒体、关系两端、公开主页链接；详情评价和署名单独判断。|可限期或显式解除，保留用户偏好与原边。有效条件恢复后按当时设置投影。|
|L3 领域限制|Main 社区只读、Workspace 只读|把真实写动作映射到能力集合。不同域之间无默认继承。保留阅读、删除或撤回例外、申诉、数据导出。Start 目前无独立处罚场景。|解除域限制不覆盖仍有效的单项限制。|
|L4 产品账号限制|GoFurry 范围的在线服务|最高授权及复核；按明确允许项保留账号、安全、申诉、数据处理。公共匿名能力仍可能可用。严禁连带 Identity 其他应用、自动退会、清库。|有明确时限或人工复核，不把重新登录、换设备、恢复账号当成解除。|

安全冻结、生命周期和业务限制是三条独立判断路径。身份未验证不允许读私人数据。安全原因被拒不能生成违规结论。关注需要分别判断“能否加边、是否展示、是否保留、何时物理清理”，其中只有取消或正式清理才删除关系。建议不要把所有细粒度处罚继续映射到今天 `public_relation_users` 所检查的单行 community_limits。

## 14. 推荐的数据模型

只描述职责，未创建任何 E3 迁移。命名为示意。

|对象|建议落点与最小字段|保留及并发规则|
|---|---|---|
|举报记录|沿用一人一票的 support_tickets 与 history，沿用 review_reports 和 share_reports。资料举报新增专门快照关联，记录目标字段、主体、版本、原因、时间。|一条举报属于一个举报人，允许多位独立举报同一个对象。相同主体、对象、版本的重试返回原记录。不同版本不应被旧票据吞没。|
|举报案件|首版用对象类型、业务对象 ID、版本或快照摘要作为分组键，聚合查询给 Admin。|保留每份原始提交，工单是沟通状态权威。确需跨票独立指派、合并或案件状态时再建案件表及关联表。|
|内容处置记录|追加式决定台账，保存公开号、目标稳定标识、对象/版本、动作、内外原因、操作员、时间、请求号、可选证据和前序决定。|一项决定可来自多票或主动巡查，举报不必产生处罚。撤销追加事件指回原决定，禁止覆盖原始记录。|
|能力限制|独立的限制实例，关联决定、主体、产品域、能力、起止和解除记录。|同人同能力允许多条，不能使用一行覆盖。主查询按主体、作用域与时间过滤。到期由请求时判断。|
|证据|资料文本快照、公开字段清单、来源版本、摘要、受控对象引用、保留截止和冻结标记。实际需要图片留存时再建证据对象及访问记录。|禁止存签名 URL。用独立生命周期做清理；对删除用户保留最小不可逆关联，按政策去标识化。|
|操作审计|A admin_audit_logs 与 G management_operations、review_actions、report_access 等保留既有责任。|操作人的尝试、结果、证据读取和实际处置决定分开。保留请求号与业务版本用于对账，不把证据正文写入通用日志。|

**证据生成与误删防护**

- 整体主页举报只快照当时可见且与投诉相关的身份字段；昵称、网站、简介各自保存规范值和指纹。网站不抓取。头像绑定不可变 prefix，封面绑定 asset + revision + framing，评价绑定 ID + revision。其他行为优先引用已存在的服务端事实，不接受前端自报处罚对象。
- 先校验发起人、对象可见性和内容模式，再由服务端捕获。文本在同一事务中读取；对象存储与 PostgreSQL 没有跨系统原子提交，图片需可重试的保全状态及失败回收，避免清理先于复制。不要为此新增消息队列。
- 执行 L1 时重新取当前对象，检查版本和内容指纹，不匹配则提示“对象已更新”，允许保留旧案调查，禁止把旧处置无条件应用到新版本。当前 cover_revision 不能充当整个用户资料的版本。若要求区分改后又改回相同文本，需字段级修订号。
- 向举报人返回受理与结论，向被处置人只返回本人决定、对外理由和申诉入口。运营按职责访问原文，跨案查询脱敏。不把内部原因或其他举报者对话发给任一方。
- 证据期限需覆盖复核窗口及必要争议留置，到期清理对象和快照，保留最小审计事实。注销不应无限保留个人信息，也不能因外键级联误删仍有合法留置义务的证据。具体期限及例外待审批。

## 15. 推荐的服务端权限判断方式

1. **现有会话为前置条件**。复用 `Private → withSession → WithRead/WithUser`、`authorize`、`readSnapshot` 与生命周期行锁。对游客分享、游客工单、公共读取分别保留既有证明。只在 GoFurry 业务层判定处置，不向 Identity 写社区标签。
2. **按真实动作执行**。在 G 增加小型动作枚举和领域判定函数，接收当前主体、业务动作、必要目标及权威时间。按开始时间已到、未解除、截止为空或仍在未来筛选，任一匹配的有效限制即可拒绝。每条解除只作用自身。对支持、安全、隐私收紧、撤回及导出按具体对象列出允许项，禁止把 POST 一律算写操作。
3. **事务内复核**。同一主体写入与管理处置使用一致锁顺序，先主体再具体对象。在真正改变状态、签发授权、确认上传、公开分享、写出事件之前检查。签发前通过不能替代确认时检查。把操作回执、决定、限制变更和必要收件事件放在同一业务事务，重试按请求号去重。
4. **读取端也要执行**。主页不可见要覆盖 PublicProfile、VisibleCover、作者 profile 链接、公开关系人数及列表、关联证据预览等。另决定是否隐藏已有评论与署名。公开查询先过滤，再聚合、排名、分页。避免仅在 `/me` 加布尔字段或给每个列表项发一条查权请求。继续保留 signed content mode 与私人 no-store 边界。
5. **反馈与失效**。客户端仅拿面向本人的必要状态和稳定错误码，复用 session tag、广播、可见性恢复等失效方式。权限失败与 401、临时故障分开，普通业务限制不能触发全站登出或清空设备偏好。到期以服务端实时判定为准，定时器仅辅助通知和清理。

## 16. 现有风险与缺失能力

|性质与优先级|证据与影响|最小改动及阶段|
|---|---|---|
|已确认 · 高|`community_limits` 一人一行，`community_manage` 通过评价作者寻找目标。连续限制会改写先前范围，解除不能表达多条并存。|B 先对有效旧限制做明确迁移及兼容映射，再停旧写入口。只留一份有效性权威。|
|已确认 · 高|`community_submit` 的既有举报查询不比较 revision，`tickets.tsx` 的快照和当前审核对象可能不同。|C 分版本去重，D 操作前展示差异并作版本绑定。|
|已确认 · 高|`profile.go:editable` 同时挡清空和移除，`review_change` 同时挡取消点赞。另一侧，昵称、头像或公开偏好没有等价覆盖。|B 建明确的撤回与扩大曝光动作矩阵。不要粗暴给所有路由套同一禁令。|
|已确认 · 高|`support_submit` 和 `report_source` 的 appeal 绑定分享，直接复用会拒绝跨域决定或错误解释上下文。`withUser` 在恢复期阻断普通业务。|E 前置完成最小申诉链路；申诉和受限认证可用之前不启用 L4。|
|已确认 · 中|头像公共 URL 可缓存；旧版本退役与 `review_reports` 的文字快照不能保全图片。|C 引入受控证据保全，D 移除时按版本清理，明确 CDN 时效。|
|已确认 · 中|`share_locked` 只处理分享；已签发上传和查看授权在有效期内独立工作。|B 在签发和确认均查权，F 验已签链接、重试及旧授权窗口。|
|潜在 · 高影响|Admin OperationsManage 覆盖审核、限互动、工单及指定预览。若新接口沿用同一能力，可能过度授予资料或原图权限。现未证实任意图库越权。|D 将敏感动作分开，G 同时核验。审计受控证据访问，核对真实 IAM。|
|潜在 · 中|临时停页只改页面可能漏掉封面代理、关系视图、有效作者与旧缓存；`inbox_state` 删除消息后也可能无处查询处罚。|B 统一公开资格，E 建独立本人详情，F 逐投影验证。|
|未核实|生产数据库角色、服务凭据权限、实际缓存清除、外部邮件、留存与合规时限、全量用户数据导出。|上线前由对应负责人验证。本次没有越权探测、私有内容读取或生产操作。|

## 17. 最小实施方案及跨仓库顺序

|阶段|范围和依赖|最小验收|
|---|---|---|
|E3-B 处置记录与权限基础|G 先定动作语义与契约，按需增量迁移决定、限制和旧单行限制。接入真实写入与公开投影。A 先确认契约。|并存、部分撤销、到期、账号切换、撤回例外、会员与私人文件不受误伤。未具备申诉时不得启用全产品限制。|
|E3-C 用户举报与证据|G 的 API、Main、支持工单和必要的证据存储。沿用 review_reports，接入资料快照和按版本聚合。仅在现有受控服务无法保全时评估 Edge 增量。|同版本去重，多人保留，修改后不丢旧案；越权读取失败，证据过期按策略处理。|
|E3-D Admin 治理|G 先提供管理读、版本校验写、幂等回执及能力约束。A 更新集成契约、固定权限、票据与用户页面，展示读写结果和冲突。|跨角色拒绝、双侧审计、旧版本不能误删新版、无通用私人浏览权限。|
|E3-E 账号状态、消息与申诉|G 复用消息和工单，A 增加申诉复核。建议把最小本人状态读取和申诉入口与 D 并行，在处罚写入向运营开放之前验收。|关闭公告仍有必要通知，删除通知后仍可查看；同一决定只有一个活跃申诉，限制中可以回复。|
|E3-F 联合 QA|隔离环境联查 G 与 A，用本地 Identity 正常授权。涉及 Worker 才验证对应短期授权。|角色、撤销、到期交叠、注销与恢复、跨产品旧会话、缓存、数据导出及受限资源回归。|

**顺序**　GoFurry 先发布内部契约并独立验证，Admin 按契约接入，再联合放开动作。原则上不用改 Identity、Start、Notification；Workspace 仅在确有独立上传限制或读写 UI 需求时调整。无需新微服务、统一规则引擎或处罚积分。此处为路线建议，本轮未进入 B。

## 18. 需要产品负责人确认的决策

1. **范围**　共享昵称和头像限改是否独立于主页编辑？强制停页是否仍保留已合法发布的评价、署名、关注边及本人撤回权？建议默认保留，违规项按版本单独处置。
2. **限制组合**　旧单行 community_limits 如何拆分，普通只读期间哪些删除、取消、举报、紧急反馈动作必须放行？建议不自动扩展到 Start 或私人图库。
3. **证据与注销**　选择可见裁剪还是完整底图，谁能批阅，保全多久，申诉结束及账号删除后的留置和去标识化规则是什么？需要法务与隐私负责人确认。
4. **运营权限**　operator 可否直接执行资料移除、限期限制或无限期限制？哪些要求独立复核？私人内容调查建议单案特授权，不复用运营通用能力。
5. **申诉与送达**　申诉截止、允许重开次数、跨域重复规则、原处置人是否可复核，以及是否需要独立“社区治理”来源。建议先用系统来源和可长期查询的本人状态。
6. **全产品限制**　是否确需首期 L4？若必须启用，先定义最小认证、身份找回、数据导出、存储保留及付费权益处理规则。建议首期只落地能由当前管理与申诉闭环支撑的 L1、L2。

**审计结论**　先解决版本化证据、明确能力范围和可复核决定，再扩大处置范围。当前已有工单、评价审核、分享治理和管理回执足以支撑第一版，不需要替换身份系统。
