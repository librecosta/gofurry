import { BriefcaseIcon } from '@phosphor-icons/react/dist/ssr/Briefcase'
import { ChatCircleIcon } from '@phosphor-icons/react/dist/ssr/ChatCircle'
import { EnvelopeSimpleIcon } from '@phosphor-icons/react/dist/ssr/EnvelopeSimple'
import { NotePencilIcon } from '@phosphor-icons/react/dist/ssr/NotePencil'
import { ShieldCheckIcon } from '@phosphor-icons/react/dist/ssr/ShieldCheck'
import { communityLinksFor } from '../community-links'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { ButtonLink, InternalLink, Link } from '../main/ui/actions'
import actionStyles from '../main/ui/actions.module.scss'
import { SectionHeader } from '../main/ui/editorial'
import { cx } from '../styles/classes'
import { contactEmail, contactMailto, CopyContactEmail } from './contact-email'
import styles from './contact.module.scss'

export const contactDescription = {
  zh: '联系 GoFurry，咨询商务合作、推荐或纠正收录内容、反馈技术问题，以及咨询版权和隐私事项。查看官方邮箱和社区入口。',
  en: 'Contact GoFurry about partnerships, listings and corrections, technical feedback, copyright, or privacy. Find our official email and community links.',
} as const

const topics = [
  { id: 'business', palette: 'amber', icon: BriefcaseIcon },
  { id: 'listings', palette: 'blue', icon: NotePencilIcon },
  { id: 'technical', palette: 'teal', icon: ChatCircleIcon },
  { id: 'rights', palette: 'violet', icon: ShieldCheckIcon },
] as const

const copy = {
  zh: {
    introduction: '无论是内容建议、项目合作，还是使用 GoFurry 时遇到的问题，都欢迎与我们联系。',
    email: '官方联系邮箱',
    sendEmail: '发送邮件',
    topicHeading: '联系事项',
    advertising: '广告合作',
    legal: '权利通知',
    privacy: '隐私政策',
    topics: {
      business: { title: '商务合作', description: '广告、品牌、游戏推广及其他合作。', subject: 'GoFurry 商务合作' },
      listings: { title: '内容收录与纠错', description: '推荐网站、游戏、活动，或反馈现有资料错误。', subject: 'GoFurry 内容反馈' },
      technical: { title: '技术反馈', description: '功能异常、使用问题及产品建议。', subject: 'GoFurry 技术反馈' },
      rights: { title: '版权与隐私', description: '知识产权、内容权属及隐私相关事项。', subject: 'GoFurry 版权与隐私' },
    },
    community: '社区与社交媒体',
    accounts: { GitHub: 'GoFurry 项目', QQ: 'GoFurry 社群', Telegram: 'GoFurry Official', X: 'LibreCosta HQ' },
  },
  en: {
    introduction: 'Whether you have a suggestion, a partnership inquiry, or a question about using GoFurry, we welcome your feedback.',
    email: 'Official contact email',
    sendEmail: 'Send email',
    topicHeading: 'Contact topics',
    advertising: 'Advertising',
    legal: 'Rights Notices',
    privacy: 'Privacy Policy',
    topics: {
      business: { title: 'Business Inquiries', description: 'Advertising, brand partnerships, game promotion, and other collaborations.', subject: 'GoFurry Business Inquiry' },
      listings: { title: 'Listings & Corrections', description: 'Suggest websites, games, and events, or report inaccuracies in existing listings.', subject: 'GoFurry Content Feedback' },
      technical: { title: 'Technical Feedback', description: 'Report technical issues, ask questions, or suggest improvements.', subject: 'GoFurry Technical Feedback' },
      rights: { title: 'Copyright & Privacy', description: 'Inquiries concerning intellectual property, content ownership, and privacy.', subject: 'GoFurry Copyright & Privacy Inquiry' },
    },
    community: 'Community & social media',
    accounts: { GitHub: 'GoFurry project', QQ: 'GoFurry community', Telegram: 'GoFurry Official', X: 'LibreCosta HQ' },
  },
} as const

export function Contact({ locale, region }: { locale: Locale; region: Region }) {
  const text = copy[locale]
  return <div className={styles.contact}>
    <p className={styles.introduction}>{text.introduction}</p>
    <section className={styles.official} aria-labelledby="official-contact-email">
      <div className={styles.identity}>
        <span className={styles.emailIcon}><EnvelopeSimpleIcon size={20} aria-hidden="true" /></span>
        <div>
          <h2 id="official-contact-email">{text.email}</h2>
          <p className={styles.address} dir="ltr">{contactEmail}</p>
        </div>
      </div>
      <div className={styles.copy}><CopyContactEmail locale={locale} /></div>
      <ButtonLink className={styles.send} href={contactMailto()} size="compact">
        <EnvelopeSimpleIcon size={16} aria-hidden="true" />{text.sendEmail}
      </ButtonLink>
    </section>

    <section className={styles.section} aria-labelledby="contact-topics">
      <SectionHeader id="contact-topics" title={text.topicHeading} />
      <div className={styles.topics}>
        {topics.map(({ id, palette, icon: Icon }) => {
          const { title, description, subject } = text.topics[id]
          const headingId = 'contact-topic-' + id
          return <article key={id} aria-labelledby={headingId} className={styles.topic} data-palette={palette}>
            <Icon className={styles.topicIcon} aria-hidden="true" />
            <h3 id={headingId}>{title}</h3>
            <p>{description}</p>
            <div className={styles.topicLinks}>
              <Link variant="footer" href={contactMailto(subject)} externalIcon aria-label={`${text.sendEmail} (${title})`}>{text.sendEmail}</Link>
              {id === 'business' &&
                <InternalLink variant="footer" to={localizedPath('/advertising', locale, region)}>{text.advertising}</InternalLink>}
              {id === 'rights' && <>
                <InternalLink variant="footer" to={localizedPath('/legal', locale, region)} hash="rights-notices">{text.legal}</InternalLink>
                <InternalLink variant="footer" to={localizedPath('/privacy', locale, region)} hash="rights">{text.privacy}</InternalLink>
              </>}
            </div>
          </article>
        })}
      </div>
    </section>

    <section className={styles.section} aria-labelledby="contact-community">
      <SectionHeader id="contact-community" title={text.community} />
      <ul className={styles.social} role="list">
        {communityLinksFor(region).map(({ label, href, icon: Icon }) => <li key={label}>
          <Link className={cx(styles.socialLink, actionStyles.revealUnderline)} href={href} externalIcon
            leadingIcon={<Icon className={styles.socialIcon} aria-hidden="true" />}>
            <span className={styles.socialIdentity}>
              <span className={actionStyles.linkLabel}>{label}</span>
              <span className={styles.account}>{text.accounts[label]}</span>
            </span>
          </Link>
        </li>)}
      </ul>
    </section>
  </div>
}
