# Harvest V2-D 开发验收

2026-12-02，Windows 原生环境，时间为北京时间。业务验收使用持久化 CN 开发库、现有出口与真实上游。Admin 浏览器使用隔离的登录测试账号，连接同一套实际 Harvest 和 CN GoFurry。INTL 的验证范围为隔离 PostgreSQL 中的来源及结果消费，未测量真实跨境部署。

## 运营流程

- 游戏和网站的列表提供单独新建、批量录入和批量采集。游戏编辑先填写发行来源，网站从完整访问 URL 开始。预填默认仅补空，运营可明确覆盖。表单可以先保存草稿，也可以在草稿保存后立即采集。采集失败会显示原因，草稿和人工文案保留。
- 游戏的来源页、素材页和官方公告页，以及网站详情，调用同一套即时采集并显示等待、运行、部分完成和失败。GoFurry 区域 Consumer 导入新结果后，相关页面会重新读取本地资料。采集只更新来源事实和候选数据。
- 原「游戏收录」导航和手动候选入口移除。事实维护进入 GoFurry 运营概览。Steam Catalog 保持独立来源发现能力，当前开发环境未启用。
- Admin 网络按 Worker、节点、真实出口组和请求类别显示与编辑。多个路径引用同一真实出口组时显示共用预算。共享额度位于高级配置，可为空。接口沿用既有部署和服务端凭据。
- Steam 官方公告使用 Store Events。Steam 新闻简报仅作为可手动选择的备用能力。实际开发库中 `steam.news` 的常规计划已停用，已有简报仍可读取。

## 接口与复用规则

| 接口 | 用途 |
| --- | --- |
| Harvest `POST /internal/v2/product/{provider}/collection-requests` | 以区域 Results 凭据提交 `execution`、`source_keys`、`kinds` 和可选 `refresh`。返回请求 ID 和包含 Run ID 的各来源状态。 |
| Harvest `GET /internal/v2/product/{provider}/collection-requests/{id}` | 查询同一产品、区域和 Provider 的请求。 |
| Harvest `GET /internal/v2/product/{provider}/collection-requests/{id}/prefill?source=…` | 读取申请范围内的实际结果。Steam 返回中英文请求中实际可确认的文案和 AppDetails 证据。Web 只为预填采集 HTTP，返回页面语言、元数据、最终地址、重定向和来源引用。 |
| Harvest `POST /internal/v2/product/{provider}/sync` | 主动同步调用方的该 Provider 完整来源目录。 |
| Harvest `GET /internal/v2/management/on-demand/runs` | 运营查询手动与预填 Run，并沿用运行详情和容量诊断。 |
| GoFurry 管理 `/collection-requests`、`/collection-requests/{id}`、`/collection-requests/{id}/prefill` | 经 Admin 服务端认证转发，识别现有来源、返回实际语言，并保持浏览器与 Harvest 私有凭据隔离。 |
| GoFurry 管理 `POST /{games\|sites}/{id}/collection` 和 `POST /{games\|sites}/collection/batch` | 为已有业务对象发起指定采集项。创建 API 支持 `collection_kinds` 并返回采集身份或后续错误。 |

手动和预填使用常规 Run、Work、Worker 和实际预算。同条件在途 Work 可复用，现有成功资料优先复用六小时内的匹配记录。显式刷新会请求新资料，已有同小时 Players 则继续复用。常规与即时 Work 按调度规则轮换，预填资料在正式保存前不会加入产品目录。保存后主动同步清单和唤醒区域 Consumer。已有 Web Origin 的本地结果也可立即关联至新保存的业务 URL，保留原始观测时间。

## 持久开发环境

| 数据库 | 最终版本 | 实际执行 |
| --- | --- | --- |
| `harvest_dev` | `11` | 原生 Goose 前向应用 `00011_on_demand.sql`，先在 V2 版本 10 的开发备份副本应用一次；核对真实库迁移记录和 Steam 新闻简报计划。 |
| `gofurry_cn_dev` | `202612030008` | 实际执行 Goose up/status，本轮沿用现有区域结果及业务模型。 |
| `librecosta_admin_dev` | `202611050002` | 实际执行 Goose up/status，沿用现有登录与审计。 |

三个库在变更前已做本地备份。原有业务内容、Admin 账号、Worker 私有 YAML 和上游限额继续使用。两个临时游戏与两个临时网站已通过运营归档，之后主动同步两份目录。验收 AppID 退出清单，两个临时网页地址退出清单，原有同 Origin 的网站仍保留。Steam 清单回到 31 项，Web 目录的去重 Origin 数为 32。

## 实际采集记录

| 流程 | 实测 |
| --- | --- |
| Steam 双语预填与保存 | AppID `413150` 保存前未进入清单。通过浏览器取得实际 `schinese/CN` 和 `english/US` 名称、摘要及 AppDetails；编辑后的草稿名称成功保留。创建后进入目录，即时请求直接复用了两条 Details。GoFurry 导入两套 Details、Rich Details、Media、Price、一套独立 Assets、四条公告文章与四条互动记录。该即时请求最终 5 项完成、2 项因传输失败。 |
| Steam 批量录入及采集 | 已收录的 AppID 被识别，`000620` 与 `620` 合并，无效输入单列。选择 Portal 2 后创建草稿并启动批量采集，复用两条 Details，并获得公告及 Players。最终 4 项完成、3 项因超时或传输失败。 |
| Players 小时槽 | 16:00–17:00 使用 AppID `620` 的真实样本。连续两次显式刷新分别完成并标为复用。样本数为 1 → 1，两个请求没有新增网络授权。 |
| Web 预填与立即采集 | `https://anthrohio.org/` 使用真实 HTTP 200 网页的英文名称和简介。保存的完整访问地址包含查询参数，采集使用原 Origin，网站仅填写英文并正常创建。立即采集复用了 HTTP 和 TLS，并取得 RDAP；DNS 部分完成，Robots 传输失败，Assets 与 Sitemap 因无法取得 Robots 规则失败。独立试验中 `example.com` 返回传输失败，输入得到保留；另一个网站显示等待状态。 |
| Web 批量录入与直接关联 | 浏览器识别已存在的完整地址、标记无效行，并保存同一 Origin 的另一个无路径、带查询参数的地址。草稿创建后，数据库立即可查到 HTML、HTTP、TLS、RDAP 和 DNS，使用区域库已有证据。 |
| 已有来源单项采集 | 通过真实 Admin 会话分别提交游戏 Details 和网站 HTTP，两个请求都完成并报告复用。GoFurry Public 游戏与网站接口、SSR 首页均返回 HTTP 200。 |
| 周期与即时共用预算 | AppID `909820` 的两条即时 Details 绑定到正在等待的周期 Work。观察窗口内，直接出口的 Steam Storefront、Steam Web API、Web HTTP，以及 DoH 出口的 DNS 均同时处理过周期与即时请求。未上调预算。 |
| 原生 Worker 与网络界面 | 浏览器显示两个在线 Worker、各自路径、真实出口组、类别和实时预算。最后一次重启后的采样中，`dev-cn-worker-01` 结算并使用了 15 笔授权，`dev-cn-worker-02` 为 3 笔。未修改现网认证或限额。 |

网络失败及配额等待按实际结果记录。真实验收验证了新草稿保存后自动进入清单，以及即时采集与已有周期的共用。两个临时游戏随后归档，未等待其下一轮全域周期。Players 验证范围为上述单个实际小时槽。

## 原生测试与启动

- Harvest 与 GoFurry 运行 Go 全量测试、vet 和 SQLC diff。Harvest 原生 PostgreSQL 验证预填区域隔离、目录隔离、周期在途复用和同小时 Players。GoFurry 原生 CN/INTL 数据库验证来源清单及区域结果消费。
- Admin 运行 Go 全量测试、vet、SQLC diff、前端类型检查、生产构建及针对录入、来源、运行维护、权限和网络管理的 16 个 Chromium 用例。真实浏览器另外走通两种类型的预填、保存、批量录入与单项采集。
- Harvest 工作目录运行 `harvest serve --config config.yaml` 与两次 `harvest worker --config <各自私有 YAML>`。Center 监听 `127.0.0.1:18080`，两个 Worker 分别在 `18083` 和 `18084` 提供就绪检查。
- GoFurry 工作目录运行 `task dev:api` 与 `task dev:web`。开发 Web 在 `127.0.0.1:17320`，Public API 在 `17321`，区域管理和来源目录在 `17324`。
- Admin 工作目录运行 `task build`，再运行 `./bin/librecosta-admin.exe serve --config config.yaml`。开发界面在 `127.0.0.1:17345`。服务间凭据和代理信息来自既有私有 YAML。
