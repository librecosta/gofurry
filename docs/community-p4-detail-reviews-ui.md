# COMMUNITY-P4 · 详情评价与资料纠错

本地验收于 2026-12-31。范围为 GoFurry Main 与既有 PostgreSQL 评价读取函数。Admin、Identity、Worker 和产品权限未变更。

## 使用与实现

- 游戏和网站详情页通过 `apps/web/src/main/community/detail-reviews.tsx` 共用摘要、推荐统计、筛选及评价流。普通 Tab 只取摘要，评价 Tab 用同一个响应同步两处展示。纠错图标分别位于游戏分享旁和网站访问按钮旁，继续使用本地化 `/submit?kind=game_fix|site_fix&target=…` 预选目标。
- `quick-review.tsx` 的 `ReviewDialog` 接受已知目标和当前评价快照，个人中心保留类型选择和搜索。`reviews.tsx` 共用态度、正文、剧透、提交、删除确认、正文折叠和举报。点赞使用 Heart，分享复用 `SharePopover`。审核及受限入口指向个人评价或服务状态。
- 先应用 `services/api/migrations/202612310033_detail_reviews.sql`，再更新 Web。本地已备份、事务检查正反向并通过 Goose 应用。没有新表或新 API。既有 `community_read` 对 `reviews` 每批返回 12 行，其他分页口径不变。`yes/no` 包含有效纯态度，`texts/text_yes` 用于文字筛选。少于 5 人不显示百分比或比例条，达到门槛后取整数百分比，80% 起绿色，50% 起琥珀色，更低为红色。
- `attitude=yes|no` 和 `sort=popular|oldest` 为可选 URL 状态，默认全部、最新。按发布时间和 ID 稳定排序，获赞最多优先按有效点赞数。复用 `profile/append.tsx` 的窗口观察、手动重试和末尾提示。直达链接用 `review` 指定首批定位，不逐页追查。返回作者链接前的位置时只保留最近一次滚动坐标及批次，最多额外取 3 批，重新核验内容。
- 只有游戏有效正文可以标记剧透。揭示和长文折叠独立。沿用 E3 单条优先、账号匿名的不可揭示锁，未筛选的列表可含锁，加载以 `more` 为准。锁不贡献态度、文字统计或筛选结果。

## 本地验收

[阿门罗](http://127.0.0.5:17320/zh/games/8dywsw5r932g4ekq/armello?tab=reviews) 40 推荐、8 不推荐、34 条正常文字、2 个锁。[Anthrocon](http://127.0.0.5:17320/zh/sites/x4yjt3620d0h3zp8/anthrocon-org?tab=reviews) 30 推荐、8 不推荐、26 条正常文字、3 个锁。增量样例使用本机 QA 账号，`%LOCALAPPDATA%/GoFurry-Community-QA/p4-data.py` 按固定 ID 跳过已有样例，不重置 P3 数据。

- Main 类型检查通过。对本地 9 个目标核对汇总及态度筛选，阿门罗三种排序均跨批无重复，锁响应不含正文和态度。
- Chromium 实看 1440 中文亮色游戏、960 英文深色网站、390 手机布局。验证主账号在小丑牌发表纯态度、修改为不推荐文字、删除，最终恢复零条。验证两个纠错目标、剧透揭示与收起、匿名直达与分享地址、冻结入口、两种锁、滚动追加和作者页返回。Admin 本地管理查询返回 200。
- 分页沿用 offset，跨批并发增删可能移动边界。前端按 ID 去重，聚合变化时重读首批。未做真实手机软键盘、多浏览器或并发写入回归，未实际发送新的举报或纠错工单。未执行完整构建、全仓测试或部署。
