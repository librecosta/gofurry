import { useEffect, useState } from 'react'
import { ArrowClockwiseIcon } from '@phosphor-icons/react/dist/ssr/ArrowClockwise'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { BookmarkSimpleIcon } from '@phosphor-icons/react/dist/ssr/BookmarkSimple'
import { ListBulletsIcon } from '@phosphor-icons/react/dist/ssr/ListBullets'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { Button, IconButton, Link } from '../../main/ui/actions'
import { Specimen } from './main-specimen'
import styles from './main-controls.module.scss'

export function Actions() {
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!loading) return
    const timer = window.setTimeout(() => {
      setMessage('Preview refreshed.')
      setLoading(false)
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [loading])

  return <Specimen id="actions" title="Actions" description="Buttons trigger changes. Links take readers to a destination."
    sources={ [['Component source', 'main/ui/actions.tsx'], ['Styles', 'main/ui/actions.module.scss']] }
    usage={'<Button variant="secondary" size="compact">Refresh</Button>\n<IconButton aria-label="Bookmark list" selected={saved}><BookmarkSimpleIcon /></IconButton>\n<Link variant="section" href="/games">View all games</Link>'}>
    <div className={styles.actionGrid}>
      <section className={styles.variants}>
        <h3>Button variants</h3>
        <div className={styles.row}>
          <Button icon={<ArrowRightIcon />} onClick={() => setMessage('Game preview opened.')}>Explore games</Button>
          <Button variant="secondary" onClick={() => setMessage('All results selected.')}>View all</Button>
          <Button variant="ghost" onClick={() => setMessage('Preview cancelled.')}>Cancel</Button>
          <Button variant="danger" onClick={() => setMessage('Example item removed.')}>Remove</Button>
        </div>
      </section>
      <section className={styles.sample}>
        <h3>Button sizes</h3>
        <div className={styles.row}>
          <Button variant="secondary" size="compact" onClick={() => setMessage('Compact action selected.')}>Compact</Button>
          <Button variant="secondary" onClick={() => setMessage('Default action selected.')}>Default</Button>
          <Button variant="secondary" size="large" onClick={() => setMessage('Large action selected.')}>Large</Button>
        </div>
      </section>
      <section className={styles.sample}>
        <h3>Icon buttons</h3>
        <div className={styles.row}>
          <IconButton aria-label="Search example" onClick={() => setMessage('Search action selected.')}><MagnifyingGlassIcon /></IconButton>
          <IconButton variant="soft" aria-label="View list" onClick={() => setMessage('List view selected.')}><ListBulletsIcon /></IconButton>
          <IconButton aria-label="Bookmark list" selected={saved} onClick={() => {
            setSaved(!saved)
            setMessage(saved ? 'Bookmark removed.' : 'List bookmarked.')
          }}><BookmarkSimpleIcon weight={saved ? 'fill' : 'regular'} /></IconButton>
          <IconButton aria-label="Search unavailable" disabled><MagnifyingGlassIcon /></IconButton>
        </div>
      </section>
      <section className={styles.sample}>
        <h3>Loading and disabled</h3>
        <div className={styles.row}>
          <Button variant="secondary" loading={loading} icon={<ArrowClockwiseIcon />} onClick={() => {
            setMessage('Refreshing preview…')
            setLoading(true)
          }}>Refresh preview</Button>
          <Button disabled>Unavailable</Button>
        </div>
      </section>
      <section className={styles.sample}>
        <h3>Editorial links</h3>
        <ul className={styles.editorialLinks}>
          <li><Link href="/sites">Browse the site directory</Link></li>
          <li><Link variant="section" href="/games">View all games</Link></li>
          <li><Link variant="external" href="https://github.com/librecosta/gofurry">GoFurry on GitHub</Link></li>
        </ul>
      </section>
    </div>
    <p className={styles.status} role="status">{message}</p>
  </Specimen>
}
