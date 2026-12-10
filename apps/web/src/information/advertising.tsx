import { createLink } from '@tanstack/react-router'
import { ArrowDownIcon } from '@phosphor-icons/react/dist/ssr/ArrowDown'
import { BrowsersIcon } from '@phosphor-icons/react/dist/ssr/Browsers'
import { CalendarBlankIcon } from '@phosphor-icons/react/dist/ssr/CalendarBlank'
import { ChartBarIcon } from '@phosphor-icons/react/dist/ssr/ChartBar'
import { CopyIcon } from '@phosphor-icons/react/dist/ssr/Copy'
import { EnvelopeSimpleIcon } from '@phosphor-icons/react/dist/ssr/EnvelopeSimple'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { NewspaperIcon } from '@phosphor-icons/react/dist/ssr/Newspaper'
import { TranslateIcon } from '@phosphor-icons/react/dist/ssr/Translate'
import { useReducedMotion } from 'motion/react'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { ButtonLink, IconButton, Link } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { useToast } from '../main/ui/toast'
import { AdvertisingPreview } from './advertising-preview'
import styles from './advertising.module.scss'

const ContactLink = createLink(ButtonLink)
const contactId = 'advertising-contact'
const businessEmail = 'contact@librecosta.com'

export const advertisingDescription = {
  zh: 'GoFurry 面向 Furry 创作者、游戏开发者、社区及相关品牌提供广告与赞助合作。查看双区域投放位置、素材规格、合作流程及商务联系方式。',
  en: 'GoFurry offers display advertising and sponsorships for the furry community. Explore placements, creative specs, campaign options, and business inquiries.',
} as const

const copy = {
  zh: {
    headline: '让你的作品被更多人发现。',
    lead: 'GoFurry 面向 Furry 创作者、游戏开发者、社区及相关品牌提供广告与赞助合作。',
    approach: '我们专注于与 Furry 文化及社群相关的推广内容，采用直接合作的方式，让广告成为发现更多优质作品与服务的途径。',
    products: '广告形式', display: '展示广告', sponsored: '赞助内容',
    displayCopy: '在首页、网站与游戏频道的指定位置展示广告素材，帮助用户发现相关作品、产品与服务。',
    sponsoredCopy: '通过首页焦点推荐、游戏精选等内容位置介绍值得关注的作品与项目。所有付费推荐均明确标注赞助身份。',
    placements: '广告位置与素材规格',
    capabilities: '合作能力',
    support: [
      { title: '双区域投放', description: '选择国内站、国际站或同时在两个区域开展推广。' },
      { title: '多语言素材', description: '支持中文、英文及通用广告素材。' },
      { title: '灵活投放', description: '根据合作需求选择广告位置与投放周期。' },
      { title: '投放统计', description: '提供广告实际记录的展示量与点击量。' },
    ],
    process: '合作流程',
    steps: [
      { title: '沟通需求', description: '介绍你的项目、推广内容及预期投放需求。' },
      { title: '确认方案', description: '共同确定投放区域、广告位置、素材、周期及合作费用。' },
      { title: '上线与反馈', description: '确认广告素材后安排上线，并提供投放期间的展示与点击统计。' },
    ],
    guidelines: '合作原则',
    principles: [
      '仅接受与 Furry 社群及相关文化、产品和服务有关的广告合作。',
      '广告素材及目标页面需符合对应投放区域的内容规范。',
      '所有付费广告及赞助推荐均具有明确标识。',
    ],
    contact: '与 GoFurry 合作',
    contactCopy: '无论你正在推广一款游戏、一个独立项目，还是面向 Furry 社群的产品与服务，我们都欢迎与你探讨合适的合作方式。',
    action: '联系合作',
    inquiries: '商务联系',
    copyEmail: '复制邮箱地址',
    copied: '邮箱地址已复制',
    copyFailed: '复制失败，请手动复制邮箱地址。',
    sendEmail: '发送邮件',
    subject: 'GoFurry 广告合作',
    whatToInclude: '合作咨询',
    inquiryGuide: '为了方便沟通，可以在邮件中附上：',
    inquiryDetails: ['项目或品牌名称及链接。', '希望推广的内容。', '预期投放区域及时间（如已确定）。'],
    pricing: '广告费用根据投放位置、区域、周期及具体合作内容确定。',
  },
  en: {
    headline: 'Help more people discover your work.',
    lead: 'GoFurry offers advertising and sponsorship opportunities for furry creators, game developers, communities, and related brands.',
    approach: 'We focus on promotions relevant to furry culture and its community, working directly with our partners to help people discover new creative works, products, and services.',
    products: 'Advertising formats', display: 'Display Advertising', sponsored: 'Sponsored Content',
    displayCopy: 'Display your advertisements in designated placements across the homepage, Sites, and Games channels, helping users discover relevant creative works, products, and services.',
    sponsoredCopy: 'Introduce notable works and projects through featured homepage content and game showcases. All paid recommendations are clearly identified as sponsored content.',
    placements: 'Placements and creative specifications',
    capabilities: 'Partnership Capabilities',
    support: [
      { title: 'Regional Reach', description: 'Choose to advertise on our Chinese site, international site, or both.' },
      { title: 'Multilingual Creatives', description: 'Use Chinese, English, or language-neutral advertising creatives.' },
      { title: 'Flexible Placements', description: 'Choose advertising placements and campaign periods according to your needs.' },
      { title: 'Campaign Statistics', description: 'Receive recorded impression and click statistics for your campaign.' },
    ],
    process: 'How It Works',
    steps: [
      { title: 'Discuss Your Goals', description: 'Tell us about your project, what you would like to promote, and your advertising needs.' },
      { title: 'Agree on a Campaign', description: 'Together, we determine the target regions, placements, creatives, campaign period, and pricing.' },
      { title: 'Launch & Reporting', description: 'Once the creatives are approved, we launch your campaign and provide recorded impression and click statistics.' },
    ],
    guidelines: 'Partnership Guidelines',
    principles: [
      'We only accept advertising partnerships relevant to the furry community, its culture, and related products or services.',
      'Advertising creatives and destination pages must comply with the content requirements of the regions in which they appear.',
      'All paid advertisements and sponsored recommendations are clearly identified.',
    ],
    contact: 'Work with GoFurry',
    contactCopy: 'Whether you are promoting a game, an independent project, or a product or service for the furry community, we welcome the opportunity to explore how we can work together.',
    action: 'Get in touch',
    inquiries: 'Business Inquiries',
    copyEmail: 'Copy email address',
    copied: 'Email address copied',
    copyFailed: 'Could not copy. Copy the email address manually.',
    sendEmail: 'Send email',
    subject: 'GoFurry Advertising Inquiry',
    whatToInclude: 'What to Include',
    inquiryGuide: 'To help us understand your needs, you may include:',
    inquiryDetails: ['Your project or brand name and website.', 'The content you would like to promote.', 'Preferred regions and campaign dates, if known.'],
    pricing: 'Advertising fees are determined by the placements, regions, campaign period, and specific partnership requirements.',
  },
} as const

const capabilityIcons = [GlobeIcon, TranslateIcon, CalendarBlankIcon, ChartBarIcon]

export function AdvertisingPage({ locale, region }: { locale: Locale; region: Region }) {
  const text = copy[locale]
  const reducedMotion = useReducedMotion()
  const path = localizedPath('/advertising', locale, region)
  return <div className={styles.advertising}>
    <section className={styles.intro} aria-labelledby="advertising-lead">
      <h2 id="advertising-lead">{text.headline}</h2>
      <p>{text.lead}</p>
      <p>{text.approach}</p>
      <ContactLink to={path} hash={contactId} href={`${path}#${contactId}`} preload={false}
        hashScrollIntoView={{ behavior: reducedMotion ? 'instant' : 'smooth' }}
        onClick={event => {
          if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
            document.getElementById(contactId)?.focus({ preventScroll: true })
          }
        }}>
        {text.action}<ArrowDownIcon size={16} aria-hidden="true" />
      </ContactLink>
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
        {text.support.map(({ title, description }, index) => {
          const Icon = capabilityIcons[index]
          return <li key={title}>
            <Icon aria-hidden="true" />
            <h3>{title}</h3>
            <p>{description}</p>
          </li>
        })}
      </ul>
    </section>

    <section className={styles.section} aria-labelledby="advertising-process">
      <SectionHeader id="advertising-process" title={text.process} />
      <ol className={styles.process} role="list">
        {text.steps.map(({ title, description }, index) => <li key={title}>
          <span className={styles.stepNumber} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
          <h3>{title}</h3>
          <p>{description}</p>
        </li>)}
      </ol>
    </section>

    <section className={styles.section} aria-labelledby="advertising-guidelines">
      <SectionHeader id="advertising-guidelines" title={text.guidelines} />
      <ul className={styles.details}>
        {text.principles.map(item => <li key={item}>{item}</li>)}
      </ul>
    </section>

    <AdvertisingContact locale={locale} />
  </div>
}

function AdvertisingContact({ locale }: { locale: Locale }) {
  const text = copy[locale]
  const toast = useToast()
  const mailto = `mailto:${businessEmail}?subject=${encodeURIComponent(text.subject)}`

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(businessEmail)
      toast({ title: text.copied, tone: 'success' })
    } catch {
      toast({ title: text.copyFailed, tone: 'danger' })
    }
  }

  return <section id={contactId} className={`${styles.section} ${styles.contact}`} aria-labelledby="advertising-contact-heading" tabIndex={-1}>
    <h2 id="advertising-contact-heading">{text.contact}</h2>
    <p>{text.contactCopy}</p>
    <div className={styles.contactColumns}>
      <div>
        <h3>{text.inquiries}</h3>
        <div className={styles.email}>
          <Link href={mailto} leadingIcon={<EnvelopeSimpleIcon size={16} aria-hidden="true" />}>{businessEmail}</Link>
          <IconButton aria-label={text.copyEmail} onClick={() => void copyEmail()}><CopyIcon /></IconButton>
        </div>
        <ButtonLink href={mailto}><EnvelopeSimpleIcon size={18} aria-hidden="true" />{text.sendEmail}</ButtonLink>
      </div>
      <div>
        <h3>{text.whatToInclude}</h3>
        <p>{text.inquiryGuide}</p>
        <ul className={styles.details}>
          {text.inquiryDetails.map(item => <li key={item}>{item}</li>)}
        </ul>
      </div>
    </div>
    <p className={styles.pricing}>{text.pricing}</p>
  </section>
}
