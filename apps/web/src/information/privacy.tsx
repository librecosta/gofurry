import type { ReactNode } from 'react'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { InternalLink, Link } from '../main/ui/actions'
import { Table } from '../main/ui/data-display'
import { contactEmail, contactMailto } from './contact-email'
import { LegalReading } from './legal-reading'
import { privacyEn, privacySections, privacyUpdatedOn, privacyZh } from './privacy-copy'
import styles from './privacy.module.scss'

export const privacyDescription = {
  zh: 'GoFurry 隐私政策草稿，说明个人信息处理、Cookie 与本地存储、第三方服务、统计及您的权利。',
  en: 'Draft GoFurry privacy policy covering personal information, browser storage, third-party services, statistics, and your rights.',
} as const

const storage = {
  zh: [
    ['主题、语言与主站或起始页入口偏好', 'Cookie', '最长 1 年'],
    ['Start 快捷访问开关、Furry 搜索、配色及背景材质偏好', 'Cookie', '最长 1 年'],
    ['固定快捷网址及最近访问的站点', '本地存储', '无固定期限'],
    ['壁纸偏好、天气城市、组件开关及顺序', '本地存储', '无固定期限'],
    ['本地壁纸文件夹句柄', 'IndexedDB', '无固定期限，实际访问取决于浏览器授权'],
  ],
  en: [
    ['Theme, language, and main site or Start entry preferences', 'Cookie', 'Up to one year'],
    ['Start quick access, furry search, theme color, and surface preferences', 'Cookie', 'Up to one year'],
    ['Pinned shortcuts and recently visited sites', 'Local storage', 'No fixed expiry'],
    ['Wallpaper preferences, weather city, enabled widgets, and widget order', 'Local storage', 'No fixed expiry'],
    ['Local wallpaper folder handle', 'IndexedDB', 'No fixed expiry. Access depends on browser permission.'],
  ],
} as const

const internationalStorage = {
  zh: [
    ['Start 国际站外部搜索服务偏好', 'Cookie', '最长 1 年'],
    ['NSFW 确认凭据及同步提示（国际站本地开发预览）', 'Cookie', '固定 14 天，恢复 SFW 时清除'],
  ],
  en: [
    ['Start international external search provider preference', 'Cookie', 'Up to one year'],
    ['NSFW credential and mode sync hint (international local preview)', 'Cookie', '14 days, cleared when returning to SFW'],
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

export function Privacy({ locale, region }: { locale: Locale; region: Region }) {
  const zh = locale === 'zh'
  const intl = region === 'INTL'
  const copy = zh ? privacyZh : privacyEn
  const email = <Link href={contactMailto()}>{contactEmail}</Link>
  const contact = <InternalLink to={localizedPath('/contact', locale, region)}>{zh ? '联系我们' : 'Contact'}</InternalLink>
  const terms = <InternalLink to={localizedPath('/terms', locale, region)}>{zh ? '服务条款（审核草稿）' : 'Terms of Service (review draft)'}</InternalLink>
  return <LegalReading locale={locale} updatedOn={privacyUpdatedOn}
    notice={zh ? '待审阅草稿，仅供开发验收。' : 'Draft pending privacy review, for development review only.'}
    sections={privacySections.map(({ id, [locale]: title }) => ({
      id, title,
      body: <>
        {id === 'storage' && <PrivacyTable storage
          caption={zh ? '浏览器存储清单' : 'Browser storage'}
          headers={zh ? ['用途', '存储方式', '期限'] : ['Purpose', 'Storage', 'Retention']}
          rows={intl ? [...storage[locale], ...internationalStorage[locale]] : storage[locale]} />}
        {id === 'third-parties' && <PrivacyTable
          caption={zh ? '第三方服务及数据流' : 'Third-party services and data flows'}
          headers={zh ? ['服务', '用途与信息', '官方资料'] : ['Service', 'Purpose and information', 'Provider information']}
          rows={services[locale].map(([name, purpose, href]) => [name, purpose,
            <Link href={href}>{href === 'https://favicon.im/api'
              ? (zh ? '服务说明' : 'Service documentation')
              : (zh ? '隐私政策' : 'Privacy policy')}</Link>])} />}
        {copy[id].map(paragraph => <p key={paragraph}>{paragraph}</p>)}
        {id === 'scope' && <p>{zh ? <>联系方式：{email}。</> : <>Contact email: {email}.</>}</p>}
        {id === 'storage' && intl && <>
          <p>{zh
            ? '国际站本地开发预览的 NSFW 确认会要求您自行声明达到年龄条件并主动接受服务条款。服务端签发 HMAC 确认 Cookie，其中记录内容模式、年龄声明和条款接受状态、条款接受标识、签发及过期时间。另一个 Cookie 用于同步显示模式。两者的固定有效期为 14 天，恢复 SFW 时一并清除。'
            : 'The international local NSFW preview asks you to declare that you meet the age requirements and actively accept the Terms. The server issues an HMAC-signed cookie with the content mode, age declaration and acceptance status, Terms acceptance identifier, issue time, and expiry. A separate cookie synchronizes the display mode. Both expire after 14 days and are cleared when you return to SFW.'}</p>
          <p>{zh
            ? '生产主站保持 SFW。确认不验证身份或实际年龄，不收集身份证件、人脸或出生日期，不建立持久的个人接受记录，也不用于广告画像。Start 的独立偏好只选择可用的外部搜索服务，不改变主站内容访问资格。'
            : 'The production main site remains SFW. Confirmation does not verify your identity or actual age. It collects no identity document, facial data, or date of birth. We keep no persistent personal acceptance record and do not use the setting for ad profiling. Start’s separate preference only selects available external search services and confers no main-site access.'}</p>
        </>}
        {id === 'children' && <p>{intl
          ? (zh ? '国际站本地预览中的年龄自行声明仅用于年龄限制模式的确认，不验证实际年龄，也不能代替对普通服务中未成年人个人信息的保护。'
            : 'The international preview’s age declaration is used only to confirm access to the restricted mode. It neither verifies age nor replaces safeguards for children’s information in ordinary services.')
          : (zh ? '国内站主站仅提供 SFW 内容。' : 'The Chinese main site provides SFW content only.')}</p>}
        {(id === 'rights' || id === 'changes') && <p>{zh
          ? <>您可以通过{contact}页面或 {email} 与我们联系。{id === 'changes' && <>服务使用规则见{terms}。</>}</>
          : <>Reach us through the {contact} page or at {email}. {id === 'changes' && <>See also our {terms}.</>}</>}</p>}
      </>,
    }))} />
}
