import { localizedPath, type Locale } from '../locale-path'
import { InternalLink, Link } from '../main/ui/actions'
import { contactEmail, contactMailto } from './contact-email'
import { LegalReading } from './legal-reading'
import { termsEn } from './terms-en'
import { termsZh } from './terms-zh'

export const termsUpdatedOn = '2026-12-11'

export const termsSections = [
  { id: 'service-scope', zh: '条款接受与适用范围', en: 'Acceptance and Scope' },
  { id: 'use-of-services', zh: '服务内容与访问资格', en: 'Services and Eligibility' },
  { id: 'content-ratings', zh: '内容分级与区域限制', en: 'Content Ratings and Regional Restrictions' },
  { id: 'acceptable-use', zh: '用户行为规范', en: 'Acceptable Use' },
  { id: 'automated-access', zh: '自动化访问与数据使用', en: 'Automated Access and Data Use' },
  { id: 'listings', zh: '内容收录与管理', en: 'Listings and Content Management' },
  { id: 'information-accuracy', zh: '数据与信息准确性', en: 'Accuracy of Information' },
  { id: 'third-party-services', zh: '第三方内容与服务', en: 'Third-party Content and Services' },
  { id: 'advertising-and-sponsorship', zh: '商业服务与广告合作', en: 'Commercial Services and Advertising' },
  { id: 'intellectual-property', zh: '知识产权与商标', en: 'Intellectual Property and Trademarks' },
  { id: 'infringement-notices', zh: '侵权通知与处理', en: 'Infringement Notices' },
  { id: 'privacy', zh: '隐私与个人信息', en: 'Privacy and Personal Information' },
  { id: 'service-availability', zh: '服务变更与终止', en: 'Modification and Termination' },
  { id: 'liability', zh: '免责声明与责任限制', en: 'Disclaimers and Liability' },
  { id: 'disputes', zh: '适用法律与争议解决', en: 'Governing Law and Disputes' },
  { id: 'updates-and-contact', zh: '条款更新及其他约定', en: 'Changes and General Provisions' },
] as const

export type TermsSectionID = typeof termsSections[number]['id']

type TermsProps = { locale: Locale }

function content({ locale }: TermsProps) {
  const zh = locale === 'zh'
  const copy = zh ? termsZh : termsEn
  const contact = <InternalLink to={localizedPath('/contact', locale)}>{zh ? '联系我们' : 'Contact'}</InternalLink>
  return termsSections.map(section => ({
    id: section.id,
    title: section[locale],
    body: <>
      {copy[section.id].map(block => {
        if (typeof block === 'string') return <p key={block}>{block}</p>
        if ('strong' in block) return <p key={block.strong}><strong>{block.strong}</strong></p>
        return <ul key={block[0]}>{block.map(item => <li key={item}>{item}</li>)}</ul>
      })}
      {section.id === 'advertising-and-sponsorship' && <p>
        <InternalLink to={localizedPath('/advertising', locale)}>{zh ? '广告合作' : 'Advertising'}</InternalLink>
      </p>}
      {section.id === 'intellectual-property' && <p>
        <Link href="https://github.com/librecosta/gofurry/blob/develop/LICENSE">{zh ? 'BSD 3-Clause 许可证' : 'BSD 3-Clause License'}</Link>
      </p>}
      {section.id === 'infringement-notices' && <p>
        <InternalLink to={localizedPath('/legal', locale)} hash="rights-notices">
          {zh ? '权利通知与侵权处理' : 'Rights Notices and Infringement'}
        </InternalLink>
      </p>}
      {section.id === 'privacy' && <p>
        <InternalLink to={localizedPath('/privacy', locale)}>{zh ? '隐私政策' : 'Privacy Policy'}</InternalLink>
      </p>}
      {section.id === 'updates-and-contact' && <>
        <p>{contact}</p>
        <p>{zh ? '官方联系邮箱：' : 'Official contact email: '}
          <Link href={contactMailto()}>{contactEmail}</Link>{zh ? '。' : '.'}</p>
      </>}
    </>,
  }))
}

export function Terms({ locale }: TermsProps) {
  return <LegalReading locale={locale} updatedOn={termsUpdatedOn} sections={content({ locale })} />
}
