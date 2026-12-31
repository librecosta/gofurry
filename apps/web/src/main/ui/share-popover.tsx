import type { OverlayControl } from './overlay-motion'
import { useRef, type ReactElement } from 'react'
import { CopyIcon } from '@phosphor-icons/react/dist/ssr/Copy'
import { FacebookLogoIcon } from '@phosphor-icons/react/dist/ssr/FacebookLogo'
import { ShareNetworkIcon } from '@phosphor-icons/react/dist/ssr/ShareNetwork'
import { TelegramLogoIcon } from '@phosphor-icons/react/dist/ssr/TelegramLogo'
import { WhatsappLogoIcon } from '@phosphor-icons/react/dist/ssr/WhatsappLogo'
import { XLogoIcon } from '@phosphor-icons/react/dist/ssr/XLogo'
import type { Locale } from '../../locale-path'
import { Button, IconButton, IconLink } from './actions'
import { TextField } from './fields'
import { Popover } from './overlays'
import { useToast } from './toast'
import styles from './share-popover.module.scss'

const copy = {
  zh: { title: '分享链接', link: '公开链接', copy: '复制链接', copied: '链接已复制', failed: '复制失败，可手动复制已选中的链接。' },
  en: { title: 'Share link', link: 'Public link', copy: 'Copy link', copied: 'Link copied', failed: 'Could not copy. Copy the selected link manually.' },
}

// Bluesky's butterfly, from Simple Icons (CC0).
function BlueskyLogo() {
  return <svg viewBox="0 0 24 24" fill="currentColor">
    <path d="M5.202 2.857C7.954 4.922 10.913 9.11 12 11.358c1.087-2.247 4.046-6.436 6.798-8.501C20.783 1.366 24 .213 24 3.883c0 .732-.42 6.156-.667 7.037-.856 3.061-3.978 3.842-6.755 3.37 4.854.826 6.089 3.562 3.422 6.299-5.065 5.196-7.28-1.304-7.847-2.97-.104-.305-.152-.448-.153-.327 0-.121-.05.022-.153.327-.568 1.666-2.782 8.166-7.847 2.97-2.667-2.737-1.432-5.473 3.422-6.3-2.777.473-5.899-.308-6.755-3.369C.42 10.04 0 4.615 0 3.883c0-3.67 3.217-2.517 5.202-1.026" />
  </svg>
}

export function SharePopover({ label, title, url, locale, trigger, control }: { trigger?: ReactElement; control?: OverlayControl; label: string; title: string; url: string; locale: Locale }) {
  const m = copy[locale]
  return <Popover title={m.title} align="end" width={360}
    control={control} trigger={trigger ?? <IconButton aria-label={label}><ShareNetworkIcon size={19} /></IconButton>}>
    <ShareActions title={title} url={url} locale={locale} />
  </Popover>
}

function ShareActions({ title, url, locale }: { title: string; url: string; locale: Locale }) {
  const m = copy[locale]
  const input = useRef<HTMLInputElement>(null)
  const notify = useToast()
  const message = title + '\n' + url
  const networks = [
    { name: 'X', icon: <XLogoIcon weight="fill" />, endpoint: 'https://x.com/intent/tweet', params: { text: title, url } },
    { name: 'Telegram', icon: <TelegramLogoIcon weight="fill" />, endpoint: 'https://t.me/share/url', params: { url, text: title } },
    { name: 'Bluesky', icon: <BlueskyLogo />, endpoint: 'https://bsky.app/intent/compose', params: { text: message } },
    { name: 'Facebook', icon: <FacebookLogoIcon weight="fill" />, endpoint: 'https://www.facebook.com/sharer/sharer.php', params: { u: url } },
    { name: 'WhatsApp', icon: <WhatsappLogoIcon weight="fill" />, endpoint: 'https://wa.me/', params: { text: message } },
  ]

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      notify({ title: m.copied, tone: 'success' })
    } catch {
      input.current?.focus()
      input.current?.select()
      notify({ title: m.failed, tone: 'danger' })
    }
  }

  return <div className={styles.share}>
    <ul className={styles.networks}>
      {networks.map(({ name, icon, endpoint, params }) => {
        const destination = new URL(endpoint)
        for (const [key, value] of Object.entries(params)) {
          if (value !== undefined) destination.searchParams.set(key, value)
        }
        return <li key={name}><IconLink share aria-label={name} className={styles.target} size="large"
          href={destination.href} target="_blank" rel="noopener noreferrer">
          <span className={styles.brand} data-platform={name}>{icon}</span>
          <span>{name}</span>
        </IconLink></li>
      })}
    </ul>
    <div className={styles.copyRow}>
      <TextField label={m.link} hideLabel value={url} readOnly ref={input} size="compact" />
      <Button size="compact" icon={<CopyIcon />} onClick={() => void copyLink()}>{m.copy}</Button>
    </div>
  </div>
}
