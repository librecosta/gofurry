import type { ReactNode } from 'react'
import { localizedPath, type Locale } from '../locale-path'
import { InternalLink, Link } from '../main/ui/actions'
import { Table } from '../main/ui/data-display'
import { contactEmail, contactMailto } from './contact-email'
import { LegalReading } from './legal-reading'
import styles from './privacy.module.scss'

export const privacyUpdatedOn = '2026-12-14'

export const privacySections = [
  { id: 'scope', zh: '适用范围与处理主体', en: 'Scope and Controller' },
  { id: 'information', zh: '我们处理的信息', en: 'Information We Process' },
  { id: 'use', zh: '信息的使用方式', en: 'How We Use Information' },
  { id: 'storage', zh: 'Cookie 与本地存储', en: 'Cookies and Local Storage' },
  { id: 'third-parties', zh: '第三方服务', en: 'Third-party Services' },
  { id: 'statistics', zh: '访问与广告统计', en: 'Usage and Advertising Statistics' },
  { id: 'sharing', zh: '信息共享与跨境处理', en: 'Sharing and International Transfers' },
  { id: 'retention', zh: '信息保存与安全', en: 'Retention and Security' },
  { id: 'rights', zh: '您的权利与选择', en: 'Your Rights and Choices' },
  { id: 'children', zh: '未成年人保护', en: "Children’s Privacy" },
  { id: 'changes', zh: '政策更新与联系', en: 'Policy Changes and Contact' },
] as const

type PrivacySectionID = typeof privacySections[number]['id']
type PrivacyBody = Record<PrivacySectionID, readonly string[]>

export const privacyZh: PrivacyBody = {
  scope: [
    '本政策说明您访问 gofurry.com 或使用其浏览器起始页（Start）时，我们如何处理个人信息。个人信息处理者为成都远岸开物科技有限公司。LibreCosta 是我们的品牌，GoFurry 是本政策所述的服务。其他独立的 LibreCosta 产品适用各自的隐私说明。',
  ],
  information: [
    '访问页面或 API 时，提供服务所需的网络请求可能包含 IP 地址、请求的资源和浏览器请求头。主站目录搜索会处理您输入的查询词及请求语言。偏好 Cookie 可能随符合其范围的请求发送至 GoFurry。',
    '起始页将快捷网址及最近访问记录保存在浏览器中。使用天气或搜索联想时，服务端还会按需处理 IP、城市选择、定位信息或搜索词。定位数据的处理取决于您采用的查找方式。',
    '通过邮件联系我们时，您提供的发件地址、正文、附件及与沟通有关的信息，会用于处理您提出的事项。请按所需提供资料。',
    '目录还整理来自公开来源的网站、游戏和活动资料，有时包含公开的创作者或主办方名称。第 9 节列出了更正或移除请求的联系入口。',
  ],
  use: [
    '我们处理提供您请求的功能所必需的信息，例如读取页面、执行搜索、保存界面偏好或查询天气。依法需要时，我们还会处理必要信息以履行法定义务、维护服务安全及处理权利请求。',
    '我们也使用实际互动记录统计目录及广告的使用情况，并限制重复或异常请求。具体的统计方式见第 6 节。对于依法需要取得同意的处理，我们会按适用规则取得同意。若适用的法律允许基于正当利益处理信息，也须先确认处理必要，并评估对您的影响。接受服务条款不构成对所有个人信息处理活动的同意。',
  ],
  storage: [
    '您可以通过相关功能的设置、浏览器的站点数据管理和权限管理控制偏好、存储资料和本地文件夹权限。清除站点数据可能使部分偏好恢复默认，或移除本地快捷访问记录。快捷访问和本地壁纸设置保留在使用该功能的浏览器中。',
  ],
  'third-parties': [
    'Start 可在服务端通过本地 DB-IP 数据库按可用 IP 估算大致位置，并用本地 GeoNames 城市资料处理城市搜索。DB-IP 和 GeoNames 不会收到这一查询中的访客 IP。若您主动使用设备定位并授予浏览器权限，浏览器会将舍入至小数点后两位的坐标发送给 GoFurry 匹配最近城市。浏览器可保存匹配到的城市编号，天气服务收到的是匹配或选定城市的坐标。',
    '选择本地壁纸文件夹后，浏览器在您授权的目录内读取图片并在设备上展示，本站不会上传这些图片。使用远程壁纸或打开含外部图标、封面和媒体的页面时，浏览器可以直接加载这些资源，通常无需先点击外链。',
    '外部服务可能随直接资源请求或您主动打开外链而收到 IP 地址等网络信息。浏览器也可能按其规则向目标服务发送该服务自己的 Cookie。',
  ],
  statistics: [
    'GoFurry 统计网站和游戏详情浏览、出站点击，以及广告展示和点击。统计会使用相应的条目编号，或广告活动、素材、广告位及 UTC 日期。广告分配按语言、位置及投放安排等条件进行。',
    '服务端使用请求 IP 和以 HMAC 派生的 Redis 标识进行限流、重复过滤和防滥用。这类短期标识仍可能属于个人信息。分钟级互动限流记录保存最多 120 秒，半小时重复过滤使用的记录保存最多 1 小时，日级限制记录保存最多 48 小时。',
    '长期保存的是每日计数。日级统计表不包含 IP、短期派生标识或逐次个人访问记录。目前主站的这套统计由 GoFurry 自身处理，不使用第三方广告追踪脚本、设备指纹或跨站行为画像，也不向广告主提供个人访问记录。',
  ],
  sharing: [
    '提供服务可能涉及托管、反向代理、内容分发、媒体和对象存储、天气和搜索联想、电子邮件等服务。各方按其实际职责接收提供相应服务所需的信息，我们也可能在履行法定义务时向依法有权的机构提供必要信息。',
    'GoFurry 在 gofurry.com 提供英文和简体中文服务。实际处理地点取决于请求使用的托管、内容分发和第三方服务，这些服务可能在其他国家或地区处理请求。语言选择用于显示界面和资料。若处理涉及依法受管制的跨境提供，我们会按适用法律完成相应告知、保护措施及其他必要程序。',
    '用于更新目录的公开事实与观测资料有独立的数据流。它们与访客的访问、偏好、搜索和广告统计数据分开处理。',
  ],
  retention: [
    '浏览器存储期限见第 4 节。第 6 节说明了临时去重记录的保留上限。搜索联想结果可命中缓存 10 分钟。天气结果自获取后 20 分钟内视为新鲜数据，无法刷新时可使用获取后未满 60 分钟的结果。到期后进程内的旧缓存可能暂留至替换、淘汰或进程退出。服务没有用于长期保存个人搜索历史的数据库记录。',
    'Go API 的慢请求和错误访问日志记录请求方法、路由模板、响应状态、耗时和请求编号，不记录完整路径、查询参数、请求头或正文。反向代理、托管或网络安全服务的日志可能包含 IP 或访问路径，其范围和期限取决于实际服务设置。',
    '日级汇总当前没有固定自动删除周期。邮件及附件按处理来信、维权和法定留存需要保存。日志与备份适用各自的保留规则，备份副本可能保留至轮换期结束。',
    '现有安全措施包括对公开接口限流、对部分短期统计键作 HMAC 派生、在 GoFurry 的缓存命名空间中按功能和适用的内容可见性区分缓存键，以及在 HTTPS 请求中使用安全 Cookie 属性。对于本地开发预览，确认凭据采用服务端签名并使用 HttpOnly。',
  ],
  rights: [
    '在适用法律规定的范围内，您可以请求查阅、复制、更正或删除个人信息，撤回同意，限制、拒绝或反对有关处理，以及行使其他适用权利。您也可以依法向有权的监管机构投诉。我们会根据请求和相关风险，仅在必要时核实身份。',
    '您可以用浏览器设置管理站点数据及定位、本地文件权限。收到权利请求后，我们会核对能够关联的记录。每日汇总统计无法合理关联到特定个人时，通常无法查找或删除其中个人的一次访问。',
  ],
  children: [
    '普通 SFW 服务与年龄限制内容采用不同的访问条件。普通访问也可能涉及第 2 节所述的网络信息；请监护人根据适用规则指导未成年人使用相关功能，并协助行使个人信息权利。',
    '对于中国法律适用的不满十四周岁未成年人个人信息，相关规则要求采取专门保护措施，并在适用时取得其父母或其他监护人的同意。如您认为 GoFurry 取得了未成年人个人信息，需要核对、纠正或删除，请通过下述渠道联系我们。',
  ],
  changes: [
    '本页注明内容的最后修订日期。处理目的、方式或其他可能影响您权利的重要规则变化时，我们会根据适用法律进行告知，并在依法需要时重新取得同意。',
  ],
}

export const privacyEn: PrivacyBody = {
  scope: [
    'This policy explains how we process personal information when you visit gofurry.com or use its browser start page (Start). The controller is 成都远岸开物科技有限公司 (Chengdu Yuanan Kaiwu Technology Co., Ltd.). LibreCosta is our brand, and GoFurry is the service covered here. Separate LibreCosta products have their own privacy notices.',
  ],
  information: [
    'Requests to our pages and APIs may include your IP address, the requested resource, and browser headers. A catalog search on the main site uses your search terms and requested language. Preference cookies may accompany eligible requests to GoFurry.',
    'Start stores your shortcuts and recently visited entries in your browser. If you use weather or search suggestions, our servers also process relevant information such as an IP address, a selected city, location data, or search terms. Which location data we use depends on how you find your city.',
    'When you email us, we use the sender address, message, attachments, and other relevant correspondence to handle your inquiry. Please share only what you need to provide.',
    'Our catalog also uses public sources for information about websites, games, and events, which may include public creator or organizer names. Section 9 explains how to ask for corrections or removal.',
  ],
  use: [
    'We process information necessary to provide the services you request, such as loading pages, searching, remembering display preferences, or retrieving weather. We also process necessary information for legal obligations, service security, and rights requests where applicable.',
    'We use recorded interactions to measure catalog and advertising use and curb repeated or abusive requests. Section 6 explains these statistics. We obtain consent where required by applicable law. Where applicable law permits reliance on legitimate interests, that basis requires an assessment of necessity and the impact on you. Accepting our Terms does not give consent to every personal information processing activity.',
  ],
  storage: [
    'Use the relevant feature settings or your browser’s site data and permission controls to manage preferences, stored data, and local folder access. Clearing site data can reset preferences or remove local shortcuts and recent entries. Start keeps shortcuts and local wallpaper settings in the browser where you use them.',
  ],
  'third-parties': [
    'Start can use a local DB-IP database to estimate a rough location from an available IP address. Local GeoNames data supports city lookup. Neither provider receives the visitor’s IP address through these lookups. If you request device location and grant browser permission, your browser sends coordinates rounded to two decimal places to GoFurry to match the nearest city. Your browser can remember the matching city ID. The weather provider receives the coordinates of the selected or matched city.',
    'When you select a local wallpaper folder, the browser reads authorized images and displays them on your device. GoFurry does not upload these images. Your browser may load remote wallpapers, icons, covers, and other external media before you follow any external link.',
    'External services may receive IP addresses and other network information when your browser fetches their resources or you follow a link. Your browser may also send cookies belonging to that service according to its own rules.',
  ],
  statistics: [
    'GoFurry counts website and game detail views, outbound clicks, and advertising impressions and clicks. The totals use the relevant listing ID, or ad campaign, creative, and placement, and a UTC date. We use criteria such as language, placement, and campaign schedule to deliver ads.',
    'To limit requests, filter repeats, and prevent abuse, our servers use request IP addresses and store HMAC-derived identifiers in Redis. These short-lived identifiers can still constitute personal information. Minute-level interaction limits are kept for up to 120 seconds, records supporting the half-hour repeat filter for up to one hour, and daily limits for up to 48 hours.',
    'Longer-lived daily totals contain no IP addresses, short-lived identifiers, or individual visit records. GoFurry runs this measurement on the main site without third-party ad trackers, device fingerprinting, or cross-site behavioral profiles. Advertisers do not receive individual visit records from this measurement.',
  ],
  sharing: [
    'Providing the service can involve hosting, reverse proxies, content delivery, media and object storage, weather, search suggestions, and email. Each recipient receives information necessary for its role. We may also provide necessary information to an authority legally entitled to receive it.',
    'GoFurry offers English and Simplified Chinese on gofurry.com. Where a request is processed depends on the hosting, content delivery, and third-party services involved. Those services may process requests in other countries or regions. Your language choice determines the interface and content language. Where cross-border processing is regulated, we will follow the applicable notice, safeguard, and other requirements.',
    'Public facts and observations used to update the catalog follow a separate data flow from visitor requests, preferences, searches, and advertising statistics.',
  ],
  retention: [
    'See section 4 for browser storage and section 6 for temporary interaction records. Search suggestions can be reused for 10 minutes. Weather results stay fresh for 20 minutes after retrieval. If a refresh is unavailable, we may use results retrieved less than 60 minutes ago. Expired entries can remain in process memory until replacement, eviction, or restart. The service does not keep a database of personal search histories.',
    'The Go API access log for errors and slow requests records the method, route template, status, duration, and request ID. That log omits full paths, query parameters, request headers, and bodies. Reverse proxies, hosting, and security services may log IP addresses or paths. Log scope and retention depend on their configuration.',
    'Daily aggregates have no fixed automatic deletion interval. We retain correspondence and attachments as needed to handle inquiries, protect rights, and meet applicable legal obligations. Logs and backups follow their own retention rules, and copies may remain until the backup rotates.',
    'Security measures include public API rate limiting, HMAC-derived keys for some short-lived statistics, cache keys scoped by function and applicable visibility within the GoFurry namespace, and secure cookie attributes over HTTPS. Local development preview confirmation uses a server-signed HttpOnly credential.',
  ],
  rights: [
    'Subject to applicable law, you may request access, a copy, correction, or deletion of personal information, withdraw consent, restrict or object to processing, and exercise other applicable rights. You may also complain to a competent regulator. We use identity checks only where necessary, based on the request and the associated risk.',
    'Use browser settings to manage site data, location, and local file permissions. We review which records can be linked to you when handling a request. When a daily total cannot reasonably be associated with a person, we generally cannot locate or delete an individual visit within that total.',
  ],
  children: [
    'Ordinary SFW services and age-restricted content have different access conditions. Ordinary use may involve the network information in section 2. We encourage parents and guardians to guide children’s use under applicable rules and help them exercise their privacy rights.',
    'Where Chinese law applies to personal information of children under 14, it requires specific safeguards and, where applicable, consent from a parent or other guardian. If you believe GoFurry has received a child’s personal information that needs to be reviewed, corrected, or removed, please contact us through the channels below.',
  ],
  changes: [
    'This page shows the date of the latest revision. When processing purposes, methods, or other rules materially affecting your rights change, we will give notice as required by applicable law and obtain new consent where required.',
  ],
}

const storage = {
  zh: [
    ['preferences', '主题、语言与主站或起始页入口偏好', 'Cookie', '最长 1 年'],
    ['quick', 'Start 快捷访问开关、Furry 搜索、配色及背景材质偏好', 'Cookie', '最长 1 年'],
    ['preview', 'Start 本地预览的外部搜索选项', 'Cookie', '最长 1 年'],
    ['content', '主站内容模式与年龄及条款确认', 'HttpOnly Cookie', '365 天，到期前 30 天内访问可续期'],
    ['notice', '必要 Cookie 使用提示已读状态', '本地存储', '清除站点数据前有效'],
    ['links', '关闭外链访问提示的偏好', '本地存储', '重新开启或清除站点数据前有效'],
    ['shortcuts', '固定快捷网址及最近访问的站点', '本地存储', '无固定期限'],
    ['wallpaper', '壁纸偏好、天气城市、组件开关及顺序', '本地存储', '无固定期限'],
    ['directory', '本地壁纸文件夹句柄', 'IndexedDB', '无固定期限，实际访问取决于浏览器授权'],
  ],
  en: [
    ['preferences', 'Theme, language, and main site or Start entry preferences', 'Cookie', 'Up to one year'],
    ['quick', 'Start quick access, furry search, theme color, and surface preferences', 'Cookie', 'Up to one year'],
    ['preview', 'Start local-preview external search option', 'Cookie', 'Up to one year'],
    ['content', 'Main site content mode, age declaration and Terms acceptance', 'HttpOnly cookie', '365 days, renewable on visits in the final 30 days'],
    ['notice', 'Essential cookie notice dismissal', 'Local storage', 'Until site data is cleared'],
    ['links', 'Disabled external link warnings', 'Local storage', 'Until re-enabled or site data is cleared'],
    ['shortcuts', 'Pinned shortcuts and recently visited sites', 'Local storage', 'No fixed expiry'],
    ['wallpaper', 'Wallpaper preferences, weather city, enabled widgets, and widget order', 'Local storage', 'No fixed expiry'],
    ['directory', 'Local wallpaper folder handle', 'IndexedDB', 'No fixed expiry. Access depends on browser permission.'],
  ],
} as const

const services = {
  zh: [
    ['duck', 'DuckDuckGo', 'Start 的普通搜索联想。服务端在缓存未命中时发送搜索词，请求不携带访客 IP 或 Cookie。', 'https://duckduckgo.com/privacy'],
    ['weather', 'QWeather（和风天气）', '天气查询。服务端发送城市坐标、语言和应用认证信息，请求不携带访客 IP 或 Cookie。', 'https://www.qweather.com/terms/privacy'],
    ['favicon', 'Favicon.im 与目标网站', '获取快捷访问图标。浏览器可将公开主机名发给 Favicon.im，或直接请求目标网站的图标。', 'https://favicon.im/api'],
    ['bing', 'Bing 等您选用的搜索服务', '提交外部搜索时，浏览器将查询词直接发送给您选用的服务。', 'https://www.microsoft.com/en-us/privacy/privacystatement'],
    ['steam', 'Steam 及其他资源服务', '浏览器可能直接从 Steam CDN、配置的媒体域名或其他资源来源加载游戏媒体、站点标识或远程壁纸。', 'https://store.steampowered.com/privacy_agreement/'],
  ],
  en: [
    ['duck', 'DuckDuckGo', 'Start search suggestions for ordinary searches. On a cache miss, our server sends the query without forwarding your IP address or cookies.', 'https://duckduckgo.com/privacy'],
    ['weather', 'QWeather', 'Our server sends city coordinates, language, and application credentials without forwarding your IP address or cookies.', 'https://www.qweather.com/terms/privacy'],
    ['favicon', 'Favicon.im and destination sites', 'For shortcut icons, your browser can send a public hostname to Favicon.im or request the icon directly from the destination site.', 'https://favicon.im/api'],
    ['bing', 'Bing and other search services you select', 'When you submit an external search, your browser sends the query to the selected service.', 'https://www.microsoft.com/en-us/privacy/privacystatement'],
    ['steam', 'Steam and other resource providers', 'Your browser may load game media, site logos, and remote wallpapers directly from Steam CDN, a configured media domain, or another resource host.', 'https://store.steampowered.com/privacy_agreement/'],
  ],
} as const

function PrivacyTable({ caption, headers, rows, storage = false }: {
  caption: string
  headers: readonly [string, string, string]
  rows: readonly (readonly [string, string, ReactNode, ReactNode])[]
  storage?: boolean
}) {
  return <Table caption={caption} hideCaption size="compact" minInlineSize="20rem">
    <colgroup>
      <col className={storage ? styles.storagePurpose : styles.service} />
      <col className={storage ? styles.storageMethod : undefined} />
      <col className={storage ? undefined : styles.providerPolicy} />
    </colgroup>
    <thead><tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
    <tbody>{rows.map(([id, label, second, third]) => <tr key={id}>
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
          rows={services[locale].map(([key, name, purpose, href]) => [key, name, purpose,
            <Link href={href}>{key === 'favicon'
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
