import { useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Button, InternalLink } from '../main/ui/actions'
import { ErrorState } from '../main/ui/feedback'
import type { Page } from './load'
import { text } from './messages'
import styles from './games.module.scss'

export function GameChannelPage({ page, children }: { page: Page; children: ReactNode }) {
  const m = text[page.locale]
  const router = useRouter()
  return <div className={styles.content} data-kind={page.kind}>
    {page.state === 'ready' ? children : <ErrorState heading="h1" title={page.state === 'invalid' ? m.invalid : m.unavailable}
      action={page.state === 'invalid'
        ? <InternalLink variant="section" to={page.path}>{m.reset}</InternalLink>
        : <Button variant="secondary" size="compact" onClick={() => void router.invalidate()}>{m.retry}</Button>} />}
  </div>
}

export function MissingGamePage() {
  return <section className={styles.missing}><h1>404</h1><p lang="zh">找不到此游戏频道页面。</p><p lang="en">This games page was not found.</p></section>
}
