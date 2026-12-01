# Harvest V2-C 产品接入验收

验收环境为 Windows 原生进程和 PostgreSQL 18，检查从 Harvest `875fad6`、GoFurry `d589bee`、Admin `dd67dd3` 的 `develop` 开始。时刻统一使用 Asia/Shanghai。

## 产品协议

| 路径 | 凭据与职责 |
| --- | --- |
| GoFurry `GET /internal/v2/harvest/sources/steam` | 区域专用清单凭据，返回 `app_ids`。有效 Steam 来源和通过录入规则的待录入项均可参与。 |
| GoFurry `GET /internal/v2/harvest/sources/web` | 区域专用清单凭据，返回规范化、去重的 `urls`。有效游戏和站点支持草稿状态。 |
| Harvest `GET /internal/v2/results/{provider}/snapshot` | 产品区域凭据。用 `next_page` 读完整份清单，再原子应用并保存该 Provider 的初始 cursor。 |
| Harvest `GET /internal/v2/results/{provider}?after=…` | 同一产品区域凭据。增量、本地事实和 cursor 在同一事务提交。成员版本改变重新获取快照，`history_expired` 记入本地缺口。 |
| Harvest `GET /internal/v2/results/{provider}/content` | 正文恢复使用来源、结果 section、请求条件和内容哈希的精确组合，仅可取回当前清单成员仍保留的正文。 |
| Harvest `GET /internal/v2/discovery/steam/catalog` | 产品区域凭据只读发现。仅按 GoFurry 区域录入流程筛选出的候选进入采集清单。 |
| Admin `/api/v1/harvest`、`/gofurry/operations` | 通过 Admin 登录和现有权限操作产品、统一计划、网络和运行。管理凭据和代理配置保存在服务端，变更有审计。 |

Steam 数据通过 AppID 关联 GameSource，Web 通过 Origin、域名和有效 SiteAddress 关联。来源条件、真实出口和观测时刻随数据保存，V2 资料的本地来源引用和历史来源分开。Events 用 Announcement GID 与实际语言关联文章和独立互动计数。正文不变的价格确认仍建立新的确认时刻。Players 以真实小时和观测时间保存，同人数重复采样仍计入历史，缺失小时保持空缺。采集和消费写入资料与事实，正式内容和人工素材选择由产品的既有发布流程管理。

## 开发库迁移与数据核对

| 库 | 验证结果 |
| --- | --- |
| `harvest_dev` | 复用现有 Harvest V2 Schema，Goose 版本 10。管理协议更新复用现有表。 |
| `gofurry_cn_dev` | 从 `202611240005` 前向迁移到 `202612030008`，共应用 7 项迁移，覆盖 V2 游标、Steam/Web 投影、Events 和来源关联。 |
| `librecosta_admin_dev` | 版本 `202611050002`，现有登录、权限与审计表支持新网关。 |

迁移前分别备份 GoFurry CN 和 Admin，并将备份恢复到两个独立的本机 PostgreSQL 库验证前向迁移。以同一时区比较备份与实际库，逐行核对 31 个游戏、31 个站点、33 条地址、62 条已发布资料、62 条人工媒体稿、10 项素材库选择、6 条呈现项和现有 Admin 账号，比较结果均一致。历史事实和已保存素材继续使用其原有来源记录。见 [GoFurry 的区域运行说明](harvest-v2-go-furry.md)。

## 真实开发环境

GoFurry CN 两个实际产品清单均同步成功，Steam 有 31 个有效 AppID，Web 有 32 个去重 Origin。Harvest Center、两台原生 Worker、CN API 和消费进程、Admin 均连接现有开发库运行。直连组执行 Steam 和 Web，代理组执行 DNS 和 RDAP。每类计划共享其请求类别的真实出口额度。实际开发环境没有另设共享上游账号额度，跨出口共享账号额度通过独立原生 PostgreSQL 用例验证。

直连组的 Steam Storefront、Steam Web API、Web HTTP 各按 60 秒 30 次配置，代理组 DNS 为 60 秒 30 次、RDAP 为 60 秒 20 次。两台 Worker 各有 2 个活动槽位。运行期间观察到共享窗口容量归零、后续窗口继续推进。同一全域轮次内等待容量的任务继续排队，未提高上游限额。

持久化计划采用下表周期。Steam Details 与 Assets 使用美国英语及中国大陆简体中文两组条件。Events 使用英语和简体中文，Web 使用 CN 出口。

| 计划 | 周期 |
| --- | --- |
| Steam Players | UTC 整点，每小时全域 |
| Steam Details / Events | 每日 04:00 / 04:35 |
| Steam Assets / News | 每 7 天 |
| Web HTTP | 每 6 小时 |
| Web DNS / TLS | 每日 03:10 / 03:50 |
| Web Robots / Sitemap / RDAP / Assets | 每 7 天 |

### Steam 实际采集

| 计划 | 来源 | 工作项 | 成功 | 部分成功 | 失败 | 未完成 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Players（01:00） | 31 | 31 | 30 | 0 | 1 | 0 |
| Details | 31 | 62 | 55 | 0 | 7 | 0 |
| Assets | 31 | 62 | 62 | 0 | 0 | 0 |
| Events | 31 | 62 | 57 | 0 | 5 | 0 |
| News | 31 | 31 | 28 | 0 | 3 | 0 |

01:00 的实际调度轮次为 `01a2328c-8b9d-704b-ad21-913fdb53e4a9`，30 个有效 CN 样本均写入该小时。该轮之前的 00:00 Run 是 V2-B 单对象检查，统计以产品清单生效后的全量轮次为准。持续周期记录截至本次验收，后续小时实测待积累。Details 与 Events 的失败主要为请求超时和连接错误。Catalog 独立发现走原生测试，实际 Worker 配置没有 Steam Catalog API Key，开发库没有启动 Catalog 采集计划。

实库中的 GoFurry Steam 投影核对到 55 条地区价格事实、1,494 个 V2 素材版本、来自 28 个 AppID 的 132 条公告语言记录及相应互动确认。R4 已写入免费状态、平台支持、发行及语言事实。

### Web 实际采集

| 计划 | 来源 | 成功 | 部分成功 | 失败 | 未完成 |
| --- | ---: | ---: | ---: | ---: | ---: |
| HTTP | 32 | 23 | 9 | 0 | 0 |
| DNS | 32 | 32 | 0 | 0 | 0 |
| TLS | 32 | 30 | 0 | 2 | 0 |
| Robots | 32 | 23 | 0 | 9 | 0 |
| Sitemap | 32 | 7 | 0 | 25 | 0 |
| RDAP | 32 | 25 | 0 | 7 | 0 |
| Assets | 32 | 2 | 12 | 18 | 0 |

每个计划纳入 32 个来源。DNS 完成 256 次真实查询。TLS 允许复用同出口已取得的有效证书结果，Run 诊断保留复用原因。RDAP 原轮次有 3 个来源在 IANA 注册局映射中缺少端点；修复后以 `rdap_registry_missing` 结算，归还对应额度，原轮次没有重新发起。Sitemap 和 Assets 的失败涉及站点缺少资源、Robots 限制及来源应答问题，按上游和预算返回结果。

本轮 12 条实库采集 Run 在 01:28:40 前全部结算，共 472 个工作项，374 项成功、21 项部分成功、77 项失败、0 项未完成。GoFurry 的 Web 消费已保存 368 条站点当前技术记录和 345 条站点范围覆盖记录，覆盖依据真实观测时刻。两个实际 Worker 的请求账本均有已结算记录。

## 原生启动

从各服务仓库执行对应命令。三个默认 `config.yaml` 均为本机私有配置。Worker 2 使用已有独立配置与持久化节点身份。各应用迁移都先执行状态检查，GoFurry 和 Admin 的迁移目录位于各自的 `services/api/migrations`。

~~~powershell
# Harvest
task build
./bin/harvest.exe migrate status --config ./config.yaml
./bin/harvest.exe serve --config ./config.yaml
./bin/harvest.exe worker --config ./config.worker.yaml
./bin/harvest.exe worker --config ./.local/v2-cutover-20261202/worker-02.v2.yaml

# GoFurry
task migrate ACTION=status
go -C services/api run ./cmd/api --config ../../config.yaml

# Admin
task build
./bin/librecosta-admin.exe migrate status --config ./config.yaml --dir ./services/api/migrations
./bin/librecosta-admin.exe serve --config ./config.yaml
~~~

本机 Harvest Center 使用 `18080`，Workers 使用 `18083` 和 `18084`，GoFurry CN 公开 API 和私有 Management 使用 `17321` 和 `17324`，Admin 使用 `17345`。GoFurry API 同进程启动区域消费。配置中 Harvest operator、Harvest product、Worker、GoFurry inventory 与 Admin 到 GoFurry 的连接各用独立凭据。

## 独立区域验证

CN 与 INTL 使用同一 GoFurry Windows 原生二进制、不同 PostgreSQL 18 库、不同清单凭据及公开和私有 HTTP 端口。两套清单返回各自来源，公开监听器访问清单为 404，跨区域清单凭据为 401。独立结果消费测试使用两套 PostgreSQL 库和 loopback V2 HTTP，验证同一 AppID 的本地业务资料和价格按区域独立，公开 API 实际返回各区响应头。该环境用于协议和数据隔离验收，真实开发业务库只配置了 CN，INTL 实际出口和跨境部署本轮未测。

## 端到端检查

- Harvest 原生 PostgreSQL 覆盖相同请求条件下的跨产品去重、结果分页和 410、两 Worker 协同、共享账号额度和预计容量。Goose 与 sqlc 校验均通过。
- GoFurry 的原生 `task check:collection` 在两区各自通过，覆盖新增、修改、撤下来源，草稿和候选纳入，Catalog 筛选，快照中途续页，更新与快照并发，重复回放、原子回滚与真实历史缺口。Steam 投影覆盖两类事件、全格式媒体、价格确认、重复人数的独立小时样本和 R4 事实。旧历史与新来源并存的人工审核和素材保持验证通过。
- GoFurry 实库断连检查使用临时原生公开进程连接同一 CN PostgreSQL，将其 Harvest URL 指到明确未监听的本机端口。连接拒绝期间，游戏和站点列表、详情均为 HTTP 200，并标记 CN 区域。独立启动的原生 Web SSR 使用实际 CN API，Chrome 在禁用 JavaScript 时读取已发布游戏详情为 200。
- Admin 的隔离 PostgreSQL 和浏览器使用实际 Harvest Center 与 GoFurry 来源接口。以隔离 Admin 身份保存同值 Worker 配置，版本从 1 增至 2，两条审计以同一请求 ID 关联，启停及并发配置保持原值。实际 Admin 开发库服务的就绪、登录页和匿名 API 均通过检查。现有私有登录凭据返回 401，该库中已有账号逐行保持一致。
- 最终二次浏览器复查通过 Admin 读取真实已发布游戏资料、采集状态、素材与 Rich Details，公开 API 亦返回 200。独立迁移回归覆盖相同市场语言条件下媒体与 Rich Details 分开存储，以及修复后保留已选封面与画廊素材版本。
- GoFurry 的原生 Go 检查、Web 构建与类型检查通过。Edge 并发首轮有两个既有时间断言失败，Chrome 双并发复跑通过 88 项、跳过 3 项条件式天气实网检查。INTL Chrome 的 3 项治理检查也通过。
