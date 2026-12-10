import { localizedPath, type Locale, type Region } from '../locale-path'
import { InternalLink, Link } from '../main/ui/actions'
import { contactEmail, contactMailto } from './contact-email'
import { LegalReading } from './legal-reading'

const updatedOn = '2026-12-11'

export const termsDescription = {
  zh: 'GoFurry 服务条款审核草稿，涵盖服务范围、内容收录、第三方服务、广告与赞助、知识产权及联系渠道。',
  en: 'Draft GoFurry terms of service covering platform use, listings, third-party services, advertising, intellectual property, and contact.',
} as const

const copy = {
  zh: {
    notice: '待审核初稿，仅供开发验收。',
    scope: {
      title: '服务范围',
      operator: 'GoFurry 由成都远岸开物科技有限公司运营，LibreCosta 是该公司的品牌。',
      services: 'GoFurry 提供网站与游戏发现、游戏合集、年鉴、发行日历及活动信息，也整理网站与游戏的历史资料，并提供可自定义的浏览器起始页。',
    },
    use: {
      title: '服务使用',
      rules: [
        '遵守适用的法律法规，尊重他人的知识产权、隐私及其他合法权益。',
        '不得实施恶意攻击、欺诈或干扰服务正常运行的行为，也不得滥用平台资源或绕过访问限制。',
      ],
      reasonableUse: '正常引用、合理使用数据及自动化访问，应遵守适用法律和相关许可，并避免影响平台的正常运行。',
    },
    listings: {
      title: '内容收录',
      sources: '我们依据公开资料、编辑整理及实际观测维护网站、游戏与活动条目。欢迎推荐新内容或纠正已有资料，是否收录取决于条目是否符合平台范围与公开条件。',
      observations: '价格、玩家数量和网站可访问性等资料反映取得信息时的情况及观测范围。历史档案可能保留已经闭站的网站，并按已知资料标注其运营状态。',
      visibility: '如来源发生变化、资料有误或条目不再符合公开条件，我们可以修正、撤回或移除相关内容，也可以调整其公开范围。',
      rating: {
        CN: '国内站的公开目录仅展示标为 SFW 的内容。',
        INTL: '国际站默认展示标为 SFW 的内容。主动开启成人内容偏好后，可查看符合公开条件且标为 NSFW 的条目。',
      },
    },
    thirdParty: {
      title: '第三方服务',
      scope: '外部网站、游戏商店及活动页面由各自的第三方运营。GoFurry 提供发现入口和相关资料，第三方实际提供的产品与服务以其页面为准。',
      rules: '访问第三方服务时，请查阅其服务规则及适用条件。涉及第三方的服务或交易问题，可联系相应的服务提供方。',
    },
    advertising: {
      title: '广告与赞助',
      principles: '我们接受与 Furry 社群及相关文化、产品和服务有关的直接广告合作。广告素材和目标页面需符合投放区域的内容规范。付费广告及赞助推荐均有明确标识。',
      agreement: '具体商业合作以双方确认的约定为准。合作方式及素材规格见',
      link: '广告合作',
      end: '。',
    },
    intellectualProperty: {
      title: '知识产权',
      ownership: 'GoFurry 的自有品牌和原创内容由其权利人依法享有相应权利。收录条目中的第三方游戏封面、截图、Logo、公告及其他资料，其权利仍归相应权利人所有。',
      license: 'GoFurry 项目以 BSD 3-Clause 许可证开放其源码。第三方开源项目和组件适用各自的许可证。',
    },
    availability: {
      title: '服务调整与责任',
      changes: '维护、功能调整或第三方资料变化可能暂时影响页面与功能。平台资料可能延迟、缺失或有误。发现问题时，可通过联系页面提交纠错或反馈。',
      responsibility: 'GoFurry、用户及第三方就各自的行为或所提供的服务依法承担相应责任。用户依法享有的权利不受本条款影响。',
    },
    updates: {
      title: '条款更新与联系',
      notice: '如条款随服务变化而调整，我们会在本页更新内容和最后更新日期，并说明重要变更。',
      beforeContact: '如有条款疑问、资料纠错或权利相关事项，可访问',
      link: '联系我们',
      beforeEmail: '，或发送邮件至 ',
      end: '。',
    },
  },
  en: {
    notice: 'Draft for development review.',
    scope: {
      title: 'Service Scope',
      operator: 'GoFurry is operated by Chengdu Yuanan Kaiwu Technology Co., Ltd. under its LibreCosta brand.',
      services: 'GoFurry helps people discover websites and games. It offers game collections, yearbooks, a release calendar, and event information. It also documents the history of websites and games and provides a customizable browser start page.',
    },
    use: {
      title: 'Use of Services',
      rules: [
        'Follow applicable laws and respect other people’s intellectual property, privacy, and other legal rights.',
        'Do not attack the platform, engage in fraud, interfere with normal service operation, abuse platform resources, or bypass access restrictions.',
      ],
      reasonableUse: 'When quoting material, making reasonable use of data, or using automated tools to access the service, follow applicable laws and licenses and avoid disrupting normal operation.',
    },
    listings: {
      title: 'Listings & Information',
      sources: 'We maintain website, game, and event listings using public sources, editorial work, and direct observations. We welcome suggestions and corrections. Whether we add a listing depends on its relevance and eligibility for public display.',
      observations: 'Prices, player counts, and website availability reflect when and where the information was observed. Historical archives may include closed websites and indicate their operating status based on the available information.',
      visibility: 'We may correct, withdraw, or remove entries, or change their visibility, when sources change, information is inaccurate, or an entry no longer qualifies for public display.',
      rating: {
        CN: 'Public listings on the Chinese site only show content rated SFW.',
        INTL: 'The international site shows content rated SFW by default. Readers who opt in to the adult-content setting may also see publicly eligible entries rated NSFW.',
      },
    },
    thirdParty: {
      title: 'Third-party Services',
      scope: 'External websites, game stores, and event pages are operated by their respective third parties. GoFurry provides links and related information. Consult the third party’s page for the products and services it offers.',
      rules: 'When using a third-party service, review its rules and applicable terms. Contact the relevant provider with questions about its service or a transaction with it.',
    },
    advertising: {
      title: 'Advertising & Sponsorship',
      principles: 'We accept direct advertising partnerships relevant to the furry community, its culture, and related products or services. Creatives and destination pages must meet the content requirements of the regions where they appear. Paid ads and sponsored recommendations are clearly identified.',
      agreement: 'Each partnership is governed by the agreement confirmed by both parties. For placements and creative specifications, see ',
      link: 'Advertising',
      end: '.',
    },
    intellectualProperty: {
      title: 'Intellectual Property',
      ownership: 'Rights in GoFurry’s own brands and original content belong to the respective rights holders. Third-party game covers, screenshots, logos, announcements, and other listed materials remain the property of their respective rights holders.',
      license: 'GoFurry’s source code is available under the BSD 3-Clause license. Third-party open-source projects and components are subject to their own licenses.',
    },
    availability: {
      title: 'Service Availability & Responsibility',
      changes: 'Maintenance, feature changes, and changes to third-party information may temporarily affect pages or features. Information may be delayed, incomplete, or inaccurate. You can use the contact page to report a problem or correction.',
      responsibility: 'GoFurry, users, and third parties are responsible under applicable law for their own conduct and services. Your statutory rights continue to apply.',
    },
    updates: {
      title: 'Updates & Contact',
      notice: 'If changes to the service call for updates to these terms, we will update the text and date on this page and explain significant changes.',
      beforeContact: 'For questions about these terms, corrections, or rights inquiries, visit ',
      link: 'Contact',
      beforeEmail: ' or email ',
      end: '.',
    },
  },
} as const

export function Terms({ locale, region }: { locale: Locale; region: Region }) {
  const text = copy[locale]
  const { scope, use, listings, thirdParty, advertising, intellectualProperty, availability, updates } = text

  return <LegalReading locale={locale} updatedOn={updatedOn} notice={text.notice} sections={[
    { id: 'service-scope', title: scope.title, body: <>
      <p>{scope.operator}</p>
      <p>{scope.services}</p>
    </> },
    { id: 'use-of-services', title: use.title, body: <>
      <ul>{use.rules.map(rule => <li key={rule}>{rule}</li>)}</ul>
      <p>{use.reasonableUse}</p>
    </> },
    { id: 'listings', title: listings.title, body: <>
      <p>{listings.sources}</p>
      <p>{listings.observations}</p>
      <p>{listings.visibility}</p>
      <p>{listings.rating[region]}</p>
    </> },
    { id: 'third-party-services', title: thirdParty.title, body: <>
      <p>{thirdParty.scope}</p>
      <p>{thirdParty.rules}</p>
    </> },
    { id: 'advertising-and-sponsorship', title: advertising.title, body: <>
      <p>{advertising.principles}</p>
      <p>{advertising.agreement}<InternalLink to={localizedPath('/advertising', locale, region)}>{advertising.link}</InternalLink>{advertising.end}</p>
    </> },
    { id: 'intellectual-property', title: intellectualProperty.title, body: <>
      <p>{intellectualProperty.ownership}</p>
      <p>{intellectualProperty.license}</p>
    </> },
    { id: 'service-availability', title: availability.title, body: <>
      <p>{availability.changes}</p>
      <p><strong>{availability.responsibility}</strong></p>
    </> },
    { id: 'updates-and-contact', title: updates.title, body: <>
      <p>{updates.notice}</p>
      <p>{updates.beforeContact}<InternalLink to={localizedPath('/contact', locale, region)}>{updates.link}</InternalLink>
        {updates.beforeEmail}<Link href={contactMailto()}>{contactEmail}</Link>{updates.end}</p>
    </> },
  ]} />
}
