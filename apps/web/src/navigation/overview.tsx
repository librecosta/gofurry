import { useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ShuffleIcon } from '@phosphor-icons/react/dist/ssr/Shuffle'
import { houseAdvertisement } from '../home/advertisements'
import { InternalLink, Button } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { Advertisement } from '../main/ui/linked-media'
import type { CardContext } from './cards'
import { categoryCodes } from './contracts'
import { decodeRandomSites, directoryHref, emptyCriteria, type Card, type Home } from './data'
import type { Page } from './load'
import { copy } from './messages'
import { CategoryTile, OverviewSiteCard, RandomSiteList, RankedSiteList } from './overview-cards'
import styles from './overview.module.scss'

export function SitesOverview({ page, home }: { page: Page; home: Home }) {
  const { locale, region } = page
  const m = copy[locale]
  const ctx: CardContext = { locale, region, interactions: home.interactions, tags: home.tag_registry }
  const directory = directoryHref(locale, region)
  const ranking = directoryHref(locale, region, { ...emptyCriteria, sort: 'heat_7d' })
  const preview = page.state === 'ready' ? page.trendingPreview : undefined
  const trending = preview ?? home.trending
  const randomLimit = preview ? 1 : undefined
  const random = home.random.slice(0, randomLimit)
  const avoid = [...new Set([...home.featured, ...trending, ...home.recent].map(site => site.public_id))]
  return <div className={styles.overview}>
    <header className={styles.title}>
      <h1>{m.homeTitle}</h1>
      <InternalLink to={directory} variant="section">{m.browse}</InternalLink>
    </header>
    <div className={styles.columns}>
      <div className={styles.sections}>
        <section aria-labelledby="sites-topics">
          <SectionHeader title={m.topics} id="sites-topics" variant="compact" />
          <ul className={styles.categoryGrid}>{categoryCodes.map(code => <li key={code}>
            <CategoryTile code={code} count={home.categories.find(category => category.code === code)?.count ?? 0} locale={locale} region={region} />
          </li>)}</ul>
        </section>
        {home.featured.length > 0 && <section aria-labelledby="sites-featured">
          <SectionHeader title={m.editorial} id="sites-featured" variant="compact" />
          <div className={styles.featuredGrid}>
            {home.featured.map(site => <OverviewSiteCard key={site.public_id} site={site} ctx={ctx} variant="featured" />)}
          </div>
        </section>}
      </div>
      <div className={styles.aside}>
        <Advertisement format="compact" locale={locale} fallback={houseAdvertisement('compact', locale, region)} />
        <section aria-labelledby="sites-trending" data-dev-preview={preview ? 'trending-ranks' : undefined}
          aria-description={preview ? (locale === 'zh' ? '本地开发预览排名' : 'Local development preview ranks') : undefined}>
          <SectionHeader title={m.trending} id="sites-trending" variant="compact" action={{ href: ranking, label: m.ranking, internal: true }} />
          {trending.length ? <RankedSiteList sites={trending} ctx={preview ? { ...ctx, interactions: false } : ctx} />
            : <p className={styles.empty}>{home.heat.status === 'cold' ? m.heatWaiting : home.heat.status === 'stale' ? m.heatStale : m.noTrend}</p>}
        </section>
        <RandomDiscovery key={locale + ':' + random.map(site => site.public_id).join(',')} initial={random} avoid={avoid} ctx={ctx} limit={randomLimit} />
      </div>
    </div>
    <section aria-labelledby="sites-recent">
      <SectionHeader title={m.recent} id="sites-recent" variant="compact" action={{ href: directory, label: m.viewAll, internal: true }} />
      {home.recent.length ? <div className={styles.recentGrid}>
        {home.recent.map(site => <OverviewSiteCard key={site.public_id} site={site} ctx={ctx} variant="recent" />)}
      </div> : <p className={styles.empty}>{m.noRecent}</p>}
    </section>
  </div>
}

function RandomDiscovery({ initial, avoid, ctx, limit }: { initial: Card[]; avoid: string[]; ctx: CardContext; limit?: number }) {
  const [sites, setSites] = useState(initial)
  const [batch, setBatch] = useState(0)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const reduced = useReducedMotion()
  const m = copy[ctx.locale]

  async function shuffle() {
    setPending(true)
    setFailed(false)
    try {
      const query = new URLSearchParams()
      if (sites.length) query.set('previous', sites.map(site => site.public_id).join(','))
      if (avoid.length) query.set('avoid', avoid.join(','))
      const response = await fetch('/api/v1/sites/random?' + query, { cache: 'no-store' })
      if (!response.ok) {
        await response.body?.cancel()
        throw new Error('Random sites unavailable')
      }
      setSites(decodeRandomSites(await response.json()).slice(0, limit))
      setBatch(batch => batch + 1)
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }

  return <section aria-labelledby="sites-random">
    <div className={styles.randomHeader}>
      <h2 id="sites-random">{m.random}</h2>
      <Button type="button" size="compact" variant="ghost" onClick={() => void shuffle()} disabled={pending}>
        <ShuffleIcon size={15} aria-hidden />{m.shuffle}
      </Button>
    </div>
    <div aria-live="polite" aria-busy={pending}>
      {sites.length ? <motion.div key={batch} initial={batch > 0 && !reduced ? { opacity: 0.35 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
        <RandomSiteList sites={sites} ctx={ctx} />
      </motion.div> : <p className={styles.empty}>{m.noRandom}</p>}
      {failed && <p className={styles.empty}>{m.shuffleError}</p>}
    </div>
  </section>
}
