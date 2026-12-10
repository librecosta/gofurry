# Main 内容模式与条款确认

CN 始终读取 SFW。INTL 默认读取 SFW。当前条款仍待正式法律审阅，公网配置保持 SFW。

## 本地验收

使用隔离数据库与非露骨测试条目。API 的 INTL 私有 YAML 需要 loopback 监听、`server.nsfw_preview: true` 和 `server.web_read_token`。Web 的 INTL 私有 YAML 需要 loopback 的 `api_origin` 与显式 `public_origin`、匹配的 `web_read_token` 和单独生成的 `nsfw_confirmation_key`。两个密钥都使用随机 32 字节的无填充 base64url 表示，保持在私有 YAML。浏览器从 loopback 地址访问。Web 和 API 分别执行各自的开放检查。生产配置保留真实公网 canonical origin，省略本地验收开关和签名密钥。

Web 服务端在同源 POST 中校验两个声明和 `termsAcceptanceID`。只有已验证的签名凭据才能让 Web 使用现有服务间令牌向 API 请求 NSFW。未认证的内容模式请求头无法提升 API 公开资格。合资格响应保持 `private, no-store` 和 `noindex`。条款发生需要重新确认的实质变更时，更新 `termsAcceptanceID`。文本修订日期独立维护。

## 后续隐私政策所需信息

- `gf-nsfw-confirmation` 记录模式、年龄自行声明、条款接受、接受标识、签发时间和过期时间。它使用 HMAC 签名并绑定签发 Web origin，14 天固定有效，HttpOnly、SameSite=Lax、路径 `/`，HTTPS 使用 Secure。
- `gf-main-content` 只记录 NSFW 界面同步提示，14 天有效，可由同站脚本读取。两枚 Cookie 均为 host-only，切回 SFW 时由服务端同时清除。刷新和页面跳转不会延长有效期。
- 年龄由用户自行声明。实现没有身份识别信息、持久接受记录或用户标识。已公开的 CDN 对象和第三方媒体地址的直接访问由各自服务控制。
