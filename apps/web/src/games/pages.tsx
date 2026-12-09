import { useRouter } from '@tanstack/react-router'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import type { ReactNode } from 'react'
import { InternalLink } from '../main/ui/actions'
import type { Page } from './load'
import { text } from './messages'
import { GamesDirectory } from './directory'
import { GameOverview } from './overview'
import styles from './games.module.scss'

export function GameChannelPage({ page }: { page: Page }) {
  const m = text[page.locale]
  const router = useRouter()
  let body: ReactNode = null
  if (page.state !== 'ready') body = <section className={styles.pageHeading}>
    <h1>{page.state === 'invalid' ? m.invalid : m.unavailable}</h1>
    {page.state === 'invalid'
      ? <InternalLink variant="section" className={styles.inline} to={page.path}>{m.reset}</InternalLink>
      : <button className={styles.inline} onClick={() => void router.invalidate()}>{m.retry}<ArrowRightIcon size={18} aria-hidden="true" /></button>}
  </section>
  else if ('trending' in page.data) body = <GameOverview page={page} home={page.data} />
  else if ('taxonomy' in page.data) body = <GamesDirectory page={page} data={page.data} />
  return <div className={styles.content}>{body}</div>
}

export function MissingGamePage() {
  return <section className={styles.missing}><h1>404</h1><p lang="zh">找不到此游戏频道页面。</p><p lang="en">This games page was not found.</p></section>
}
