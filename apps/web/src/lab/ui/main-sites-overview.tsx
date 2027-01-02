import { CategoryTile, OverviewSiteCard, RandomSiteList, RankedSiteList } from '../../navigation/overview-cards'
import type { CardContext } from '../../navigation/cards'
import { copy } from '../../navigation/messages'
import type { ContentSamples } from './content-samples'
import { SpecimenFooter } from './main-specimen'
import overview from '../../navigation/overview.module.scss'
import styles from './main-editorial.module.scss'

export function SiteOverviewSamples({ sample }: { sample?: ContentSamples['siteOverview'] }) {
  return <section aria-labelledby="sites-overview-title" className={styles.stage}>
    <h3 id="sites-overview-title">Sites overview</h3>
    {sample ? <SiteOverviewContent {...sample} /> : <p>Site discovery is temporarily unavailable.</p>}
    <SpecimenFooter sources={[[ 'Category tile, site card and lists', 'navigation/overview-cards.tsx' ], [ 'Overview styles', 'navigation/overview.module.scss' ]]}
      usage={'<CategoryTile code="community" count={count} locale={locale} />\n<OverviewSiteCard site={site} ctx={context} variant="featured" />\n<RankedSiteList sites={rankedSites} ctx={context} />'} />
  </section>
}

function SiteOverviewContent({ discovery }: NonNullable<ContentSamples['siteOverview']>) {
  const locale = 'en'
  const m = copy[locale]
  const ctx: CardContext = { locale, interactions: false, tags: discovery.tag_registry }
  const { categories, featured, trending, random, recent, heat } = discovery
  return <div className={overview.overview}>
    <div className={overview.categoryGrid}>
      {(['community', 'marketplace'] as const).map(code => <CategoryTile key={code} code={code}
        count={categories.find(category => category.code === code)?.count ?? 0} locale={locale} />)}
    </div>
    {featured.length > 0 && <div className={overview.featuredGrid}>
      {featured.map(site => <OverviewSiteCard key={site.public_id} site={site} ctx={ctx} variant="featured" />)}
    </div>}
    <div className={overview.discovery}>
      <div>
        <h3>{m.trending}</h3>
        {trending.length ? <RankedSiteList sites={trending} ctx={ctx} />
          : <p>{heat.status === 'cold' ? m.heatWaiting : heat.status === 'stale' ? m.heatStale : m.noTrend}</p>}
      </div>
      <div>
        <h3>{m.random}</h3>
        {random.length ? <RandomSiteList sites={random} ctx={ctx} /> : <p>{m.noRandom}</p>}
      </div>
    </div>
    {recent.length > 0 && <div className={overview.recentGrid}>
      {recent.map(site => <OverviewSiteCard key={site.public_id} site={site} ctx={ctx} variant="recent" />)}
    </div>}
  </div>
}
