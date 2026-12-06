import type { ComponentPropsWithoutRef } from 'react'
import { Link } from '@tanstack/react-router'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { cx } from '../../styles/classes'
import type { SearchChannel, SearchResult } from './model'
import styles from './search.module.scss'

export function SearchResultLink({ channel, item, className, ...props }:
  { channel: SearchChannel; item: SearchResult } & ComponentPropsWithoutRef<'a'>) {
  const Icon = channel === 'sites' ? GlobeIcon : GameControllerIcon
  return <Link {...props} to={item.href} className={cx(styles.result, className)}>
    <span className={styles.thumbnail} data-channel={channel} aria-hidden="true">
      <Icon size={18} />
      {item.image && <img key={item.image} src={item.image} alt="" decoding="async" referrerPolicy="no-referrer"
        onError={event => { event.currentTarget.hidden = true }} />}
    </span>
    <span className={styles.resultCopy}>
      <span className={styles.resultName} lang={item.locale}>{item.name}</span>
      {item.detail && <span className={styles.resultDetail}>{item.detail}</span>}
    </span>
  </Link>
}
