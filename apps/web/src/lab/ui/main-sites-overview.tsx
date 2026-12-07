import { CategoryTile, OverviewSiteCard, RandomSiteList, RankedSiteList } from '../../navigation/overview-cards'
import type { CardContext } from '../../navigation/cards'
import type { ContentSamples } from './content-samples'
import { SpecimenFooter } from './main-specimen'
import styles from './main-editorial.module.scss'

const sampleHeat = [1234567, 1920, 854, 309, 128, 37]

export function SiteOverviewSamples({ sample }: { sample?: ContentSamples['siteOverview'] }) {
  const region = sample?.region ?? 'INTL'
  const cards = sample?.cards ?? []
  const ctx: CardContext = { region, locale: 'en', interactions: false, tags: sample?.tags }
  return <section aria-labelledby="sites-overview-title" className={styles.stage}>
    <h3 id="sites-overview-title">Sites overview</h3>
    <p>Published site cards with sample counts, ranks and popularity scores.</p>
    <div className={styles.stage}>
      <div className={styles.cards}>
        <CategoryTile code="community" count={12} locale="en" region={region} />
        <CategoryTile code="marketplace" count={0} locale="en" region={region} />
      </div>
      {cards.length > 0 && <>
        <div className={styles.cards}>{cards.slice(0, 4).map(site => <OverviewSiteCard key={site.public_id} site={site} ctx={ctx} variant="featured" />)}</div>
        <div className={styles.cards}>
          <div><h3>Ranked sites</h3><RankedSiteList sites={cards.map((site, index) => ({ ...site, rank: index + 1, heat_score: sampleHeat[index] }))} ctx={ctx} /></div>
          <div><h3>Random discovery</h3><RandomSiteList sites={cards.slice(0, 3)} ctx={ctx} /></div>
        </div>
        <div className={styles.cards}>{cards.slice(0, 2).map(site => <OverviewSiteCard key={site.public_id} site={site} ctx={ctx} variant="recent" />)}</div>
      </>}
    </div>
    <SpecimenFooter sources={[[ 'Category tile, site card and lists', 'navigation/overview-cards.tsx' ], [ 'Overview styles', 'navigation/overview.module.scss' ]]}
      usage={'<CategoryTile code="community" count={count} locale={locale} region={region} />\n<OverviewSiteCard site={site} ctx={context} variant="featured" />\n<RankedSiteList sites={rankedSites} ctx={context} />'} />
  </section>
}
