import { DirectoryCard, DirectoryCardSkeleton } from '../../navigation/directory-card'
import { operatingStatuses } from '../../navigation/contracts'
import type { ContentSamples } from './content-samples'
import { SpecimenFooter } from './main-specimen'
import styles from './main-editorial.module.scss'

export function SiteDirectorySamples({ sample }: { sample?: ContentSamples['siteOverview'] }) {
  const site = sample?.discovery.recent[0]
  return <section className={styles.stage} aria-labelledby="site-directory-sample">
    <h3 id="site-directory-sample">Site directory card</h3>
    <div className={styles.cards}>
      {sample && site && operatingStatuses.map(status => <DirectoryCard key={status}
        site={{ ...site, operating_status: status, visit_url: status === 'active' || status === 'read_only' ? site.visit_url : undefined }} sort="published_desc"
        ctx={{ region: sample.region, locale: 'en', interactions: false, tags: sample.discovery.tag_registry }} />)}
      <DirectoryCardSkeleton showFact />
    </div>
    <SpecimenFooter sources={[[ 'Directory card and skeleton', 'navigation/directory-card.tsx' ], [ 'Card styles', 'navigation/directory-card.module.scss' ]]}
      usage={'<DirectoryCard site={publishedSite} ctx={context} sort="published_desc" />\n<DirectoryCardSkeleton showFact />'} />
  </section>
}
