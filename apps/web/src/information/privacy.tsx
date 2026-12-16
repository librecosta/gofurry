import type { ReactNode } from 'react'
import { localizedPath, type Locale } from '../locale-path'
import { InternalLink, Link } from '../main/ui/actions'
import { Table } from '../main/ui/data-display'
import { contactEmail, contactMailto } from './contact-email'
import { LegalReading } from './legal-reading'
import { privacyEn, privacySections, privacyUpdatedOn, privacyZh } from './privacy-copy'
import styles from './privacy.module.scss'

const storage = {
  zh: [
    ['主题、语言与主站或起始页入口偏好', 'Cookie', '最长 1 年'],
    ['Start 快捷访问开关、Furry 搜索、配色及背景材质偏好', 'Cookie', '最长 1 年'],
    ['Start 本地预览的外部搜索选项', 'Cookie', '最长 1 年'],
    ['主站内容模式与年龄及条款确认', 'HttpOnly Cookie', '365 天，到期前 30 天内访问可续期'],
    ['必要 Cookie 使用提示已读状态', '本地存储', '清除站点数据前有效'],
    ['关闭外链访问提示的偏好', '本地存储', '重新开启或清除站点数据前有效'],
    ['固定快捷网址及最近访问的站点', '本地存储', '无固定期限'],
    ['壁纸偏好、天气城市、组件开关及顺序', '本地存储', '无固定期限'],
    ['本地壁纸文件夹句柄', 'IndexedDB', '无固定期限，实际访问取决于浏览器授权'],
  ],
  en: [
    ['Theme, language, and main site or Start entry preferences', 'Cookie', 'Up to one year'],
    ['Start quick access, furry search, theme color, and surface preferences', 'Cookie', 'Up to one year'],
    ['Start local-preview external search option', 'Cookie', 'Up to one year'],
    ['Main site content mode, age declaration and Terms acceptance', 'HttpOnly cookie', '365 days, renewable on visits in the final 30 days'],
    ['Essential cookie notice dismissal', 'Local storage', 'Until site data is cleared'],
    ['Disabled external link warnings', 'Local storage', 'Until re-enabled or site data is cleared'],
    ['Pinned shortcuts and recently visited sites', 'Local storage', 'No fixed expiry'],
    ['Wallpaper preferences, weather city, enabled widgets, and widget order', 'Local storage', 'No fixed expiry'],
    ['Local wallpaper folder handle', 'IndexedDB', 'No fixed expiry. Access depends on browser permission.'],
  ],
} as const

const services = {
  zh: [
    ['DuckDuckGo', 'Start 的普通搜索联想。服务端在缓存未命中时发送搜索词，请求不携带访客 IP 或 Cookie。', 'https://duckduckgo.com/privacy'],
    ['QWeather（和风天气）', '天气查询。服务端发送城市坐标、语言和应用认证信息，请求不携带访客 IP 或 Cookie。', 'https://www.qweather.com/terms/privacy'],
    ['Favicon.im 与目标网站', '获取快捷访问图标。浏览器可将公开主机名发给 Favicon.im，或直接请求目标网站的图标。', 'https://favicon.im/api'],
    ['Bing 等您选用的搜索服务', '提交外部搜索时，浏览器将查询词直接发送给您选用的服务。', 'https://www.microsoft.com/en-us/privacy/privacystatement'],
    ['Steam 及其他资源服务', '浏览器可能直接从 Steam CDN、配置的媒体域名或其他资源来源加载游戏媒体、站点标识或远程壁纸。', 'https://store.steampowered.com/privacy_agreement/'],
  ],
  en: [
    ['DuckDuckGo', 'Start search suggestions for ordinary searches. On a cache miss, our server sends the query without forwarding your IP address or cookies.', 'https://duckduckgo.com/privacy'],
    ['QWeather', 'Our server sends city coordinates, language, and application credentials without forwarding your IP address or cookies.', 'https://www.qweather.com/terms/privacy'],
    ['Favicon.im and destination sites', 'For shortcut icons, your browser can send a public hostname to Favicon.im or request the icon directly from the destination site.', 'https://favicon.im/api'],
    ['Bing and other search services you select', 'When you submit an external search, your browser sends the query to the selected service.', 'https://www.microsoft.com/en-us/privacy/privacystatement'],
    ['Steam and other resource providers', 'Your browser may load game media, site logos, and remote wallpapers directly from Steam CDN, a configured media domain, or another resource host.', 'https://store.steampowered.com/privacy_agreement/'],
  ],
} as const

function PrivacyTable({ caption, headers, rows, storage = false }: {
  caption: string
  headers: readonly [string, string, string]
  rows: readonly (readonly [string, ReactNode, ReactNode])[]
  storage?: boolean
}) {
  return <Table caption={caption} hideCaption size="compact" minInlineSize="20rem">
    <colgroup>
      <col className={storage ? styles.storagePurpose : styles.service} />
      <col className={storage ? styles.storageMethod : undefined} />
      <col className={storage ? undefined : styles.providerPolicy} />
    </colgroup>
    <thead><tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
    <tbody>{rows.map(([label, second, third]) => <tr key={label}>
      <th scope="row">{label}</th>
      <td>{second}</td>
      <td>{third}</td>
    </tr>)}</tbody>
  </Table>
}

export function Privacy({ locale }: { locale: Locale }) {
  const zh = locale === 'zh'
  const copy = zh ? privacyZh : privacyEn
  const email = <Link href={contactMailto()}>{contactEmail}</Link>
  const contact = <InternalLink to={localizedPath('/contact', locale)}>{zh ? '联系我们' : 'Contact'}</InternalLink>
  const terms = <InternalLink to={localizedPath('/terms', locale)}>{zh ? '服务条款' : 'Terms of Service'}</InternalLink>
  return <LegalReading locale={locale} updatedOn={privacyUpdatedOn}
    sections={privacySections.map(({ id, [locale]: title }) => ({
      id, title,
      body: <>
        {id === 'storage' && <PrivacyTable storage
          caption={zh ? '浏览器存储清单' : 'Browser storage'}
          headers={zh ? ['用途', '存储方式', '期限'] : ['Purpose', 'Storage', 'Retention']}
          rows={storage[locale]} />}
        {id === 'third-parties' && <PrivacyTable
          caption={zh ? '第三方服务及数据流' : 'Third-party services and data flows'}
          headers={zh ? ['服务', '用途与信息', '官方资料'] : ['Service', 'Purpose and information', 'Provider information']}
          rows={services[locale].map(([name, purpose, href]) => [name, purpose,
            <Link href={href}>{href === 'https://favicon.im/api'
              ? (zh ? '服务说明' : 'Service documentation')
              : (zh ? '隐私政策' : 'Privacy policy')}</Link>])} />}
        {copy[id].map(paragraph => <p key={paragraph}>{paragraph}</p>)}
        {id === 'scope' && <p>{zh ? <>联系方式：{email}。</> : <>Contact email: {email}.</>}</p>}
        {id === 'storage' && <>
          <p>{zh
            ? '首次开启 NSFW 时，您需要自行声明符合年龄要求并接受服务条款。服务器签名的 Cookie 记录当前模式、年龄声明、条款接受状态和版本、签发及过期时间。切回 SFW 会保留确认。清除 Cookie、凭据失效或接受版本变更后，您需要重新确认才能开启 NSFW。'
            : 'To enable NSFW for the first time, you must declare that you meet the age requirements and accept the Terms. A server-signed cookie records your mode, age declaration, Terms acceptance and version, issue time and expiry. Returning to SFW keeps your acceptance. Enabling NSFW requires confirmation again if the cookie is missing, invalid, expired or tied to an older version of the Terms.'}</p>
          <p>{zh
            ? '主站默认使用 SFW。确认不验证身份或实际年龄，不收集身份证件、人脸或出生日期，不建立持久的个人接受记录，也不用于广告画像。Start 的独立偏好只选择可用的外部搜索服务，不改变主站内容访问资格。'
            : 'The main site defaults to SFW. Confirmation does not verify your identity or actual age. It collects no identity document, facial data, or date of birth. We keep no persistent personal acceptance record and do not use the setting for ad profiling. Start’s separate preference only selects available external search services and confers no main-site access.'}</p>
        </>}
        {id === 'children' && <p>{zh ? '年龄自行声明不能代替适用法律要求的年龄验证，也不能代替对未成年人个人信息的保护。'
            : 'Self-declaration does not replace legally required age verification or safeguards for children’s information.'}</p>}
        {(id === 'rights' || id === 'changes') && <p>{zh
          ? <>您可以通过{contact}页面或 {email} 与我们联系。{id === 'changes' && <>服务使用规则见{terms}。</>}</>
          : <>Reach us through the {contact} page or at {email}. {id === 'changes' && <>See also our {terms}.</>}</>}</p>}
      </>,
    }))} />
}
