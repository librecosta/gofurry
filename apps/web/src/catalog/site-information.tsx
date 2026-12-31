import { externalURL } from '../external-url'
import { LinkSimpleIcon } from '@phosphor-icons/react/dist/ssr/LinkSimple'
import { linkPlatforms } from './link-platforms'
import type { Locale } from '../locale-path'
import { Link } from '../main/ui/actions'
import { Status } from '../main/ui/data-display'
import type { FeedbackTone } from '../main/ui/feedback'
import type { AccessConditions, OfficialLink } from './site-profile-data'
import styles from './site-profile.module.scss'

export const siteInformationCopy = {
  en: { languages: 'Supported languages', access: 'Access conditions', links: 'Related links',
    public: 'Public browsing', account: 'Sign-in required', restricted: 'Some content restricted',
    open: 'Open registration', invite: 'Invite-only registration', closed: 'Registration closed' },
  zh: { languages: '支持语言', access: '访问条件', links: '相关链接',
    public: '公开浏览', account: '需要登录', restricted: '部分内容受限',
    open: '开放注册', invite: '邀请制注册', closed: '暂停注册' },
} as const

const tones = { public: 'success', open: 'success', account: 'warning', restricted: 'warning',
  invite: 'danger', closed: 'danger' } satisfies Record<string, FeedbackTone>

export function SiteAccessConditions({ access, locale }: { access?: AccessConditions; locale: Locale }) {
  const labels = siteInformationCopy[locale]
  const terms = [access?.content, access?.registration]
    .filter((code): code is keyof typeof tones => code !== undefined && Object.prototype.hasOwnProperty.call(tones, code))
  if (!terms.length) return null
  return <div className={styles.taxonomy}>{terms.map(code => <Status key={code} tone={tones[code]}>{labels[code]}</Status>)}</div>
}

export function SiteOfficialLinks({ links, locale, variant = 'external' }: {
  links: OfficialLink[]; locale: Locale; variant?: 'external' | 'footer'
}) {
  return <ul className={styles.officialLinks}>{links.map((link, index) => {
    const url = externalURL(link.url)
    if (!url) return null
    const platform = Object.prototype.hasOwnProperty.call(linkPlatforms, link.kind) ? linkPlatforms[link.kind] : undefined
    const label = platform?.[locale] || platform?.en || link[locale] || link[locale === 'zh' ? 'en' : 'zh'] || url.hostname
    const Icon = platform?.icon ?? LinkSimpleIcon
    return <li key={`${link.url}-${index}`}>
      <Link href={link.url} variant={variant} externalIcon target="_blank" referrerPolicy="strict-origin" leadingIcon={<Icon size={15} aria-hidden />}>
        {label}
      </Link>
    </li>
  })}</ul>
}
