# 02　PostgreSQL 存量与历史增长

## 测量口径

只统计图库链路有关的 39 张 public 实表，包含共享的账号、通知、发布、工单与治理。站点、游戏、收录、广告等其他产品表不随图片数外推。S0、S1 是相继扩容的同一隔离库。当前开发库只执行显式只读 catalog 查询，`n_live_tup` 是估值，可能因统计延迟偏小甚至为 0。附表中的 S1 是精确 count，未在真实库对业务表做全表扫描、ANALYZE 或维护。开发环境只提供聚合体积，不暴露用户记录。

* `tools/db/fixtures.sql` 与 `seed.py` 用固定 314159 派生 ID、名称、语言及尺寸分布。每千账户含 100/1,000/5,000/10,000/50,000 图账户各一，其余约 33–41 图。每账户 8 个目录、深 4 层、12 标签、3 个相交相册、2–4 条有效/动态/过期/撤销链接。每图 1–3 标签，约 5% 回收站、2% 保护，前 20 张有分级；每五人 1 工单、3 条记录，每 25 人一个举报，每 50 人一个已结束处置。约 1/3 来源链接、作者。以 60,000 至约 286 万 B 原件、三份变体结构、Unicode 文本和真实键长度做容量负载。维度离散，未按生产相机分布拟合。
* 每批 500 行 SQL 建意图、插图、确认，使用真实索引、触发器和 FK，不经浏览器或限速器。此处同周大量申请仅测表空间，不能外推为 API QPS。没有真实百万份对象。小批用户与孤立占位表的一页下限会抬高平均值。不同相册数量、来源密度、长期审核比率属于变化因素，另测 churn、历史插入和治理，不把不活跃账户按重度估计。
* `space.py` 记录 heap 主 fork、pg_indexes_size、TOAST 关系总量（含其索引）和剩余 fork。总数只加一次。`pg_database_size` 含系统与其他表，不与上述合计相加。JSON 中 sample 是前 5,000 行 pg_column_size 均值，**不含索引或表空闲空间**。stats 顺序为估计死元组、插入、更新、HOT 更新、删除、自动 vacuum 次数。页缓存未冲刷，更新后测量与冷备恢复的差异不能视为可以立即腾空的磁盘空间。
* 数字采用十进制 MB/GB，明细中明确标为 KiB 的使用 1,024。原始文件 [S0](data/space-S0.json)、[S1](data/space-S1.json)、[逻辑恢复](data/space-restored.json)、[开发库只读估值](data/dev-catalog.json)。S2、S3 和 1/3/5 年投影见 [09](09-capacity-and-cost-model.md)。

|样本|主表 MB|索引 MB|TOAST MB|其他 MB|合计 MB|平均 B/图|
|---|---:|---:|---:|---:|---:|---:|
|S0，100 人 1 万图|45.253|22.847|0.229|0.319|68.649|6,865|
|S1，千人 10 万图|434.332|210.354|0.229|0.565|645.480|6,455|
|同 S1，逻辑恢复|291.717|139.887|0.229|0.508|432.341|4,323|

从 S0 到 S1，多 90,000 图及其配套关系，边际 **6,409 B/图，折 640.92 MB/十万**。不能把每个账户都乘一个固定行成本后又加进上述总数。恢复态前述千人份的 users、account_lifecycle、allocated_uids、user_storage、inbox_membership 合计约 0.96 MB，加文件夹标签相册外壳约 7.41 MB。含图库和全部关系按 432.34 MB 估。用户每张图平均费用并非单个 image tuple 大小。

## 成本来源及生命周期

* S1 逻辑恢复后 images 182.56 MB、uploads 151.75 MB、标签关联 42.67 MB、相册成员 24.94 MB、分享成员 17.40 MB。原图字节账 146,002,750,000 B，与 SUM(original_bytes) 相等，预留为 0。每张图一个 confirmed 意图，复核两份 JSONB 不同的行数为 0。平均 manifest 894.89 B，十万份第二份逻辑载荷约 89.49 MB。确认回查、授权环境、复合 FK、替换溯源与清理依赖均在，不能简单给 confirmed 加 TTL。可评估把已确认意图压缩到身份、环境、时间、必要哈希和结算列，前提是原子替换、幂等及按版本回收均仍成立。
* `share_items.present=false` 持续保留历史集合，旧 alias、blocked 与 pinned 仍承载恢复后不得自动公开的含义。历史探针保留 13,901 个不在当前集合中的成员；重新加入并非全新授权。原图永久删除、链接行删除才通过 FK 移除对应项。撤销仅改 phase、清密码并递增版本，过期是读取时判定，轮换原位替换 slug。永久撤销可单独制定成员压缩规则，过期可延期与可重新同步的历史不能按同一规则清空。
* `history.py` 在恢复库一次性增加各 100,000 条合成记录，测 pg_total_relation_size 变化，最后回滚。已撤销链接体 63.545 MB、每链接一个成员另 49.938 MB、每条约四段短双语文本的工单回复/内部备注 53.412 MB。合计单图历史分享约 **113.48 MB/十万**，若平均 10 个仍存成员，线性估约 563 MB/十万。页复用和 B-tree 分裂均影响边际值。不能直接套用到每条 5,000 字的长工单。见 [history](data/history.json)。
* 在 `user_storage` 等同一主键热点，更新可以 HOT 复用。`gallery_uploads` 状态变化影响部分索引，写入态明显大于恢复态。未发现仅凭列前缀即可安全删除的重复索引，特别是 content_id 唯一与 owner/image/content 复合唯一分别负责物理身份与引用关系。面向组合过滤的扫描见 05。长事务会拖住可见性地平线，单次 ANALYZE 不等于清理；检查最老 xact、autovacuum 和租约队列，不以 dead 一次采样判断泄漏。

## 资产不增长的 60 个月实验

[原始月表](data/churn.json) · [VACUUM 后 pgstattuple](data/churn-space.json)。升级样本库有旁路 100 张静止图片与 1 条旧分享。目标账户固定 1,000 张。每月生成 200 个成功版本、10 份取消/过期意图，替换动态集合，编辑 50 条作者，按快照分两次销毁 200 个旧原件，创建并撤销 20 条各指向 5 个不删除成员的链接，2 条回复触发站内事件。每月重置模拟周窗口，到期正文按约 6 个月压缩。使用真实表、队列生成和通知函数，物理完成用瞬时成功替身移除队列，跳过真实时间、发送及租约；不测外部吞吐。`tools/db/churn.py` 约 28 秒完成五年事务，极端压缩时间下不能指望自动清理频率等同于五年运行。

|时点|目标图|已撤销链接|总成员含旧链接和动态历史|通知事实 / 仍有正文|清理前对象组|相关文件 MB|
|---|---:|---:|---:|---:|---:|---:|
|起点|1,000|0|10|0 / 0|0|7.73|
|30 天|1,000|20|310|2 / 2|210|8.80|
|90 天|1,000|60|910|6 / 6|210|10.76|
|180 天|1,000|120|1,590|12 / 12|210|15.07|
|365 天|1,000|240|2,190|24 / 12|210|17.79|
|3 年|1,000|720|4,590|72 / 12|210|51.86|
|5 年|1,000|1,200|6,990|120 / 12|210|86.67|

所有检查点确认意图 1,000，原件合计与结算相等，取消/过期在模拟清理后不再占预留。最后一次普通 VACUUM 后总文件 86.22 MB，其中主堆 56.80 MB，活元组 3.83 MB，死元组 0，**空闲 52.69 MB**。这部分可以再写，不等于可用系统盘立刻增加。剩余空间包括索引和页结构。月表 WAL 是同集群 LSN 差，60 轮约 135.30 MB，含同期后台工作，不应视为单行固定写放大。活行增长和写后高水位应分别预测。

## 全表索引

A 为业务资产或当前事实，B 为可再生成派生，C 为临时/幂等，D 为业务历史，E 为需审计的记录。混合表分状态列出。无独立 TTL 的历史若没有运营决策，会随事件持续增长。同步事务失败统一回滚后由调用者重试，CASCADE 与父事务同成败，未单设批次的同步写不享有后台分批保证。循环按下一轮重取，单个任务租约及重试见 08。下表的“保留”是建议，不改变现行政策。所有 FK 详细动作、索引名称及占用见 space-S1.json。

|表|分类|产生与增量|当前生命周期 / 触发 / 批量|建议|外键指向|
|---|---|---|---|---|---|
|account_lifecycle|A/C|产品账户与删除栅栏，随账户|retired 10 分钟且无头像和图库待办，ReleaseFences 每轮 500|缺少清理可能滞留，保留至物理完成|—|
|allocated_uids|E|首次开户留号，随历史账户|无回收，独立于资料|按防复用契约长期留最小键|—|
|users|A|当前账户、资料、tier|最终注销事务移除|按存活账户保留|account_lifecycle, allocated_uids|
|user_sessions|C|登录、续期和撤销|过期批 500，撤销批 50，注销级联|短期，观察最老撤销|users|
|avatar_uploads|C|头像预留、弃用前缀|发布消耗或后台 50，确认窗后再等 5 分钟，失败退避|不删仍被引用版本|account_lifecycle|
|user_storage|A|每个用量账户余额与周计数|滚动覆盖，注销级联|当前值必要，需可复核|users|
|gallery_folders|A|目录、回收与祖先|手动删或 720h，过期空叶目录 100，注销显式处置|随树保留，观察深层排空|gallery_folders, users|
|gallery_images|A|原图发布和版本替换|回收站 720h 后批 250、手动快照或最终注销；pending 不按超额自动删除|必要，注意环境与确认 FK|gallery_folders, gallery_uploads, users|
|gallery_uploads|A/C|每个意图、三变体清单|30 分钟确认窗，过期按 50 账户，取消/过期无清理工作后逾 1 天批 500；confirmed 随当前版本|压缩重复字段，不能直接删凭据|gallery_folders, users|
|gallery_cleanup|C|每个待处置物理版本|到时批 50，两扫间隔至少 5 分钟，失败退避至 60 分钟|滞留无自然上限，必须追至成功|account_lifecycle|
|gallery_tags|A|按用户创建词条|用户删除或注销|未使用词条保留给用户|users|
|gallery_image_tags|A|标签关联，随图及平均标签数|解绑、标签或图片删除级联|随现有关系|gallery_images, gallery_tags|
|gallery_albums|A|相册、封面及顺序|用户删除或注销|保留至解除|album_members, users|
|album_members|A|每个相册与图的交叉边|移出或两端删除，封面置空|保留手工顺序|gallery_albums, gallery_images|
|gallery_shares|A/D|每条链接及原位计数|轮换复用行，撤销与到期不删，注销级联|活跃有额度，历史需归档决策|users|
|share_items|A/D|每链接每含过的图片|离开置 present=false，图或链接物理删除级联|撤销残局可压缩，需保留必要的版本屏障|gallery_images, gallery_shares|
|gallery_ratings|A|每个已分级内容|替换前删旧分级，删图级联|保留当前，平台历史另存|gallery_images|
|share_imports|C|转存申请绑定来源|确认后 DiscardImport，取消等待意图清除级联|不应独立保留|gallery_uploads|
|storage_overages|D|每轮超额|恢复标 ended，注销级联|持续累积，保留最小义务依据|users|
|storage_reminders|D|每周期七节点、邮件结果|取消与解决不删，随周期级联|投递审计需确定期限|storage_overages|
|inbox_clock|A|全局序号|单行覆盖|长留，观察写热点|—|
|inbox_membership|D|会员区间与发布号|变更结束上一区间，用户删除级联|随等级切换增加，超出分发历史后评估合并|users|
|inbox_preferences|A|每用户偏好|覆盖或注销级联|保留|users|
|inbox_events|A/D|发布、工单、超额与处置事件|到期/撤回每轮最多 100 清正文，个人/周期有级联|事实可累积，区分正文与凭据|publications, storage_overages, support_tickets, users|
|inbox_state|C/D|按需已读、个人删除|事件失效再 180 天批 500 转聚合，注销级联|长期有效广播随触达增长|inbox_events, users|
|inbox_archive_counts|B|每事件汇总已读|聚合覆盖，随事件级联|源已删后不可仅靠当前状态恢复|inbox_events|
|publications|A|关联公告和通知来源|按操作切版本、撤回、归档，定时批 10|随运营条目，保留发布身份|—|
|publication_actions|E|发布操作|无独立 TTL|按审计期留最少字段|publications|
|support_tickets|D/E|反馈、举报、申诉|关闭不删，注销 owner 置空|关联身份字段仍需最小化策略|support_tickets, users|
|support_history|D/E|回复、内部备注、操作|随消息数，无默认到期|审计与私密正文分层定期|support_tickets|
|support_files|C/D|截图及占位|未提交 1h，已解决含附件满 168h 转关闭批 64，终态 720h 后批 16 工单；物理批 16、重试 10 分钟；未关联移除标志满 24h 批 500|物理成功后保留已关联占位|support_history|
|support_limits|A|普通反馈人工限制|手动解除或到期批 32，注销级联|仅留当前，历史由工单保留|support_tickets, users|
|support_requests|C|操作幂等 token|逾 7 天批 500|高峰看清理速度|support_tickets|
|support_alert_config|A|运营开关与状态|单例更新|小固定成本|—|
|support_alerts|C/D|群提醒、合并与未处理|领取聚合至 500，空闲补录批 100，失败五次耗尽，完成无统一 TTL|历史随事件，建议保留聚合键与最小终态|support_tickets|
|share_reports|E|每举报目标版本与案件|工单关联，无对原件强 FK，无 TTL|不阻塞资源删除，按审计与申诉期|support_tickets|
|report_access|E|受控预览访问|追加，无独立 TTL|按运营读取量，定期聚合需先确认审计政策|support_tickets|
|share_decisions|E|每次限制、纠正、恢复|期限或 ended 控制生效，不删历史|保留恢复链，避免孤立不可追溯证据|share_decisions, share_reports, support_tickets|
|management_operations|E|受信运营变更幂等/审计|无统一 TTL|按操作量，明确重放窗口与最小凭据|—|

## 每表空间

开发读数为估行/总 KiB。后六列是 S1 实测。其他 fork 包含在合计。无活行时不给出每行成本。开发堆、索引、TOAST 分项见 dev-catalog.json。

|表|开发估行 / KiB|S1 行|主 KiB|索引 KiB|TOAST KiB|总 KiB|分摊 B/行|
|---|---:|---:|---:|---:|---:|---:|---:|
|account_lifecycle|14 / 56|1000|64|64|8|160|164|
|album_members|87 / 56|107573|8872|20848|0|29752|283|
|allocated_uids|14 / 24|1000|40|40|0|104|106|
|avatar_uploads|0 / 112|0|0|32|8|40|—|
|gallery_albums|8 / 64|3000|416|592|8|1040|355|
|gallery_cleanup|0 / 64|0|0|24|8|32|—|
|gallery_folders|27 / 72|8000|1040|1552|8|2632|337|
|gallery_image_tags|121 / 72|200022|14960|34128|0|49120|251|
|gallery_images|114 / 440|100000|119064|82192|8|201320|2062|
|gallery_ratings|44 / 24|20000|1024|632|0|1688|86|
|gallery_shares|23 / 128|2750|776|1080|8|1888|703|
|gallery_tags|17 / 64|12000|1192|2064|8|3288|281|
|gallery_uploads|114 / 376|100000|253336|46336|8|299768|3070|
|inbox_archive_counts|0 / 8|0|0|8|0|8|—|
|inbox_clock|1 / 56|1|8|16|0|24|24576|
|inbox_events|51 / 208|0|0|72|8|80|—|
|inbox_membership|14 / 32|1000|64|56|8|152|156|
|inbox_preferences|1 / 24|0|0|8|0|8|—|
|inbox_state|23 / 40|0|0|16|0|16|—|
|management_operations|910 / 264|0|0|8|8|16|—|
|publication_actions|85 / 64|0|0|8|8|16|—|
|publications|43 / 416|0|0|72|8|80|—|
|report_access|1 / 32|0|0|8|8|16|—|
|share_decisions|6 / 144|20|8|104|8|120|6144|
|share_imports|0 / 8|0|0|8|0|8|—|
|share_items|117 / 128|45000|6112|14504|8|20656|470|
|share_reports|10 / 64|40|8|48|8|64|1638|
|storage_overages|1 / 40|0|0|24|0|24|—|
|storage_reminders|0 / 40|0|0|32|8|40|—|
|support_alert_config|1 / 32|1|8|16|8|32|32768|
|support_alerts|12 / 72|0|0|40|8|48|—|
|support_files|2 / 104|0|0|48|8|56|—|
|support_history|74 / 128|600|200|184|8|416|710|
|support_limits|0 / 24|0|0|16|8|24|—|
|support_requests|36 / 48|0|0|16|8|24|—|
|support_tickets|27 / 320|200|56|320|8|408|2089|
|user_sessions|8 / 144|0|0|32|8|40|—|
|user_storage|3 / 56|1000|16792|80|0|16904|17310|
|users|14 / 64|1000|112|96|8|240|246|

S1 的 user_storage 在 199,000 次更新中 HOT 195,632 次，统计时 autovacuum 已有 2 轮；gallery_uploads 更新 100,000 次，HOT 为 0，估计死元组 89,917。时间点不同统计也会变化。已有索引与当前授权连接的绑定细节见 JSON。
