# 游戏素材库

| 对象 | 存储与职责 |
| --- | --- |
| 当前来源素材 | `game_assets` 按来源、能力、素材角色、素材身份、语言和商店市场保存当前候选。 `game_asset_variants` 保存同一素材的可用资源。 |
| 运营采用 | 采用来源素材时，把实际名称和完整资源复制到独立素材。相同资源可再次采用同一条记录。人工图片和视频链接直接写入素材库。 |
| 产品展示 | `game_asset_presentations` 和 `game_asset_presentation_items` 按游戏、语言和用途保存展示配置。正式发布将编辑稿复制到独立的已发布快照。 |

Steam 的同一个 Movie ID 可包含海报、MP4、WebM、HLS 和 DASH。Screenshot ID 关联原图与缩略图。StoreBrowse 标准与 2× 规格共用素材身份。AppDetails 和 StoreBrowse 的独立角色保留各自来源。语言及市场继续隔离，采集出口由来源观察记录。来源绑定停用后，相关候选退出管理列表。

Consumer 在持久化来源投影和游标的事务内更新候选。可信完整结果可以替换其范围的候选集合。截断、不完整和失败结果保留此前有效资源。来源变化不会修改已采用或已发布的素材。

## 私有 Management API

路由前缀为 `/internal/v1/ops/games/{public_id}`。写入沿用 Management 身份、区域、Request ID、回执及 Game Revision。每页最多 32 条，单次最多提交 64 项变更。

| 方法与路径 | 契约 |
| --- | --- |
| `GET /assets` | 当前来源素材。支持 `after`、`platform_code`、`kind`、`category`、`locale`、`source_role`，按素材 UUIDv7 分页。 |
| `GET /assets/{asset}` | 读取单个素材及其资源。 |
| `GET /asset-library` | 查询已采用素材和人工素材，筛选及分页规则与来源素材一致。 |
| `POST /asset-library` | 添加已上传的图片或外部视频链接。 |
| `PATCH /asset-library` | 使用 `revision`，`add` 接受候选素材 ID，`remove` 接受已采用素材 ID。移出素材库后，已有展示引用仍有效。 |
| `GET /asset-presentation` | 用语言、展示状态和角色读取配置。画廊按稀疏位置分页。 |
| `PATCH /asset-presentation` | 使用 `revision`、`locale`、`set`、`remove`。位置由 `slot` 与 `position` 标识。配置引用已采用的 `asset_id`，可同时选择其 `variant_key`。 |

共用、英文和简体中文配置继续支持横向封面、竖向封面、背景与有序画廊。公开卡片、Showcase 和 Profile 使用与发布语言匹配的正式展示快照。正式发布沿用预览令牌及既有发布资格，公开读取应用区域和内容偏好规则。
