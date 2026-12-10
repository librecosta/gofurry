# GoFurry 与 Harvest V2

CN 和 INTL 使用相同的代码和接口，各自连接区域 PostgreSQL。每个区域单独配置来源清单凭据和 Harvest 产品结果凭据。应用启动不执行数据库迁移。公共 API、SSR 和已有目录读取从本地获取业务数据。

## 来源清单

在私有 YAML 的 `management` 节配置 `address`、现有管理 `token` 和独立的 `harvest_source_token`。只有 Management 监听器提供以下接口。Harvest Center 以来源清单凭据发送 `Authorization: Bearer …`。

| 路径 | 响应 | 成员条件 |
| --- | --- | --- |
| `GET /internal/v2/harvest/sources/steam` | `{"app_ids":["434000"]}` | Draft 或已发布游戏的启用 Steam 来源。 |
| `GET /internal/v2/harvest/sources/web` | `{"urls":["https://example.com/"]}` | 未归档且未闭站的站点中具有开放归属周期的地址，按 Harvest Web 支持的公开 HTTP(S) Origin 去重。编辑器保留完整业务 URL。 |

接口返回单一完整数组。合法空清单返回 HTTP 200，读取异常或超过成员上限返回非成功状态。站点或游戏归档、来源停用后，下次完整同步移除相应成员。保留区域数据库中的既有事实、手动选择和历史关联。

## 录入与消费

- 通过 Admin 游戏或网站管理单条预填和创建草稿。带来源的草稿与首次采集意图在同一事务保存，提交事务后主动唤醒执行器，启动和空闲每 60 秒补查。Harvest 已确认来源成员时直接受理，缺少成员时才刷新该产品的来源清单。暂时不可用时，持久意图按退避继续重试。已收录条目继续参与周期采集。
- 区域库迁移 `202612030009` 创建首次采集待提交记录。开发验收通过 Admin 创建网站，后台复用了 HTTP、TLS 和 RDAP，并在本区域立即可读到原有网页资料。原生 PostgreSQL 测试验证 Harvest 暂时返回 503 时延后提交，恢复后交给 Harvest 处理。
- 配置 `harvest.url` 和 `harvest.results_token` 后，产品读取 Snapshot 和 Incremental，将区域结果和游标同事务保存。启动及主动唤醒时立即检查，空闲默认每 60 秒检查，积压时继续分批读取。可选设置 `harvest.poll_interval` 和 `harvest.page_size`。无新增结果时最多每两分钟写入一次同步确认。
- Harvest 管理界面负责产品接入、全域计划、Run、Worker、出口组和预算。GoFurry 管理器保留业务来源和本地摄取状态。

## 旧数据的保留边界

旧 `collection_sources` 和 `collection_bindings` 保存历史来源及生效期。现有 V1 技术及证据读取继续使用对应的历史数据。年鉴读取本地 V2 事实、覆盖和变更。V2 结果拥有独立的本地游标，新的采集范围由产品源清单决定。已有审核记录、发布快照、手选素材、文案所引用的观察标识和旧候选决定保留。旧预填记录留供追溯既有草稿文案出处。

Web 结果按 `observed_at` 匹配各站点的 `site_address_periods`。迟到结果可以补入有效历史周期，开放周期中的最新观测用于当前事实。新地址和恢复运营沿用即时采集请求的 `refresh`，以取得归属开始后的观测。同一 Origin 下独立网站各自保留地址周期和观测归属。

Steam Catalog 已退役。升级区域 GoFurry 服务前，从私有 YAML 删除旧的 harvest.discovery 配置段。保留既有候选和历史新闻数据，区域采集清单由正式业务来源生成。GoFurry 已移除 V1 Consumer、ACK、重置、远端同步、预填与逐对象计划接口。

原 D1–R4 采集验收记录保留相应版本的操作证据。当前启动入口为 `go -C services/api run ./cmd/api --config <private.yaml>`。验证时分别记录隔离 PostgreSQL 测试、实际开发库迁移状态、Windows 原生 HTTP 或 Worker 操作结果。

在 Windows 原生 PostgreSQL 18 上准备两个新的回环数据库，库名以 `_native_test` 结尾，分别以区域私有夹具 YAML 配置。

~~~powershell
task check:collection "RESULTS_CONFIG=<absolute-results-yaml>" "INVENTORY_CONFIG=<absolute-inventory-yaml>"
~~~

测试验证数据库边界后应用迁移。两个夹具各自写入测试数据，按同样方式用独立 YAML 和数据库验证 INTL。

## V2-D-R1 出口与结果读取

区域服务独立消费 Harvest 公共 Steam 结果，使用实际商店市场、币种和语言作业务筛选，结果保留 Worker 实际出口。V2 公共详情、公告、市场价格、玩家小时样本与 R4 变化可来自合法的国际出口。相同市场和语言的媒体与 Rich Details 内容在切换出口后复用已有投影，公告沿用编辑身份并单独保存最新观测的实际出口。已采用的素材和生效的编辑内容继续引用原始版本。

`202612030010` 推进区域库的 Steam 读取和来源字段。先在对应区域执行 `task migrate ACTION=up CONFIG=...`，再启动 API 和结果消费。Web HTTP、DNS、TLS 继续按实际观测地区保存，Auto 内容可以用于网页资料。部署区域与实际采集出口独立。

## V2-G 结果完整性

Snapshot 和 Incremental 的 Web Partial（例如只读取了 HTML 前缀）可以保存在 provider cache，完整结果优先。只有完整结果可写入站点 Current、Coverage 和 Changes。同一轮抓取的独立 HTTP 区段仍可按其完整性正常投影。Steam 素材和详细资料沿用现有截断与解析诊断。素材重复确认复用现行候选，实际变化按语义身份就地更新。Steam 变化队列正常间隔 60 秒，事实清理单独每小时执行。Steam 活动页按已验证的文章交付。旧式公告保留 `event_gid=0`，按各自的公告 GID 建立独立的业务条目。

Consumer 的故障日志包含 provider、同步阶段、处理步骤、来源、区段、结果位置及最近成功同步时间。页面事务失败保留上一次成功检查点。完整确认优先复用本地同内容哈希的完整结果，缺失时使用 Harvest 的内容读取接口。Web 内容明确无法取得时记录同步缺口，并在下一轮重建 Snapshot。

Web HTTP、DNS、TLS 的更新及样本原文保留 30 天。重复确认更新站点观测和同步检查点，复用当前原文。Consumer 定期分批清理过期原文。站点事实、已发布年鉴以及年鉴中的事实证据标识使用独立的领域存储。

RDAP 在 Harvest 按注册域名采集，并以各订阅主机名交付。GoFurry 通过主机名匹配站点地址，事实中的域名仍为注册域名。
