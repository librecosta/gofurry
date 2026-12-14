# GoFurry 生产部署

在 INTL Linux 主机部署 Web 与 API。PostgreSQL 和 Redis 自行维护，接入独立的 Docker 私网 `librecosta-backend`，以 `librecosta-postgres` 和 `librecosta-redis` 为本机网络名，或在 YAML 中填写实地址。CN 主机上的 Harvest Center 与 Admin 通过私有 HTTPS 接入。使用 Docker Engine 28+、Compose 2.33.1+、仓库所钉住的 Go 与 Task。 [端口发布](https://docs.docker.com/engine/network/port-publishing/) · [Compose 网络](https://docs.docker.com/reference/compose-file/services/#gw_priority)

新主机可执行 `docker network create --internal librecosta-backend` 创建中间件私网。宿主机原生运行的 PostgreSQL 或 Redis 则使用容器可达的宿主私网地址，并只允许授权网络访问 5432 或 6379。

## 构建与配置

生产 Linux amd64 主机使用 GHCR 产物，只需要 Docker Engine 与 Compose。构建由 GitHub-hosted runner 完成。选择与镜像对应的正式部署配置，可用 Git 获取：

```sh
git fetch origin master
release='替换为正式完整提交SHA'
git merge-base --is-ancestor "$release" origin/master
git switch --detach "$release"
```

在仓库外创建 `/srv/apps/gofurry/images.env`，将占位值换为发布记录中的 SHA 或完整 Digest。GoFurry Web 和 API 选择同一正式提交。生产固定版本，`latest` 只用于识别最新发布。

```sh
GOFURRY_API_IMAGE='ghcr.io/librecosta/gofurry-api:sha-<已验收的完整提交SHA>'
GOFURRY_WEB_IMAGE='ghcr.io/librecosta/gofurry-web:sha-<同一完整提交SHA>'
```

在同一维护终端加载镜像配置，再执行下文命令：

```sh
set -a
. /srv/apps/gofurry/images.env
set +a
```

备用源码构建在构建机执行。按工具链和本机架构准备相应镜像：

```sh
# 备用源码构建，构建机安装仓库规定的 Go、Task 和 Docker
task check:docker
export GOFURRY_API_IMAGE=gofurry-api:local GOFURRY_WEB_IMAGE=gofurry-web:local
```

生产工作目录示例为 `/srv/apps/gofurry`。以 [API](compose/config.example.yaml)、[Web](compose/web.example.yaml) 和 [迁移](compose/migrate.example.yaml) 模板分别创建外部 `api.yaml`、`web.yaml`、`migrate.yaml`，替换所有占位值。用独立文件和权限控制密钥。API、Migrator 以 UID 65532 运行，Web 以 Node 镜像的 `node` 用户运行。提供可读文件与目录，迁移配置只供维护命令使用。

- PostgreSQL 使用 `gofurry_runtime`。Redis 使用独立 ACL 用户 `gofurry`、DB 0 和键前缀 `gofurry:v1:{gofurry}:`，命令范围见 [ACL 示例](database/redis.acl.example)。把相同私有密码配置在 Redis 和 API。私网外使用经过验证的 TLS。Redis 保存缓存、限流和去重临时状态，不能代替 PostgreSQL 的业务数据。
- 对象存储填真实 S3 Endpoint、区域、Bucket、此 Bucket 专用凭据及 HTTPS 媒体域。账号按上传、读取、列举、删除实际需要授权。保持存储版本、对象键和 PostgreSQL 的媒体引用一起备份。
- Web 和 API 使用相同的私有 `web_read_token`。交互统计按实际公开来源设置独立的 `navigation.interaction_hmac_key`。Admin 令牌、Harvest inventory 令牌、Harvest product results 令牌必须分开。公开 URL 固定 `https://gofurry.com`。升级前移除 API 的 `server.nsfw_preview`，仅在 Web 私有 YAML 配置独立且持久的 `nsfw_confirmation_key`。按[内容模式发布检查](../docs/main-content-confirmation.md)核对服务授权、网关和缓存。法律页面继续待审。
- GeoIP 使用有权使用的 DB-IP City Lite MMDB，建议固定路径为 `data/geoip/dbip-city-lite.mmdb`。GeoNames 手选城市索引用 `task cities:init` 在可用 Python 的维护机器上生成，再复制到外部 `data/cities/`。API 里路径相对于 `api.yaml` 在容器中的位置。天气启用时填 QWeather 实际 Host、Developer/Project/Credential ID 和已注册的 PEM 私钥，钥匙放在只读 `data` 挂载中。天气、GeoIP 和 GeoNames 可在对应资源就绪后启用。

## 空库与更新

在实际 PostgreSQL 18 实例的维护连接上，以管理员执行一次 [provision.sql](database/provision.sql)。以下 `psql` 使用维护者已确认的 PostgreSQL 连接参数。在交互终端设置两个账号的独立密码。每次有待应用迁移，先确认目标与可恢复备份并停止业务写入，再用迁移账号执行。

```sh
psql -X -d postgres -f deploy/database/provision.sql
psql -X -d postgres -c '\password gofurry_migrator'
psql -X -d postgres -c '\password gofurry_runtime'

migrate_gofurry() {
  docker run --rm --network librecosta-backend \
    --mount type=bind,src=/srv/apps/gofurry/migrate.yaml,dst=/run/migrate.yaml,readonly \
    "$GOFURRY_API_IMAGE" migrate "$1" --config /run/migrate.yaml --dir /app/migrations
}
migrate_gofurry status
migrate_gofurry up
psql -X -U gofurry_migrator -d gofurry -f deploy/database/grants.sql
migrate_gofurry status
```

`grants.sql` 刷新 Runtime 权限。网站和游戏互动需要对公开视图执行 `FOR SHARE`，因此仅在这两个视图的 `id` 列上授予 `UPDATE`。迁移账号拥有业务库和历史账本，运行账号没有 DDL 权限。空库执行全部现行迁移，无需导入旧站数据。

## 入口与日常操作

- 宿主 Nginx 按 [示例](compose/nginx.example.conf) 将 Web 3000、API 8080 分开转发。SSR 和 Start 及目录、广告、互动使用同源 relay，其余公开 API 转发 Go API。Nginx 写入经验证的单一访客地址。若前面有 CDN，由维护者按实际官方网段配置可信来源，再使用 Nginx 确认后的地址覆写，禁止直接转发客户端提供的链。
- Compose 默认桥 `172.29.96.0/28` 提供稳定地址。若网段冲突，修改 Compose、Nginx、API Management 监听和两侧受信代理配置。回环 17320/17321 用于宿主诊断。Management 仅绑定应用私网 IP 17324，宿主通过单独的私网 HTTPS 名称转发 Admin 的 `/internal/v1/` 和 Harvest 的两个来源清单。公开站不转发 `/internal/`。CN 服务凭据和连接见 [Admin](https://github.com/librecosta/admin/tree/develop/deploy) 和 [Harvest](https://github.com/librecosta/harvest/blob/develop/docs/operations.md)。

```sh
export API_CONFIG_FILE=/srv/apps/gofurry/api.yaml
export WEB_CONFIG_FILE=/srv/apps/gofurry/web.yaml
export API_DATA_DIR=/srv/apps/gofurry/data
gofurry() { docker compose -f deploy/compose/compose.yaml "$@"; }
gofurry config --quiet
gofurry up -d --no-build --wait
gofurry ps
gofurry logs --tail 100 -f api web
gofurry stop
```

按下文更新顺序滚动更新。若改动桥地址，先停止并重建项目网络。确认回环 `/readyz`、公开站及私有授权接口。保存数据库一致备份、媒体、私有 YAML、外部数据文件和 TLS 入口配置。Redis 的临时缓存可重新生成，迁移时不清空共享实例。

## 更新顺序与回退

1. 取得选定的 master 提交与对应镜像版本。比较新旧提交的 Compose、YAML 示例及迁移目录。更新外部镜像与私有配置，保留上一版 SHA 和配置。
2. 在 Compose 项目执行 `gofurry config --quiet` 和 `gofurry pull`。用选定镜像执行上文 `migrate_gofurry status`。
3. 有待应用迁移或 `deploy/database/grants.sql` 有变化时，验证备份可恢复并停止受影响的写入。仅在有待应用迁移时执行 `migrate up`。两种情况都要执行目标提交的 `grants.sql` 并复查 `migrate status`。
4. 运行 `gofurry up -d --no-build --wait`，然后检查就绪、`ps`、日志和关联服务。生产只更新指定镜像。
5. 若数据库结构和持久状态仍兼容，可把镜像与配置切回先前 SHA 或 Digest。数据库恢复是独立操作，需停止写入并按已验证的备份恢复数据库及关联状态。检查介于备份点与恢复之间的写入、媒体和采集游标。

## 发布分支

`develop` 提供日常快速检查。将验证通过的提交推进到 `pre-master`，候选检查通过后再推进到 `master`。正式构建要求 master 与通过验证的候选代码树一致。正式镜像用完整 SHA 标识。若维护者为选定提交提供正式版本标签，发布同时生成该标签。
