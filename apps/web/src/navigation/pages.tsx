import { useRouter } from '@tanstack/react-router'
import { Button, InternalLink } from '../main/ui/actions'
import { copy } from './messages'
import type { Page } from './load'
import styles from './sites.module.scss'

export function SitesFailure({ page }: { page: Page }) {
  const m = copy[page.locale]
  const router = useRouter()
  return <section className={styles.message}>
    <h1>{page.state === 'invalid' ? m.invalid : m.unavailable}</h1>
    {page.state === 'invalid'
      ? <InternalLink variant="footer" to={page.path}>{m.clear}</InternalLink>
      : <Button size="compact" variant="secondary" onClick={() => void router.invalidate()}>{m.retry}</Button>}
  </section>
}
