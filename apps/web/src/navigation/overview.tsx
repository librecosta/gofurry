import { useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ShuffleIcon } from '@phosphor-icons/react/dist/ssr/Shuffle'
import { SitePromotion } from './site-promotion'
import { InternalLink, Button } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { useToast } from '../main/ui/toast'
import type { CardContext } from './cards'
import { categoryCodes } from './contracts'
import { decodeRandomSites, directoryHref, emptyCriteria, type Card, type Home } from './data'
import type { Page } from './load'
import { copy } from './messages'
import { CategoryTile, OverviewSiteCard, RandomSiteList, RankedSiteList } from './overview-cards'
import styles from './overview.module.scss'

export function SitesOverview({ page, home }: { page: Page; home: Home }) {
  const { locale } = page
  const m = copy[locale]
  const ctx: CardContext = { locale, interactions: home.interactions, tags: home.tag_registry }
  const ranking = directoryHref(locale, { ...emptyCriteria, sort: 'heat_7d' })
  const latest = directoryHref(locale, { ...emptyCriteria, sort: 'published_desc' })
  const trending = home.trending
  const random = home.random
  const avoid = [...new Set([...home.featured, ...trending, ...home.recent].map(site => site.public_id))]
  return <div className={styles.overview}>
    <h1 className={styles.accessible}>{m.homeTitle}</h1>
    <section aria-labelledby="sites-topics">
      <h2 id="sites-topics" className={styles.accessible}>{m.topics}</h2>
      <ul className={styles.categoryGrid}>{categoryCodes.map(code => <li key={code}>
        <CategoryTile code={code} count={home.categories.find(category => category.code === code)?.count ?? 0} locale={locale} />
      </li>)}</ul>
    </section>
    {home.featured.length > 0 && <section aria-labelledby="sites-featured">
      <h2 id="sites-featured" className={styles.accessible}>{m.editorial}</h2>
      <div className={styles.featuredGrid}>
        {home.featured.map(site => <OverviewSiteCard key={site.public_id} site={site} ctx={ctx} variant="featured" />)}
      </div>
    </section>}
    <div className={styles.discovery}>
      <section aria-labelledby="sites-trending">
        <div className={styles.listHeader}>
          <h2 id="sites-trending">{m.trending}</h2>
          <InternalLink to={ranking} variant="section">{m.ranking}</InternalLink>
        </div>
        {trending.length ? <RankedSiteList sites={trending} ctx={ctx} />
          : <p className={styles.empty}>{home.heat.status === 'cold' ? m.heatWaiting : home.heat.status === 'stale' ? m.heatStale : m.noTrend}</p>}
      </section>
      <RandomDiscovery key={locale + ':' + random.map(site => site.public_id).join(',')} initial={random} avoid={avoid} ctx={ctx} />
    </div>
    <SitePromotion locale={locale} placement="sites.overview" />
    <section aria-labelledby="sites-recent">
      <SectionHeader title={m.recent} id="sites-recent" variant="compact" action={{ href: latest, label: m.viewAll, internal: true }} />
      {home.recent.length ? <div className={styles.recentGrid}>
        {home.recent.map(site => <OverviewSiteCard key={site.public_id} site={site} ctx={ctx} variant="recent" />)}
      </div> : <p className={styles.empty}>{m.noRecent}</p>}
    </section>
  </div>
}

function RandomDiscovery({ initial, avoid, ctx }: { initial: Card[]; avoid: string[]; ctx: CardContext }) {
  const [sites, setSites] = useState(initial)
  const [batch, setBatch] = useState(0)
  const [pending, setPending] = useState(false)
  const notify = useToast()
  const reduced = useReducedMotion()
  const m = copy[ctx.locale]

  async function shuffle() {
    setPending(true)
    try {
      const query = new URLSearchParams()
      if (sites.length) query.set('previous', sites.map(site => site.public_id).join(','))
      if (avoid.length) query.set('avoid', avoid.join(','))
      const response = await fetch('/api/v1/sites/random?' + query, { cache: 'no-store' })
      if (!response.ok) {
        await response.body?.cancel()
        throw new Error('Random sites unavailable')
      }
      setSites(decodeRandomSites(await response.json()))
      setBatch(batch => batch + 1)
    } catch {
      notify({ title: m.shuffleError, tone: 'danger' })
    } finally {
      setPending(false)
    }
  }

  return <section aria-labelledby="sites-random">
    <div className={styles.listHeader}>
      <h2 id="sites-random">{m.random}</h2>
      <Button type="button" size="compact" variant="ghost" onClick={() => void shuffle()} disabled={pending}>
        <ShuffleIcon size={15} aria-hidden />{m.shuffle}
      </Button>
    </div>
    <div aria-live="polite" aria-busy={pending}>
      {sites.length ? <motion.div key={batch} initial={batch > 0 && !reduced ? { opacity: 0.35 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
        <RandomSiteList sites={sites} ctx={ctx} />
      </motion.div> : <p className={styles.empty}>{m.noRandom}</p>}
    </div>
  </section>
}
