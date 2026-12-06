import { useEffect, useState } from 'react'
import { ArrowClockwiseIcon } from '@phosphor-icons/react/dist/ssr/ArrowClockwise'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { BookmarkSimpleIcon } from '@phosphor-icons/react/dist/ssr/BookmarkSimple'
import { ListBulletsIcon } from '@phosphor-icons/react/dist/ssr/ListBullets'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { localizedPath } from '../../locale-path'
import { Button, IconButton, InternalLink, Link } from '../../main/ui/actions'
import { usePreferences } from '../../preferences'
import { Specimen } from './main-specimen'
import styles from './main-controls.module.scss'

export function Actions() {
  const { region } = usePreferences()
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
    sources={ [['Component source', 'main/ui/actions.tsx'], ['Styles', 'main/ui/actions.module.scss'],
      ['SectionHeader consumer', 'main/ui/editorial.tsx'], ['GlobalFooter consumer', 'main/global-footer.tsx']] }
    usage={`<Button variant="secondary" size="compact">Refresh</Button>
<IconButton aria-label="Bookmark list" selected={saved}><BookmarkSimpleIcon /></IconButton>
<Link href="/sites/directory">Browse the site directory</Link>
<InternalLink variant="section" to="/games">View all games</InternalLink>
<InternalLink variant="footer" to="/about">About</InternalLink>
<Link variant="footer" href="https://librecosta.com/" externalIcon>LibreCosta</Link>`}>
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
        <dl className={styles.editorialLinks}>
          <div>
            <dt>Standard Link</dt>
            <dd><InternalLink to={localizedPath('/sites/directory', 'en', region)}>Browse the directory of community websites and independent projects</InternalLink></dd>
            <dd><InternalLink to={localizedPath('/sites/directory', 'zh', region)} lang="zh-Hans">浏览网站目录，发现兽圈社区、创作资源与独立项目</InternalLink></dd>
          </div>
          <div>
            <dt>Editorial Link</dt>
            <dd><InternalLink variant="section" to={localizedPath('/games', 'en', region)}>View all games</InternalLink></dd>
            <dd><InternalLink variant="section" to={localizedPath('/sites', 'zh', region)} lang="zh-Hans">探索网站</InternalLink></dd>
          </div>
          <div>
            <dt>Footer Link</dt>
            <dd><InternalLink variant="footer" to={localizedPath('/about', 'en', region)}>About</InternalLink></dd>
            <dd><Link variant="footer" href="https://librecosta.cn/" lang="zh-Hans" externalIcon>成都远岸开物科技有限公司</Link></dd>
          </div>
        </dl>
      </section>
    </div>
    <p className={styles.status} role="status">{message}</p>
  </Specimen>
}
