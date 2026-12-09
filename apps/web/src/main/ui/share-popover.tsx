import { useEffect, useRef, useState } from 'react'
import { CopyIcon } from '@phosphor-icons/react/dist/ssr/Copy'
import { ShareNetworkIcon } from '@phosphor-icons/react/dist/ssr/ShareNetwork'
import type { Locale } from '../../locale-path'
import { Button, IconButton } from './actions'
import { TextField } from './fields'
import { Popover } from './overlays'
import styles from './share-popover.module.scss'

const copy = {
  zh: { title: '分享链接', link: '公开链接', copy: '复制链接', system: '系统分享', copied: '链接已复制',
    fallback: '链接已选中，可手动复制。', failed: '系统分享未完成。' },
  en: { title: 'Share link', link: 'Public link', copy: 'Copy link', system: 'System share', copied: 'Link copied',
    fallback: 'Link selected for manual copying.', failed: 'System sharing did not complete.' },
}

export function SharePopover({ label, title, url, locale }: { label: string; title: string; url: string; locale: Locale }) {
  const m = copy[locale]
  return <Popover title={m.title} align="end" width={328}
    trigger={<IconButton aria-label={label}><ShareNetworkIcon size={19} /></IconButton>}>
    <ShareActions title={title} url={url} locale={locale} />
  </Popover>
}

function ShareActions({ title, url, locale }: { title: string; url: string; locale: Locale }) {
  const m = copy[locale]
  const input = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState('')
  const [canShare, setCanShare] = useState(false)
  useEffect(() => { setCanShare(typeof navigator.share === 'function' && (navigator.canShare?.({ title, url }) ?? true)) }, [title, url])

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      setStatus(m.copied)
    } catch {
      input.current?.focus()
      input.current?.select()
      setStatus(m.fallback)
    }
  }

  async function share() {
    try { await navigator.share({ title, url }) }
    catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setStatus(m.failed)
    }
  }

  return <div className={styles.share}>
    <TextField label={m.link} value={url} readOnly ref={input} size="compact" onFocus={event => event.currentTarget.select()} />
    <div className={styles.actions}>
      <Button size="compact" icon={<CopyIcon />} onClick={() => void copyLink()}>{m.copy}</Button>
      {canShare && <Button size="compact" variant="ghost" onClick={() => void share()}>{m.system}</Button>}
    </div>
    <span className={styles.status} role="status">{status}</span>
  </div>
}
