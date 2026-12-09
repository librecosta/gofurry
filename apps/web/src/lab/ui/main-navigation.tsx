import { useEffect, useState } from 'react'
import { Button } from '../../main/ui/actions'
import { Breadcrumb, PageNav, Pagination, Tabs } from '../../main/ui/navigation'
import { Specimen } from './main-specimen'
import styles from './main-navigation-samples.module.scss'

const destinations = [
  { label: 'Sites', href: '/sites' }, { label: 'Games', href: '/games' },
  { label: 'Gallery', href: '/lab/ui/main?section=navigation', current: true },
]
const cursorBatches = [
  ['Trailside stories', 'Community dispatch'], ['New worlds to explore', 'Independent games roundup'],
]

export function Navigation() {
  const [numberedPage, setNumberedPage] = useState(1)
  const [compactPage, setCompactPage] = useState(2)

  return <Specimen id="navigation" title="Navigation" description="Move between pages, switch local views and browse longer lists."
    sources={ [['Component source', 'main/ui/navigation.tsx'], ['Styles', 'main/ui/navigation.module.scss'], ['Load more button', 'main/ui/actions.tsx']] }
    usage={'<PageNav label="Browse" items={destinations} />\n<Tabs.Root defaultValue="latest">\n  <Tabs.List aria-label="Articles" variant="soft">\n    <Tabs.Tab value="latest">Latest</Tabs.Tab>\n  </Tabs.List>\n  <Tabs.Panel value="latest">Latest articles</Tabs.Panel>\n</Tabs.Root>\n<Pagination page={page} pageCount={12} onPageChange={setPage} />\n<Breadcrumb items={ancestors} current={title} />\n<Button loading={loading} onClick={loadNext}>Load more</Button>'}>
    <div className={styles.grid}>
      <section className={styles.card}>
        <h3>Editorial tabs</h3>
        <Tabs.Root defaultValue="overview">
          <Tabs.List aria-label="Game information">
            <Tabs.Tab value="overview">Overview</Tabs.Tab>
            <Tabs.Tab value="releases">Releases</Tabs.Tab>
            <Tabs.Tab value="reviews" disabled>Reviews</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="overview" className={styles.tabPanel}>Highlights and essential information.</Tabs.Panel>
          <Tabs.Panel value="releases" className={styles.tabPanel}>Release dates and platform availability.</Tabs.Panel>
        </Tabs.Root>
      </section>
      <section className={styles.card}>
        <h3>Soft tabs</h3>
        <Tabs.Root defaultValue="latest">
          <Tabs.List aria-label="Announcement view" variant="soft">
            <Tabs.Tab value="latest">Latest</Tabs.Tab>
            <Tabs.Tab value="saved">Saved</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="latest" className={styles.tabPanel}>Recent announcements.</Tabs.Panel>
          <Tabs.Panel value="saved" className={styles.tabPanel}>Announcements you have saved.</Tabs.Panel>
        </Tabs.Root>
      </section>
      <section className={styles.card}>
        <h3>Page links</h3>
        <PageNav label="Browse GoFurry" items={destinations} />
        <h3>Channel links</h3>
        <PageNav label="Channel navigation" variant="channel" items={destinations} />
        <h3>Breadcrumb</h3>
        <Breadcrumb items={[{ href: '/', label: 'Home' }, { href: '/games', label: 'Games' }]}
          current="A longer title for the independent games yearbook" />
      </section>
      <section className={styles.card}>
        <h3>Pagination</h3>
        <p>Numbered</p>
        <Pagination page={numberedPage} pageCount={12} onPageChange={setNumberedPage} label="Numbered pagination" />
        <p>Compact</p>
        <Pagination page={compactPage} pageCount={7} onPageChange={setCompactPage} variant="compact" label="Compact pagination" />
      </section>
      <CursorExample />
    </div>
  </Specimen>
}

function CursorExample() {
  const [visibleBatches, setVisibleBatches] = useState(0)
  const [loading, setLoading] = useState(false)
  const hasMore = visibleBatches < cursorBatches.length

  useEffect(() => {
    if (!loading) return
    const timer = window.setTimeout(() => {
      setVisibleBatches(current => current + 1)
      setLoading(false)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [loading])

  return <section className={styles.card}>
    <h3>Cursor / Load more</h3>
    <ul className={styles.cursorItems}>
      {['Field notes', ...cursorBatches.slice(0, visibleBatches).flat()].map(item => <li key={item}>{item}</li>)}
    </ul>
    <div className={styles.row}>
      <Button variant="secondary" size="compact" loading={loading} disabled={!hasMore} onClick={() => setLoading(true)}>Load more</Button>
      <span role="status">{!hasMore && 'All entries loaded.'}</span>
    </div>
  </section>
}
