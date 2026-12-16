import { useContext } from 'react'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/ssr/LockSimple'
import type { Locale } from '../locale-path'
import { Button } from './ui/actions'
import { ContentAccess } from './content-context'
import styles from './content-access.module.scss'

export function RestrictedContent({ locale, artwork }: {
  locale: Locale; artwork?: boolean
}) {
  const unlock = useContext(ContentAccess)
  const zh = locale === 'zh'
  const lock = <LockSimpleIcon size={18} aria-hidden />
  if (artwork) return <div className={styles.artwork}>{lock}{zh ? '受限封面' : 'Restricted artwork'}</div>
  return <section className={styles.block}>
    <strong>{lock}{zh ? '受限内容' : 'Restricted content'}</strong>
    <p>{zh ? '安全模式下已隐藏敏感媒体。' : 'Sensitive media is hidden in SFW mode.'}</p>
    <Button disabled={!unlock} onClick={event => unlock?.(event.currentTarget)}>{zh ? '解锁内容' : 'Unlock content'}</Button>
  </section>
}
