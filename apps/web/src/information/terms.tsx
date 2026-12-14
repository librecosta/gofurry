import { localizedPath, type Locale } from '../locale-path'
import { InternalLink, Link } from '../main/ui/actions'
import { contactEmail, contactMailto } from './contact-email'
import { LegalReading, LegalSections } from './legal-reading'
import { termsSections, termsUpdatedOn } from './terms-copy'
import { contentModeTermsEn, termsEn } from './terms-en'
import { contentModeTermsZh, termsZh } from './terms-zh'

type TermsProps = { locale: Locale }

function content({ locale }: TermsProps, confirmation = false) {
  const zh = locale === 'zh'
  const copy = zh ? termsZh : termsEn
  const contentModeTerms = zh ? contentModeTermsZh : contentModeTermsEn
  const contact = <InternalLink to={localizedPath('/contact', locale)}>{zh ? '联系我们' : 'Contact'}</InternalLink>
  return termsSections.map(section => ({
    id: section.id,
    title: section[locale],
    body: <>
      {copy[section.id].map((block, index) => typeof block === 'string' ? (
        <p key={block}>{section.id === 'liability' && [0, 3, 5].includes(index) ? <strong>{block}</strong> : block}</p>
      ) : <ul key={block[0]}>{block.map(item => <li key={item}>{item}</li>)}</ul>)}
      {section.id === 'content-ratings' && contentModeTerms.map((paragraph, index) =>
        <p key={paragraph}>{index === 1 ? <strong>{paragraph}</strong> : paragraph}</p>)}
      {section.id === 'advertising-and-sponsorship' && <p>
        <InternalLink to={localizedPath('/advertising', locale)}>{zh ? '广告合作' : 'Advertising'}</InternalLink>
      </p>}
      {section.id === 'intellectual-property' && <p>
        <Link href="https://github.com/librecosta/gofurry/blob/develop/LICENSE">{zh ? 'BSD 3-Clause 许可证' : 'BSD 3-Clause License'}</Link>
      </p>}
      {section.id === 'infringement-notices' && <p>{confirmation ? contact : (
        <InternalLink to={localizedPath('/legal', locale)} hash="rights-notices">
          {zh ? '权利通知与侵权处理' : 'Rights Notices and Infringement'}
        </InternalLink>
      )}</p>}
      {section.id === 'privacy' && !confirmation && <p>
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

export function TermsForConfirmation(props: TermsProps) {
  return <LegalSections sections={content(props, true)} idPrefix="confirmation-" headingLevel="h3" />
}
