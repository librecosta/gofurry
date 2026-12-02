# GoFurry 与 Harvest V2

CN 和 INTL 使用相同的代码和接口，各自连接区域 PostgreSQL。每个区域单独配置来源清单凭据和 Harvest 产品结果凭据。应用启动不执行数据库迁移。公共 API、SSR 和已有目录读取从本地获取业务数据。

## 来源清单

在私有 YAML 的 `management` 节配置 `address`、现有管理 `token` 和独立的 `harvest_source_token`。只有 Management 监听器提供以下接口。Harvest Center 以来源清单凭据发送 `Authorization: Bearer …`。

| 路径 | 响应 | 成员条件 |
| --- | --- | --- |
| `GET /internal/v2/harvest/sources/steam` | `{"app_ids":["434000"]}` | Draft 或已发布游戏的启用 Steam 来源，以及尚未建立 GameSource 的有效待处理 Steam 候选。 |
| `GET /internal/v2/harvest/sources/web` | `{"urls":["https://example.com/"]}` | Draft 或已发布站点的启用地址，按 Harvest Web 支持的公开 HTTP(S) Origin 去重。编辑器保留完整业务 URL。 |

接口返回单一完整数组。合法空清单返回 HTTP 200，读取异常或超过成员上限返回非成功状态。站点或游戏归档、来源停用、候选拒绝后，下次完整同步移除相应成员。保留区域数据库中的既有事实、手动选择和历史关联。

## 录入与消费

- 通过 Admin 游戏或网站管理单条预填和创建草稿。带来源的草稿与首次采集意图在同一事务保存，后台自动同步清单并提交即时采集，复用有匹配条件的预填资料。Harvest 暂时不可用时，区域服务会在 24 小时内退避重试提交。已收录条目继续参与周期采集。Steam Catalog 发现能力独立保留。
- 区域库迁移 `202612030009` 创建首次采集待提交记录。开发验收通过 Admin 创建网站，后台复用了 HTTP、TLS 和 RDAP，并在本区域立即可读到原有网页资料。原生 PostgreSQL 测试验证 Harvest 暂时返回 503 时延后提交，恢复后交给 Harvest 处理。
- 配置 `harvest.url` 和 `harvest.results_token` 后，产品读取 Snapshot 和 Incremental，将区域结果和游标同事务保存。可选设置 `harvest.poll_interval` 和 `harvest.page_size`。
- `harvest.discovery.enabled` 可启用 Steam Catalog 的区域扫描。它只读取 Harvest 独立 Catalog，只有通过现有区域筛选和入库额度选中的候选才会进入清单。新发现候选由普通计划取得的 Steam Details 判定产品类型，DLC 或试玩版等不会自动成为完整游戏。
- Harvest 管理界面负责产品接入、全域计划、Run、Worker、出口组和预算。GoFurry 管理器保留业务来源和本地摄取状态。

## 旧数据的保留边界

旧 `collection_sources` 和 `collection_bindings` 保存历史来源及生效期。历史展示继续使用已有 `collection_current`、`collection_consumer` 和关联的 `collection_plans`、`collection_plan_bindings` 读取 Steam 证据、Site 技术信息和年鉴。V2 结果拥有独立的本地游标，新的采集范围由产品源清单决定。已有审核记录、发布快照、手选素材、文案所引用的观察标识和旧候选决定保留。旧预填记录留供追溯既有草稿文案出处。

旧目录扫描的游标和 Job 字段属于已退役的本地运行状态。V2 Catalog 使用新的 `harvest_v2_catalog` 游标，保留已入库候选的业务记录。GoFurry 已移除 V1 Consumer、ACK、重置、远端同步、预填与逐对象计划接口。

原 D1–R4 采集验收记录保留相应版本的操作证据。当前启动入口为 `go -C services/api run ./cmd/api --config <private.yaml>`。验证时分别记录隔离 PostgreSQL 测试、实际开发库迁移状态、Windows 原生 HTTP 或 Worker 操作结果。

在 Windows 原生 PostgreSQL 18 上准备两个新的回环数据库，库名以 `_native_test` 结尾，分别以区域私有夹具 YAML 配置。

~~~powershell
task check:collection "RESULTS_CONFIG=<absolute-results-yaml>" "INVENTORY_CONFIG=<absolute-inventory-yaml>"
~~~

测试验证数据库边界后应用迁移。两个夹具各自写入测试数据，按同样方式用独立 YAML 和数据库验证 INTL。

## V2-D-R1 出口与结果读取

区域服务独立消费 Harvest 公共 Steam 结果，使用实际商店市场、币种和语言作业务筛选，结果保留 Worker 实际出口。V2 公共详情、公告、市场价格、玩家小时样本与 R4 变化可来自合法的国际出口。相同市场和语言的媒体与 Rich Details 内容在切换出口后复用已有投影，公告沿用编辑身份并单独保存最新观测的实际出口。已采用的素材和生效的编辑内容继续引用原始版本。

`202612030010` 推进区域库的 Steam 读取和来源字段。先在对应区域执行 `task migrate ACTION=up CONFIG=...`，再启动 API 和结果消费。Web HTTP、DNS、TLS 继续按实际观测地区保存，Auto 内容可以用于网页资料。CN 与 INTL 的真实网络与隔离验证结果见 Harvest 的 V2-D-R1 验收记录。
