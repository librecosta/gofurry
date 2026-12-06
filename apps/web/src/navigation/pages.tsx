import { Link, useRouter } from '@tanstack/react-router'
import { copy } from './messages'
import type { Page } from './load'
import styles from './sites.module.scss'

export function SitesFailure({ page }: { page: Page }) {
  const m = copy[page.locale]
  const router = useRouter()
  return <section className={styles.message}>
    <h1>{page.state === 'invalid' ? m.invalid : m.unavailable}</h1>
    {page.state === 'invalid'
      ? <Link className={styles.action} to={page.path}>{m.reset}</Link>
      : <button className={styles.action} onClick={() => void router.invalidate()}>{m.retry}</button>}
  </section>
}
