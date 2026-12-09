import { Link } from '@tanstack/react-router'
import type { Locale, Region } from '../locale-path'
import { MediaFrame } from '../main/ui/media-frame'
import { displayCopy, gamePath, type CollectionPreviewGame, type CollectionSummary } from './data'
import { publishedMediaURL } from './published-media'
import styles from './collection-card.module.scss'

function artwork(image: CollectionPreviewGame['cover']) {
  return publishedMediaURL(image?.thumbnail_url) ?? publishedMediaURL(image?.full_url)
}

export function CollectionCard({ collection, locale, region }: { collection: CollectionSummary; locale: Locale; region: Region }) {
  const copy = displayCopy(collection, locale)
  const previews = collection.preview_games.map(game => ({
    id: game.public_id, cover: artwork(game.cover), portrait: artwork(game.portrait),
  })).filter(game => game.cover || game.portrait)
  const number = new Intl.NumberFormat(locale).format(collection.member_count)
  const count = locale === 'zh' ? number + ' 款游戏' : number + (collection.member_count === 1 ? ' game' : ' games')
  const missing = locale === 'zh' ? '暂无合集封面' : 'No collection artwork'
  return <Link to={gamePath('members', locale, region, collection)} preload={false} className={styles.card}>
    <div className={styles.artwork} aria-hidden="true">
      {previews.length ? previews.map(({ id, cover, portrait }) => {
        const single = previews.length === 1
        return <MediaFrame key={id} ratio={single ? 'game' : 'portrait'} className={styles.tile}
          src={single ? cover ?? portrait : portrait ?? cover} fallbackSrc={single ? portrait : cover}
          position={single && !cover ? 'center 35%' : undefined} alt="" loading="lazy" emptyLabel={missing} errorLabel={missing} />
      }) : <MediaFrame ratio="game" className={styles.tile} alt="" emptyLabel={missing} />}
    </div>
    <div className={styles.heading}>
      <strong className={styles.title} lang={copy.locale}>{copy.name}</strong>
      <span className={styles.count} lang={locale}>{count}</span>
    </div>
    {copy.summary && <p className={styles.summary} lang={copy.locale}>{copy.summary}</p>}
  </Link>
}
