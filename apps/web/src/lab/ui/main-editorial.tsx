import { GameUpdateMeta } from '../../games/game-update-meta'
import { NewsList, SectionHeader } from '../../main/ui/editorial'
import { useState } from 'react'
import { GameMediaBrowser } from '../../games/profile-published-gallery'
import type { PublicGameGallery } from '../../games/profile-data'
import { ImageViewer } from '../../main/ui/image-viewer'
import { Button } from '../../main/ui/actions'
import clip from '../../../tests/fixtures/public-media/direct.webm?url'
import editorial from './assets/banner-editorial.svg?no-inline'
import tools from './assets/banner-tools.svg?no-inline'
import { BrandLoader, EmptyState } from '../../main/ui/feedback'
import { MediaFrame } from '../../main/ui/media-frame'
import type { ContentSamples } from './content-samples'
import { SiteOverviewSamples } from './main-sites-overview'
import { SiteDirectorySamples } from './main-site-directory'
import { SiteProfileSamples } from './main-site-profile'
import { Specimen } from './main-specimen'
import styles from './main-editorial.module.scss'

const editorialSource = 'main/ui/editorial.tsx'
const mediaSource = 'main/ui/media-frame.tsx'

export function Editorial({ content }: { content?: ContentSamples }) {
  const { news = [], gamesHref = '/games/directory' } = content ?? {}
  return <><Specimen id="editorial" title="Editorial content" description="Production headings, bylines, news and site cards."
    usage={`<SectionHeader title="Recent games" action={{ label: 'All games', href: '/games/directory' }} />
<NewsList items={announcements} label="Steam announcements" />
<GameUpdateMeta to={game.href} name={game.name}>{author}</GameUpdateMeta>`}
    sources={[
      ['SectionHeader, Metadata and NewsList', editorialSource],
      ['MediaFrame', mediaSource],
      ['GameUpdateMeta', 'games/game-update-meta.tsx'],
    ]}>
    <div className={styles.stage}>
      <section aria-labelledby="byline-header" className={styles.bylines}>
        <SectionHeader id="byline-header" as="h3" title="Game update metadata" variant="compact" />
        <GameUpdateMeta to={gamesHref} name="River Lights 河灯">Studio North</GameUpdateMeta>
        <GameUpdateMeta to={gamesHref} name="夜游记" lang="zh" />
        <GameUpdateMeta to={gamesHref} name="River Lights 河灯 — Stories from the Floating Markets">
          North Coast Studio and the Floating Markets Community Team
        </GameUpdateMeta>
      </section>

      <section aria-labelledby="news-header">
        <SectionHeader id="news-header" as="h3" title="Steam announcements" variant="compact" divider />
        {news.length ? <NewsList items={news} label="Steam announcements" entryHeading="h4" />
          : <EmptyState heading="p" title="No public announcements available" />}
      </section>
    </div>
  </Specimen><SiteOverviewSamples sample={content?.siteOverview} /><SiteDirectorySamples sample={content?.siteOverview} />
    <SiteProfileSamples sample={content?.siteProfile} /></>
}

const pictures = [editorial, tools]
const gallery: PublicGameGallery = {
  locale: 'en', fallback: false,
  items: [
    { position: 0, movie: { movie_id: 'sample', name: 'Playback test', thumbnail_url: editorial, sources: { webm_max: clip } } },
    ...pictures.map((src, i) => ({ position: i + 1, full_url: src, thumbnail_url: src })),
  ],
}

export function Media({ content }: { content?: ContentSamples }) {
  const [index, select] = useState<number>()
  const [failed, fail] = useState(false)
  function open(next: number) { fail(false); select(next) }
  const game = content?.game
  const portrait = content?.portrait
  return <Specimen id="media" title="Media browser" surface="canvas"
    description="Switch between local video and artwork. Try theater, web fullscreen and native fullscreen."
    usage={`<GameMediaBrowser title={name} ordered={gallery} locale={locale} loadPage={loadPage} />
<BrandLoader label="Loading media" />
<MediaFrame ratio="game" src={game.cover} alt={game.coverDescription} />
<MediaFrame ratio="landscape" src={screenshot} alt={screenshotDescription} />
<MediaFrame ratio="portrait" src={artwork} alt={artworkDescription} position="50% 40%" />
<MediaFrame ratio="square" src={site.logo} alt={site.name} fit="contain" loading="lazy" />
<MediaFrame ratio="game" alt="" emptyLabel="No cover published" />`}
    sources={[[ 'GameMediaBrowser', 'games/profile-published-gallery.tsx' ], ['ImageViewer', 'main/ui/image-viewer.tsx'],
      ['Image and movie controls', 'main/ui/media-controls.tsx'], ['Mode handling', 'main/ui/use-media-dialog.ts'],
      ['Movie playback', 'games/profile-movie.tsx'], [ 'MediaFrame', mediaSource ], [ 'Media styles', 'main/ui/media-frame.module.scss' ], [ 'BrandLoader', 'main/ui/feedback.tsx' ]]}>
    <div className={styles.stage}>
      <GameMediaBrowser title="Gallery" ordered={gallery} locale="en" loadPage={async () => null} />
      <div className={styles.mediaTools}>
        <BrandLoader label="Loading media" />
        <Button variant="secondary" onClick={() => open(0)}>Open image viewer</Button>
      </div>
      {index !== undefined && <ImageViewer src={pictures[index]} index={index} count={pictures.length}
        onSelect={open} onClose={() => select(undefined)} error={failed} onError={() => fail(true)} retry={() => open(index)} />}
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
