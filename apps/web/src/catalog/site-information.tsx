import { GithubLogoIcon } from '@phosphor-icons/react/dist/ssr/GithubLogo'
import { DiscordLogoIcon } from '@phosphor-icons/react/dist/ssr/DiscordLogo'
import { TelegramLogoIcon } from '@phosphor-icons/react/dist/ssr/TelegramLogo'
import { XLogoIcon } from '@phosphor-icons/react/dist/ssr/XLogo'
import { ButterflyIcon } from '@phosphor-icons/react/dist/ssr/Butterfly'
import { YoutubeLogoIcon } from '@phosphor-icons/react/dist/ssr/YoutubeLogo'
import { LinkSimpleIcon } from '@phosphor-icons/react/dist/ssr/LinkSimple'
import type { Locale } from '../locale-path'
import { Link } from '../main/ui/actions'
import { Status } from '../main/ui/data-display'
import type { FeedbackTone } from '../main/ui/feedback'
import type { AccessConditions, OfficialLink } from './site-profile-data'
import styles from './site-profile.module.scss'

const platforms = {
  github: ['GitHub', GithubLogoIcon], discord: ['Discord', DiscordLogoIcon], telegram: ['Telegram', TelegramLogoIcon],
  x: ['X', XLogoIcon], bluesky: ['Bluesky', ButterflyIcon], mastodon: ['Mastodon', LinkSimpleIcon],
  youtube: ['YouTube', YoutubeLogoIcon], bilibili: ['Bilibili', LinkSimpleIcon], weibo: ['Weibo', LinkSimpleIcon],
} as const

export const siteInformationCopy = {
  en: { languages: 'Supported languages', access: 'Access conditions', links: 'Official links',
    public: 'Public browsing', account: 'Sign-in required', restricted: 'Some content restricted',
    open: 'Open registration', invite: 'Invite-only registration', closed: 'Registration closed', paid: 'Includes paid content' },
  zh: { languages: '支持语言', access: '访问条件', links: '官方链接',
    public: '公开浏览', account: '需要登录', restricted: '部分内容受限',
    open: '开放注册', invite: '邀请制注册', closed: '暂停注册', paid: '包含付费内容' },
} as const

const tones = { public: 'success', open: 'success', account: 'warning', restricted: 'warning', paid: 'warning',
  invite: 'danger', closed: 'danger' } satisfies Record<string, FeedbackTone>

export function SiteAccessConditions({ access, note, locale }: { access?: AccessConditions; note?: string; locale: Locale }) {
  const labels = siteInformationCopy[locale]
  const terms = [access?.content, access?.registration, access?.paid ? 'paid' : undefined]
    .filter((code): code is keyof typeof tones => code !== undefined && Object.hasOwn(tones, code))
  if (!terms.length && !note) return null
  return <div className={styles.accessConditions}>
    {!!terms.length && <div className={styles.taxonomy}>{terms.map(code => <Status key={code} tone={tones[code]}>{labels[code]}</Status>)}</div>}
    {note && <p className={styles.accessNote}>{note}</p>}
  </div>
}

export function SiteOfficialLinks({ links, locale }: { links: OfficialLink[]; locale: Locale }) {
  return <ul className={styles.officialLinks}>{links.map((link, index) => {
    const platform = Object.hasOwn(platforms, link.kind) ? platforms[link.kind as keyof typeof platforms] : undefined
    const label = link[locale] || link[locale === 'zh' ? 'en' : 'zh'] || platform?.[0] || new URL(link.url).hostname
    const Icon = platform?.[1] ?? LinkSimpleIcon
    return <li key={`${link.url}-${index}`}>
      <Link href={link.url} variant="external" target="_blank" rel="noopener noreferrer" leadingIcon={<Icon size={15} aria-hidden />}>
        {label}
      </Link>
    </li>
  })}</ul>
}
