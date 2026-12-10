import { createLink } from '@tanstack/react-router'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { BrowsersIcon } from '@phosphor-icons/react/dist/ssr/Browsers'
import { CalendarCheckIcon } from '@phosphor-icons/react/dist/ssr/CalendarCheck'
import { ChartLineUpIcon } from '@phosphor-icons/react/dist/ssr/ChartLineUp'
import { ChatCircleIcon } from '@phosphor-icons/react/dist/ssr/ChatCircle'
import { EnvelopeSimpleIcon } from '@phosphor-icons/react/dist/ssr/EnvelopeSimple'
import { NewspaperIcon } from '@phosphor-icons/react/dist/ssr/Newspaper'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { ButtonLink } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { AdvertisingPreview } from './advertising-preview'
import styles from './advertising.module.scss'

const ContactLink = createLink(ButtonLink)

export const advertisingDescription = {
  zh: '了解 GoFurry 的展示广告、赞助内容、广告位置及素材规格。面向 Furry 创作者、游戏开发者、社区及相关品牌的直接广告合作。',
  en: 'Explore GoFurry display ads, sponsored content, placements, and creative specifications for furry creators, game developers, communities, and brands.',
} as const

const copy = {
  zh: {
    headline: '让你的作品被更多人发现。',
    lead: '面向 Furry 创作者、游戏开发者、社区及相关品牌的直接广告合作。',
    products: '广告形式', display: '展示广告', sponsored: '赞助内容',
    displayCopy: '在首页、目录和详情等页面展示品牌与作品。Portrait、Compact 和 Wide 对应不同广告位置和屏幕。',
    sponsoredCopy: '以推荐内容介绍作品、品牌或相关项目，适合有内容可分享的合作。赞助条目带有「赞助推广」标识。',
    placements: '广告位置与素材规格',
    capabilities: '合作能力',
    support: ['国内站及国际站投放', '中文、英文及通用素材', '投放位置及周期安排', '展示与点击统计'],
    process: '合作流程',
    steps: ['沟通合作需求', '确定投放位置、素材及周期', '上线与投放统计'],
    contact: '与 GoFurry 合作', contactCopy: '商务联系与广告咨询', action: '联系合作',
  },
  en: {
    headline: 'Help more people discover your work.',
    lead: 'Direct advertising partnerships for furry creators, game developers, communities, and related brands.',
    products: 'Advertising formats', display: 'Display Advertising', sponsored: 'Sponsored Content',
    displayCopy: 'Showcase your brand or work on the homepage, directories, and detail pages. Portrait, Compact, and Wide fit different placements and screens.',
    sponsoredCopy: 'Introduce a project, brand, or release through a recommendation with a story to share. Paid entries carry a Sponsored label.',
    placements: 'Placements and creative specifications',
    capabilities: 'Partnership capabilities',
    support: ['China and international placements', 'Chinese, English, and shared creatives', 'Placement and campaign scheduling', 'Impression and click reporting'],
    process: 'How we work together',
    steps: ['Discuss your goals', 'Agree on placement, creative, and timing', 'Launch and review campaign statistics'],
    contact: 'Partner with GoFurry', contactCopy: 'Business and advertising inquiries', action: 'Get in touch',
  },
} as const

const stepIcons = [ChatCircleIcon, CalendarCheckIcon, ChartLineUpIcon]

export function AdvertisingPage({ locale, region }: { locale: Locale; region: Region }) {
  const text = copy[locale]
  const contact = localizedPath('/contact', locale, region)
  return <div className={styles.advertising}>
    <section className={styles.intro} aria-labelledby="advertising-lead">
      <h2 id="advertising-lead">{text.headline}</h2>
      <p>{text.lead}</p>
      <ContactLink to={contact} href={contact}>{text.action}<ArrowUpRightIcon size={16} aria-hidden="true" /></ContactLink>
    </section>

    <section className={styles.section} aria-labelledby="advertising-products">
      <SectionHeader id="advertising-products" title={text.products} />
      <div className={styles.products}>
        <div className={styles.display}>
          <BrowsersIcon aria-hidden="true" />
          <h3>{text.display}</h3>
          <p>{text.displayCopy}</p>
        </div>
        <div className={styles.sponsored}>
          <NewspaperIcon aria-hidden="true" />
          <h3>{text.sponsored}</h3>
          <p>{text.sponsoredCopy}</p>
        </div>
      </div>
    </section>

    <section className={styles.section} aria-labelledby="advertising-placements">
      <SectionHeader id="advertising-placements" title={text.placements} />
      <AdvertisingPreview locale={locale} region={region} />
    </section>

    <section className={styles.section} aria-labelledby="advertising-capabilities">
      <SectionHeader id="advertising-capabilities" title={text.capabilities} />
      <ul className={styles.capabilities} role="list">
        {text.support.map(item => <li key={item}>{item}</li>)}
      </ul>
      <h3 className={styles.processHeading}>{text.process}</h3>
      <ol className={styles.process}>
        {text.steps.map((step, index) => {
          const Icon = stepIcons[index]
          return <li key={step}><Icon aria-hidden="true" /><span>{step}</span></li>
        })}
      </ol>
    </section>

    <section className={styles.section} aria-labelledby="advertising-contact">
      <div className={styles.contact}>
        <div>
          <h2 id="advertising-contact">{text.contact}</h2>
          <p>{text.contactCopy}</p>
        </div>
        <ContactLink to={contact} href={contact}><EnvelopeSimpleIcon size={18} aria-hidden="true" />{text.action}</ContactLink>
      </div>
    </section>
  </div>
}
