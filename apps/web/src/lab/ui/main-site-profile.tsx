import { SiteIdentity, SiteTechnologyOverview, SiteYearbookCover, SiteYearbooks } from '../../catalog/site-profile-sections'
import { operatingStatuses } from '../../navigation/contracts'
import type { ContentSamples } from './content-samples'
import { SpecimenFooter } from './main-specimen'
import styles from './main-editorial.module.scss'

export function SiteProfileSamples({ sample }: { sample?: ContentSamples['siteProfile'] }) {
  const display = sample?.detail.localizations.find(item => item.locale === 'en') ?? sample?.detail.localizations[0]
  return <section className={styles.stage} aria-labelledby="site-profile-sample">
    <h3 id="site-profile-sample">Site profile</h3>
    {sample && display && operatingStatuses.map(status => <SiteIdentity key={status} display={display} locale="en" region={sample.region} heading="h4"
      status={status} visitAllowed={status === 'active' || status === 'read_only'} logo={sample.detail.logo}
      category={sample.detail.primaryCategory} primary={sample.detail.addresses.find(item => item.kind === 'primary')?.url} />)}
    {sample && <SiteTechnologyOverview facts={sample.detail.technology} locale="en" heading="h4" />}
    {sample?.detail.yearbooks.length ? <SiteYearbooks years={sample.detail.yearbooks} publicID={sample.detail.public_id} slug={sample.detail.slug}
      locale="en" region={sample.region} heading="h4" /> : <div>
      <h4>Yearbook cover</h4>
      <SiteYearbookCover year={2025} />
    </div>}
    <SpecimenFooter sources={[[ 'Profile sections', 'catalog/site-profile-sections.tsx' ], [ 'Profile styles', 'catalog/site-profile.module.scss' ]]}
      usage={'<SiteIdentity display={localization} locale={locale} region={region} primary={primaryURL} status={status} visitAllowed={canVisit} />\n<SiteTechnologyOverview facts={publishedObservations} locale={locale} />\n<SiteYearbooks years={publishedYears} publicID={siteID} slug={slug} locale={locale} region={region} />'} />
  </section>
}
