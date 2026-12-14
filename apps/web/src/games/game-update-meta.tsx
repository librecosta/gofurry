import type { ReactElement } from 'react'
import { InternalLink } from '../main/ui/actions'
import styles from './game-update-meta.module.scss'

export function GameUpdateMeta({ to, name, lang, preload, children }: {
  to: string
  name: string
  lang?: string
  preload?: false
  children?: string | ReactElement
}) {
  const detail = typeof children === 'string' ? children.trim() && <span>{children}</span> : children
  return <p className={styles.meta}>
    <InternalLink variant="footer" to={to} lang={lang} preload={preload}>{name}</InternalLink>
    {detail && <><span aria-hidden="true">·</span>{detail}</>}
  </p>
}
