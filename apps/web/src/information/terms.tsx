import { localizedPath, type Locale, type Region } from '../locale-path'
import { InternalLink, Link } from '../main/ui/actions'
import { contactEmail, contactMailto } from './contact-email'
import { LegalReading, LegalSections } from './legal-reading'
import { termsSections, termsUpdatedOn } from './terms-copy'
import { regionalTermsEn, termsEn } from './terms-en'
import { regionalTermsZh, termsZh } from './terms-zh'

export const termsDescription = {
  zh: 'GoFurry 服务条款拟定稿，涵盖访问资格、内容分级、数据使用、商业合作、知识产权及责任。',
  en: 'Draft GoFurry terms of service covering eligibility, content ratings, data use, commercial partnerships, intellectual property, and liability.',
} as const

type TermsProps = { locale: Locale; region: Region }

function content({ locale, region }: TermsProps, preview = false) {
  const zh = locale === 'zh'
  const copy = zh ? termsZh : termsEn
  const regional = (zh ? regionalTermsZh : regionalTermsEn)[region]
  const contact = <InternalLink to={localizedPath('/contact', locale, region)}>{zh ? '联系我们' : 'Contact'}</InternalLink>
  return termsSections.map(section => ({
    id: section.id,
    title: section[locale],
    body: <>
      {copy[section.id].map((block, index) => typeof block === 'string' ? (
        <p key={block}>{section.id === 'liability' && [0, 3, 5].includes(index) ? <strong>{block}</strong> : block}</p>
      ) : <ul key={block[0]}>{block.map(item => <li key={item}>{item}</li>)}</ul>)}
      {section.id === 'content-ratings' && regional.map((paragraph, index) =>
        <p key={paragraph}>{region === 'INTL' && index === 1 ? <strong>{paragraph}</strong> : paragraph}</p>)}
      {section.id === 'advertising-and-sponsorship' && <p>
        <InternalLink to={localizedPath('/advertising', locale, region)}>{zh ? '广告合作' : 'Advertising'}</InternalLink>
      </p>}
      {section.id === 'intellectual-property' && <p>
        <Link href="https://github.com/librecosta/gofurry/blob/develop/LICENSE">{zh ? 'BSD 3-Clause 许可证' : 'BSD 3-Clause License'}</Link>
      </p>}
      {section.id === 'infringement-notices' && <p>{preview ? contact : (
        <InternalLink to={localizedPath('/legal', locale, region)} hash="rights-notices">
          {zh ? '权利通知与侵权处理' : 'Rights Notices and Infringement'}
        </InternalLink>
      )}</p>}
      {section.id === 'privacy' && !preview && <p>
        <InternalLink to={localizedPath('/privacy', locale, region)}>{zh ? '隐私政策（审核草稿）' : 'Privacy Policy (review draft)'}</InternalLink>
      </p>}
      {section.id === 'updates-and-contact' && <>
        <p>{contact}</p>
        <p>{zh ? '官方联系邮箱：' : 'Official contact email: '}
          <Link href={contactMailto()}>{contactEmail}</Link>{zh ? '。' : '.'}</p>
      </>}
    </>,
  }))
}

export function Terms({ locale, region }: TermsProps) {
  return <LegalReading locale={locale} updatedOn={termsUpdatedOn} sections={content({ locale, region })}
    notice={locale === 'zh' ? '待正式法律审阅的拟定稿，仅供开发验收。' : 'Draft pending legal review, for development review only.'} />
}

export function TermsForConfirmation(props: TermsProps) {
  return <LegalSections sections={content(props, true)} idPrefix="confirmation-" headingLevel="h3" />
}
