import { HorizontalMediaRow, NewsList, OpenMediaCard, SectionHeader, SoftIdentityCard } from '../../main/ui/editorial'
import { EmptyState } from '../../main/ui/feedback'
import { MediaFrame } from '../../main/ui/media-frame'
import { GameCard } from '../../games/game-card'
import gameStyles from '../../games/overview.module.scss'
import type { ContentSamples } from './content-samples'
import { SiteOverviewSamples } from './main-sites-overview'
import { SiteDirectorySamples } from './main-site-directory'
import { SiteProfileSamples } from './main-site-profile'
import { Specimen } from './main-specimen'
import styles from './main-editorial.module.scss'

const editorialSource = 'main/ui/editorial.tsx'
const mediaSource = 'main/ui/media-frame.tsx'

export function Editorial({ content }: { content?: ContentSamples }) {
  const { game, site, news = [], gamesHref = '/games/directory', sitesHref = '/sites/directory' } = content ?? {}
  return <><Specimen id="editorial" title="Editorial content" description="Section headings, open cards, identity panels and compact news."
    usage={`<SectionHeader title="Recent games" action={{ label: 'All games', href: '/games/directory' }} />
<OpenMediaCard title={game.name} href={game.href} media={{ src: game.cover, alt: '', ratio: 'game' }} />
<SoftIdentityCard title={site.name} logo={{ src: site.logo, alt: '' }} metadata={[{ text: site.category }]} />
<HorizontalMediaRow title={game.name} media={{ src: game.screenshot, alt: '', ratio: 'landscape' }} />
<NewsList items={announcements} label="Steam announcements" />`}
    sources={[[ 'SectionHeader, cards, Metadata and NewsList', editorialSource ], [ 'MediaFrame', mediaSource ]]}>
    <div className={styles.stage}>
      <section aria-labelledby="editorial-header">
        <SectionHeader id="editorial-header" as="h3" title="Recent games" description="Editorial heading and open media cards."
          action={{ label: 'Browse games', href: gamesHref }} />
        <div className={styles.cards}>
          {game ? <OpenMediaCard as="h4" title={game.title} href={game.href} summary={game.summary}
            media={{ src: game.cover, ratio: 'game', alt: '' }} metadata={[{ text: 'Games' }, { text: 'Steam' }]} />
            : <EmptyState heading="p" title="No public game sample" />}
          <OpenMediaCard as="h4" title="The Long Way Home Through the Moonlit Hills and the Towns Beyond"
            media={{ ratio: 'game', alt: '', emptyLabel: 'No cover published' }}
            metadata={[{ text: 'Independent games' }, { text: 'Long title and missing summary' }]} />
        </div>
      </section>

      <div className={styles.cards}>
        <section aria-labelledby="identity-header">
          <SectionHeader id="identity-header" as="h3" title="Website identity" variant="compact"
            action={{ label: 'Browse sites', href: sitesHref }} />
          {site ? <SoftIdentityCard as="h4" title={site.title} summary={site.summary}
            logo={{ src: site.logo, alt: '' }} metadata={site.category ? [{ text: site.category }] : undefined}
            action={{ label: 'Site details', href: site.href }} />
            : <EmptyState heading="p" title="No public site logo sample" />}
        </section>
        <section aria-labelledby="row-header">
          <SectionHeader id="row-header" as="h3" title="Related reading" variant="compact" />
          <HorizontalMediaRow as="h4" title={game?.title ?? 'Game overview'} href={game?.href}
            media={{ src: content?.screenshot ?? game?.cover, ratio: 'landscape', alt: '' }}
            metadata={game ? [{ text: 'Game profile' }, { text: 'Steam' }] : undefined}
            summary="A thumbnail beside a title and supporting information." />
        </section>
      </div>

      <section aria-labelledby="news-header">
        <SectionHeader id="news-header" as="h3" title="Steam announcements" variant="compact" divider />
        {news.length ? <NewsList items={news} label="Steam announcements" entryHeading="h4" />
          : <EmptyState heading="p" title="No public announcements available" />}
      </section>
    </div>
  </Specimen><SiteOverviewSamples sample={content?.siteOverview} /><SiteDirectorySamples sample={content?.siteOverview} />
    <SiteProfileSamples sample={content?.siteProfile} /></>
}

export function Media({ content }: { content?: ContentSamples }) {
  const game = content?.game
  const portrait = content?.portrait
  return <Specimen id="media" title="Media frames" description="Reserved space, cover crops, intact logos and image fallbacks."
    usage={`<MediaFrame ratio="game" src={game.cover} alt={game.coverDescription} />
<MediaFrame ratio="landscape" src={screenshot} alt={screenshotDescription} />
<MediaFrame ratio="portrait" src={artwork} alt={artworkDescription} position="50% 40%" />
<MediaFrame ratio="square" src={site.logo} alt={site.name} fit="contain" loading="lazy" />
<MediaFrame ratio="game" alt="" emptyLabel="No cover published" />`}
    sources={[[ 'MediaFrame', mediaSource ], [ 'Media styles', 'main/ui/media-frame.module.scss' ], [ 'Skeleton and EmptyState', 'main/ui/feedback.tsx' ]]}>
    <div className={styles.stage}>
      <div className={styles.cards}>
        <figure className={styles.frameSample}>
          <figcaption><strong>Game cover</strong> <span>460:215 · Cover</span></figcaption>
          <MediaFrame ratio="game" src={game?.cover} alt={game ? game.title + ' cover' : ''} />
        </figure>
        <figure className={styles.frameSample}>
          <figcaption><strong>Game screenshot</strong> <span>16:9 · Cover</span></figcaption>
          <MediaFrame ratio="landscape" src={content?.screenshot} alt={game ? game.title + ' gameplay' : ''} />
        </figure>
      </div>
      <div className={styles.mediaDetails}>
        <figure className={styles.frameSample}>
          <figcaption><strong>Portrait</strong> <span>2:3 · {portrait ? 'Cover' : 'Center crop'}</span></figcaption>
          <MediaFrame ratio="portrait" src={portrait ?? content?.screenshot} alt={game ? game.title + ' artwork' : ''} />
        </figure>
        <figure className={styles.frameSample}>
          <figcaption><strong>Website logo</strong> <span>1:1 · Contain</span></figcaption>
          <MediaFrame ratio="square" src={content?.site?.logo} alt={content?.site?.title ?? ''} fit="contain" loading="lazy" />
        </figure>
        <figure className={styles.frameSample}>
          <figcaption><strong>Missing image</strong> <span>1:1 · Placeholder</span></figcaption>
          <MediaFrame ratio="square" alt="" />
        </figure>
        <figure className={styles.frameSample}>
          <figcaption><strong>Failed image</strong> <span>1:1 · Decode error</span></figcaption>
          <MediaFrame ratio="square" src="data:image/png;base64,AAAA" alt="" />
        </figure>
      </div>
    </div>
  </Specimen>
}

export function GameCards({ content }: { content?: ContentSamples }) {
  const sample = content?.gameCards
  return <Specimen id="game-cards" title="Game cards" description="Published game covers, compact media rows and portrait artwork."
    usage={'<GameCard game={game} locale="en" region="INTL" shape="row" presentation="trending" />'}
    sources={[[ 'GameCard', 'games/game-card.tsx' ]]}>
    {!sample && <EmptyState heading="p" title="No public game sample" />}
    {sample && <>
    <div className={styles.stage}>
      <section><SectionHeader title="Horizontal covers" as="h3" variant="compact" />
        <div className={gameStyles.grid}>{sample.items.map(game =>
          <GameCard key={game.public_id} game={game} locale="en" region={sample.region} />)}</div></section>
      <section><SectionHeader title="Compact media rows" as="h3" variant="compact" />
        <div className={gameStyles.rows}>{sample.items.map((game,index) =>
          <GameCard key={game.public_id} game={game} locale="en" region={sample.region} shape="row" rank={index+1} presentation="trending" />)}</div></section>
      <section><SectionHeader title="Vertical covers" as="h3" variant="compact" />
        <div className={gameStyles.gridPortrait}>{sample.items.map(game =>
          <GameCard key={game.public_id} game={game} locale="en" region={sample.region} shape="vertical" />)}</div></section>
    </div></>}
  </Specimen>
}
