# 主站内容模式与条款确认

主站默认 SFW。访客首次选择 NSFW 时，必须分别确认年龄条件并接受当前版本的服务条款。再次选择 SFW 会保留已接受的同版本条款。Start 的外部搜索选项与关闭外链提示的本地偏好独立管理。

## 配置与发布检查

- API 私有 YAML 中的 `server.web_read_token` 必须与 Web 的 `web_read_token` 一致。仅 Web 使用 `nsfw_confirmation_key`。两个密钥分别随机生成 32 字节，编码为无填充 base64url。使用持久私有配置，重启或换版时保留原值。旧版 API 的 `server.nsfw_preview` 已移除，新版本拒绝该字段。
- 生产 Web 指定 `public_origin: https://gofurry.com` 和私网 `api_origin`。开发时按 [Web 示例](../apps/web/config.example.yaml)设置实际回环地址。发布时协调 API 与 Web 的配置和版本，先确保 API 接受 Web 授权，再验证 Web。回退时连同对应版本的配置一起恢复。
- 网关保留实际 Host 与 Origin，将 `/api/v1/preferences/content`、SSR 和主站目录、搜索及互动转发给 Web。对公网请求清除外部提供的内部授权、内容模式和读客户端头。仅信任明确配置的代理和它重建的单一访客地址。API 仅在 Web 服务凭据与 NSFW 模式头同时有效时，在当前事务内允许读取相应已发布内容。
- CDN 不得共享缓存携带确认凭据的动态请求、偏好接口、含 `Set-Cookie` 或 `private, no-store` 的响应。保留 `Vary: Cookie` 和索引限制。发布验收用两个独立会话交替请求同一个受限地址，验证匿名 404、确认后 200 且不缓存、不索引、无详情分享元数据，再核对匿名结果和 SFW Sitemap。
- Terms、Privacy 和 Legal 在公网维持待审提示和 `noindex`。确认弹窗使用同一份条款正文。年龄自行声明不能替代法律要求的年龄验证。上线前核对适用的地区访问限制，不能以签名 Cookie 代替地区管控。

## 凭据

Web 校验同源 POST 和双项声明，签发绑定公开源站的 HMAC 签名 `gf-nsfw-confirmation`。这枚 host-only Cookie 记录模式、年龄声明、条款接受及版本、签发和到期时间，使用 `HttpOnly`、`SameSite=Lax`、路径 `/`，HTTPS 下启用 `Secure`。有效期 365 天，在最后 30 天内访问主站或复核偏好可续期。未确认者不会自动获签。

清除 Cookie、凭据过期、签名或接受版本失效都会恢复 SFW。需要重新接受条款时更新 `termsAcceptanceID`，展示文案及修订日期独立维护。标签页只传递变更信号，实际状态由服务端复核。已公开的 CDN 对象和第三方媒体由各自服务控制。
