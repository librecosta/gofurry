import type { ReactNode } from 'react'
import { localizedPath, type Locale } from '../locale-path'
import { goFurryRepository } from '../community-links'
import { goFurryOrigin, libreCostaOrigin } from '../external-url'
import { ButtonLink, InternalLink, Link } from '../main/ui/actions'
import { Table } from '../main/ui/data-display'
import { contactEmail, contactMailto, CopyContactEmail } from './contact-email'
import { LegalReading } from './legal-reading'
import styles from './legal.module.scss'

const ccBy = 'https://creativecommons.org/licenses/by/4.0/'
export const legalUpdatedOn = '2026-12-11'

export const legalCopy = {
  zh: {
    operator: '运营主体',
    operatorRows: { company: '运营主体', brand: '企业品牌', product: '产品名称', site: 'GoFurry 网站', corporate: '企业官网', email: '官方邮箱' },
    intellectualProperty: '品牌与知识产权',
    brand: [
      'GoFurry 与 LibreCosta 的品牌名称、标识、原创设计、软件及其他依法受到保护的成果，其知识产权归相应权利人所有。',
      '未经授权，不得冒用相关品牌及标识，虚构官方身份，或使他人误认为存在未经确认的合作、赞助或认可关系。正常的名称引用、链接分享、依法允许的使用及开源许可证授予的权利，不受上述限制。',
    ],
    sources: '内容与数据来源',
    sourceIntro: 'GoFurry 通过公开资料、编辑整理、依法取得的数据及实际观测维护网站、游戏与活动等内容。',
    sourceHeaders: ['来源', '用途与取得方式'],
    sourceRows: [
      ['community', '网站与社区', '资料来自网站、社区运营方的公开信息及编辑核对。通过 Harvest V2 观测已收录网址的 HTTP、DNS、TLS 和域名注册资料（RDAP），记录能够验证的技术事实及变化。'],
      ['steam', 'Steam', 'Harvest V2 获取 Steam 商店资料、公开价格与折扣、发行信息及官方动态，并定时采集在线玩家数量。价格历史和玩家趋势基于实际采样，发行历史也参考官方资料。'],
      ['stores', '其他游戏发行渠道', '编辑收录 itch.io、Epic Games Store、GOG、Google Play、App Store、Roblox 或开发者官网等实际来源链接与公开发行资料。'],
      ['media', '第三方游戏媒体', '游戏封面、截图、视频和公告媒体由相关发行渠道、开发者或权利人提供或公开发布。具体来源随作品和素材而异。'],
      ['events', '活动资料', '编辑依据活动官方页面和主办方发布的信息整理活动名称、安排、状态及相关链接。'],
      ['weather', '和风天气（QWeather）', '为起始页提供实况天气数据。天气结果保留供应商署名及其返回的其他版权声明。'],
      ['dbip', 'DB-IP IP to City Lite', 'IP 地理定位数据由 DB-IP 提供。GoFurry 在本地使用该数据估算城市级位置。'],
      ['geonames', 'GeoNames', 'GoFurry 使用 GeoNames 的 cities5000 开放数据生成本地索引，用于城市搜索及最近城市匹配。'],
    ],
    sourceLimits: '历史资料与观测可能和当前情况不同。缺少网站观测不表示网站已经停止运行。此处标注来源仅用于说明资料出处。公开可访问的资料仍可能受知识产权、许可证或服务条件约束，复制或商业再分发前应核实相应的权利与许可。',
    licenses: '开源软件与许可',
    licenseIntro: 'GoFurry 源码仓库采用 BSD 3-Clause 许可证。随附的第三方代码、图标及字体适用各自的许可证和版权声明。',
    repository: 'GoFurry 源码仓库',
    licenseHeaders: ['软件或资源', '许可证与版权声明'],
    licenseCopy: [
      '开源许可适用于其覆盖的软件及文件。品牌、运营数据、第三方内容及媒体素材的使用仍须遵守各自的权利与许可。',
      'GoFurry 服务条款保留相应开源许可证已经授予的权利。',
    ],
    independence: '第三方内容与独立性',
    thirdParty: [
      'GoFurry 收录和展示的网站、游戏、活动、品牌标识、媒体及其他第三方资料，其相关权利仍归相应权利人所有。',
      '除明确标注的合作关系外，内容收录、推荐、资料展示或链接不代表 GoFurry 与相关第三方存在隶属、代理、赞助或其他商业关系。',
      'GoFurry 提供内容查找和资料整理服务。第三方产品与服务仍由相应提供者运营，使用条件以相关权利人、运营者及适用法律为准。',
    ],
    advertising: '广告与商业声明',
    commercial: [
      'GoFurry 为商业运营的平台，可以依法通过广告、赞助、商业合作及其他产品与服务获得收入。我们提供与 Furry 社群及相关文化、产品和服务有关的直接广告合作。',
      '付费广告及赞助推荐具有明确标识，并应符合GoFurry 的内容规范及适用法律。商业合作不改变第三方内容的知识产权归属，具体合作条件以双方依法确认的协议为准。',
    ],
    advertisingLink: '广告合作',
    notices: '权利通知与侵权处理',
    submission: '通知方式',
    submissionText: '权利人或其授权代理人可以通过官方邮箱提交通知。',
    subjectLabel: '邮件主题',
    subject: 'GoFurry 权利通知',
    send: '发送邮件',
    information: '通知内容',
    items: [
      '权利人或授权代理人的真实身份及有效联系方式。',
      '涉及的 GoFurry 页面链接及相关内容在页面中的位置。',
      '权利归属说明、必要的授权材料及构成侵权的初步证据。',
      '希望采取的处理措施。',
      '对通知内容真实性与合法性的说明。',
    ],
    necessary: '请根据适用法律和实际情况提供核实所需的资料。普通资料纠错通常无须提供身份证件。确需提供身份材料时，请先通过官方邮箱确认适当的提供方式，避免在公开页面或社交媒体披露。',
    review: '处理流程',
    steps: ['提交通知', '核实资料', '必要处置', '处理反馈'],
    procedure: [
      '我们会根据实际情况及适用法律及时处理通知，并采取必要措施，如纠正资料、限制展示、断开链接或移除内容。',
      '对于依法适用的通知转送、异议声明和恢复程序，我们将按照相应法律要求处理。错误通知及相关声明的责任依适用法律确定。',
    ],
    contact: '法律联系',
    contactLink: '联系我们',
    terms: '服务条款',
    privacy: '隐私政策',
  },
  en: {
    operator: 'Website Operator',
    operatorRows: { company: 'Legal operator', brand: 'Company brand', product: 'Product', site: 'GoFurry website', corporate: 'Company website', email: 'Official email' },
    intellectualProperty: 'Brands and Intellectual Property',
    brand: [
      'Intellectual property rights in GoFurry and LibreCosta names, marks, original designs, software, and other protected works belong to their respective rights holders.',
      'Without authorization, you must not misuse those names or marks, impersonate us, or falsely imply an affiliation, sponsorship, or endorsement. Lawful references, sharing links, other uses permitted by law, and rights granted by open-source licenses remain permitted.',
    ],
    sources: 'Content and Data Sources',
    sourceIntro: 'GoFurry maintains website, game, and event listings using public sources, editorial research, lawfully obtained data, and direct observations.',
    sourceHeaders: ['Source', 'How we obtain and use it'],
    sourceRows: [
      ['community', 'Websites and communities', 'We use public information from website and community operators, with editorial review. Harvest V2 observes HTTP, DNS, TLS, and domain registration data (RDAP) for listed sites, recording verifiable technical facts and changes.'],
      ['steam', 'Steam', 'Harvest V2 obtains Steam store information, public prices and discounts, release details, and official updates. It samples concurrent player counts on a schedule. Price histories and player trends use recorded samples, and release histories also draw on official information.'],
      ['stores', 'Other game distribution channels', 'Editors record source links and public release details from channels such as itch.io, Epic Games Store, GOG, Google Play, the App Store, Roblox, and developer websites.'],
      ['media', 'Third-party game media', 'Release channels, developers, or rights holders supply or publicly release covers, screenshots, videos, and announcement media. Sources vary by title and asset.'],
      ['events', 'Event organizers', 'Our editors use official event pages and organizers’ announcements for names, schedules, status, and links.'],
      ['weather', 'QWeather', 'Provides current conditions for Start. Weather results carry the provider credit and any additional copyright notices supplied with the data.'],
      ['dbip', 'DB-IP IP to City Lite', 'IP geolocation by DB-IP. GoFurry uses this data locally for approximate city-level geolocation.'],
      ['geonames', 'GeoNames', 'GoFurry builds a local index from the GeoNames cities5000 open dataset for city searches and nearest-city matching.'],
    ],
    sourceLimits: 'Historical records and observations can differ from current conditions. A gap in website observations does not establish that a site stopped operating. Source credits identify where material comes from. Publicly accessible material may still be subject to intellectual property rights, licenses, or service terms. Check the relevant rights and permissions before copying or redistributing it commercially.',
    licenses: 'Open-source Software and Licenses',
    licenseIntro: 'The GoFurry source repository uses the BSD 3-Clause License. Third-party code, icons, and fonts carry their own licenses and copyright notices.',
    repository: 'GoFurry source repository',
    licenseHeaders: ['Software or resource', 'Licenses and copyright notices'],
    licenseCopy: [
      'Open-source licenses apply to the software and files they cover. Brands, operational data, third-party content, and media remain subject to their respective rights and permissions.',
      'The GoFurry Terms of Service preserve the rights granted by the applicable open-source licenses.',
    ],
    independence: 'Third-party Content and Independence',
    thirdParty: [
      'Rights in the websites, games, events, marks, media, and other third-party material listed or displayed by GoFurry remain with their respective rights holders.',
      'Apart from expressly identified partnerships, a listing, recommendation, display, or link does not imply affiliation, agency, sponsorship, or another commercial relationship with GoFurry.',
      'GoFurry helps users discover and find information. Third-party products and services continue to be operated by their respective providers under the conditions set by the relevant rights holders, operators, and applicable law.',
    ],
    advertising: 'Advertising and Commercial Disclosure',
    commercial: [
      'GoFurry is a commercial platform and may earn revenue from advertising, sponsorships, partnerships, and other lawfully offered products and services. We offer direct advertising partnerships relevant to the furry community, its culture, and related products and services.',
      'Paid ads and sponsored recommendations are clearly identified and must meet GoFurry’s content requirements and applicable law. Commercial arrangements leave ownership of third-party intellectual property with the relevant rights holders. Specific conditions are governed by the agreement confirmed by both parties.',
    ],
    advertisingLink: 'Advertising',
    notices: 'Rights Notices and Infringement',
    submission: 'Submitting a Notice',
    submissionText: 'Rights holders or their authorized representatives may send a notice to our official email address.',
    subjectLabel: 'Email subject',
    subject: 'GoFurry Rights Notice',
    send: 'Send email',
    information: 'Information to Provide',
    items: [
      'The real identity and valid contact details of the rights holder or authorized representative.',
      'Links to the GoFurry pages at issue and the location of the material on those pages.',
      'An explanation of ownership, any necessary authorization, and preliminary evidence of infringement.',
      'The action you would like us to take.',
      'A statement concerning the accuracy and legality of the notice.',
    ],
    necessary: 'Provide the information needed to verify your notice under applicable law and the circumstances. Routine listing corrections generally do not require identity documents. If identification materials are necessary, use our official email to arrange an appropriate way to provide them and avoid disclosing them publicly or on social media.',
    review: 'Review and Response',
    steps: ['Submit a Notice', 'Review the Information', 'Take Appropriate Action', 'Provide a Response'],
    procedure: [
      'We review notices promptly in light of the circumstances and applicable law, and take necessary action, such as correcting information, restricting display, disabling links, or removing material.',
      'Where notice forwarding, objections, or restoration procedures apply, we follow the relevant legal requirements. Liability for incorrect notices and related statements is determined under applicable law.',
    ],
    contact: 'Legal Contact',
    contactLink: 'Contact',
    terms: 'Terms of Service',
    privacy: 'Privacy Policy',
  },
} as const

function LegalTable({ caption, headers, rows }: {
  caption: string
  headers?: readonly [string, string]
  rows: readonly (readonly [string, ReactNode, ReactNode])[]
}) {
  return <div className={styles.table}>
    <Table caption={caption} hideCaption size="compact">
      {headers && <thead><tr><th scope="col">{headers[0]}</th><th scope="col">{headers[1]}</th></tr></thead>}
      <tbody>{rows.map(([id, name, detail]) => <tr key={id}>
        <th scope="row">{name}</th>
        <td>{detail}</td>
      </tr>)}</tbody>
    </Table>
  </div>
}

export function Legal({ locale }: { locale: Locale }) {
  const text = legalCopy[locale]
  const zh = locale === 'zh'
  const email = <Link href={contactMailto()}>{contactEmail}</Link>
  const operatorRows = [
    ['company', text.operatorRows.company, <><span lang="zh-Hans">成都远岸开物科技有限公司</span>{!zh && ' (Chengdu Yuanan Kaiwu Technology Co., Ltd.)'}</>],
    ['brand', text.operatorRows.brand, 'LibreCosta'],
    ['product', text.operatorRows.product, 'GoFurry'],
    ['site', text.operatorRows.site, <Link href={goFurryOrigin}>{new URL(goFurryOrigin).hostname}</Link>],
    ['corporate', text.operatorRows.corporate, <Link href={libreCostaOrigin}>{new URL(libreCostaOrigin).hostname}</Link>],
    ['email', text.operatorRows.email, email],
  ] as const
  const bsd = 'BSD 3-Clause'
  const licenseRows = [
    ['gofurry', 'GoFurry', <Link href={goFurryRepository + '/blob/develop/LICENSE'}>{bsd}</Link>],
    ['website', 'LibreCosta Website', <Link href="/License/librecosta-website.txt">{bsd}</Link>],
    ['tool4furry', 'Tool4Furry', <Link href="/License/tool4furry-editorial-links.txt">{bsd}</Link>],
    ['tuneshape', 'TuneShape', <span className={styles.links}>
      <Link href="/License/tuneshape-liquid-carousel.txt">{zh ? '轮播渲染（MIT）' : 'Carousel renderer (MIT)'}</Link>
      <Link href={goFurryRepository + '/blob/develop/apps/web/src/main/ui/TuneShape.LICENSE.txt'}>{zh ? '阅读进度条（MIT）' : 'Scroll gauge (MIT)'}</Link>
    </span>],
    ['weather', 'QWeather Icons', <span className={styles.links}>
      <Link href="https://icons.qweather.com/en/about/">© QWeather</Link>
      <Link href="/weather/LICENSE.txt">{zh ? '代码（MIT）' : 'Code (MIT)'}</Link>
      <Link href={ccBy}>{zh ? '图标设计（CC BY 4.0）' : 'Icon design (CC BY 4.0)'}</Link>
    </span>],
    ['phosphor', 'Phosphor Icons', <Link href="/License/phosphor-icons.txt">MIT</Link>],
    ['fonts', zh ? '字体及字标' : 'Fonts and wordmark', <span className={styles.links}>
      <Link href="/License/inter-OFL.txt">Inter</Link>
      <Link href="/License/noto-sans-sc-OFL.txt">Noto Sans SC</Link>
      <Link href="/License/manrope-OFL.txt">Manrope</Link>
      <Link href="/brand/nunito-OFL.txt">Nunito</Link>
      <span>SIL OFL 1.1</span>
    </span>],
  ] as const

  const sourceLinks: Record<string, string> = {
    steam: 'https://store.steampowered.com/',
    weather: 'https://www.qweather.com/',
    dbip: 'https://db-ip.com/db/download/ip-to-city-lite',
    geonames: 'https://www.geonames.org/export/',
  }
  return <LegalReading locale={locale} updatedOn={legalUpdatedOn}
    sections={[
    { id: 'website-operator', title: text.operator, body: <LegalTable caption={text.operator} rows={operatorRows} /> },
    { id: 'intellectual-property', title: text.intellectualProperty, body: text.brand.map(p => <p key={p}>{p}</p>) },
    { id: 'data-sources', title: text.sources, body: <>
      <p>{text.sourceIntro}</p>
      <LegalTable caption={text.sources} headers={text.sourceHeaders} rows={text.sourceRows.map(([id, name, description]) => {
        const href = sourceLinks[id]
        return [id,
          href ? <Link href={href}>{name}</Link> : name,
          <>{description}{id === 'weather' && <> <Link href={zh ? 'https://dev.qweather.com/docs/terms/attribution/' : 'https://dev.qweather.com/en/docs/terms/attribution/'}>
            {zh ? '和风天气署名规则' : 'QWeather attribution requirements'}
          </Link></>}{(id === 'dbip' || id === 'geonames') && <> <Link href={ccBy}>CC BY 4.0</Link></>}</>,
        ]
      })} />
      <p>{text.sourceLimits}</p>
    </> },
    { id: 'licenses', title: text.licenses, body: <>
      <p>{text.licenseIntro} <Link href={goFurryRepository}>{text.repository}</Link></p>
      <LegalTable caption={text.licenses} headers={text.licenseHeaders} rows={licenseRows} />
      {text.licenseCopy.map(p => <p key={p}>{p}</p>)}
    </> },
    { id: 'third-party-content', title: text.independence, body: text.thirdParty.map(p => <p key={p}>{p}</p>) },
    { id: 'commercial-disclosure', title: text.advertising, body: <>
      {text.commercial.map(p => <p key={p}>{p}</p>)}
      <p><InternalLink to={localizedPath('/advertising', locale)}>{text.advertisingLink}</InternalLink></p>
    </> },
    { id: 'rights-notices', title: text.notices, body: <>
      <h3>{text.submission}</h3>
      <p>{text.submissionText}</p>
      <div className={styles.email}>
        <Link href={contactMailto(text.subject)}>{contactEmail}</Link>
        <CopyContactEmail locale={locale} />
        <ButtonLink href={contactMailto(text.subject)} size="compact">{text.send}</ButtonLink>
      </div>
      <p>{text.subjectLabel} <strong>{text.subject}</strong></p>
      <h3>{text.information}</h3>
      <ul>{text.items.map(item => <li key={item}>{item}</li>)}</ul>
      <p>{text.necessary}</p>
      <h3 id="rights-notices-review">{text.review}</h3>
      <div className={styles.timeline}>
        <ol role="list" aria-labelledby="rights-notices-review">
          {text.steps.map((label, index) => <li key={label}>
            <span aria-hidden="true">0{index + 1}</span>
            <strong>{label}</strong>
          </li>)}
        </ol>
      </div>
      {text.procedure.map(p => <p key={p}>{p}</p>)}
    </> },
    { id: 'legal-contact', title: text.contact, body: <ul>
      <li>{email}</li>
      <li><InternalLink to={localizedPath('/contact', locale)}>{text.contactLink}</InternalLink></li>
      <li><InternalLink to={localizedPath('/terms', locale)}>{text.terms}</InternalLink></li>
      <li><InternalLink to={localizedPath('/privacy', locale)}>{text.privacy}</InternalLink></li>
    </ul> },
  ]} />
}
