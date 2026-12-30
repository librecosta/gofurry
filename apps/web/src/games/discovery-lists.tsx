import { entityPath } from '../catalog/public-path'
import type { Locale } from '../locale-path'
import { InternalLink, Link as MainLink } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { MediaFrame } from '../main/ui/media-frame'
import { criteriaQuery, displayCopy, gamePath, mediaURL, type Home } from './data'
import { GameCard } from './game-card'
import { GameUpdateMeta } from './game-update-meta'
import { newsArticleID, utcDate } from './profile-data'
import styles from './overview.module.scss'

export function UpcomingGames({ items, locale }: { items: Home['upcoming']; locale: Locale }) {
  if (!items.length) return null
  const href = gamePath('directory', locale) + criteriaQuery({ phase: 'upcoming', sort: 'upcoming_asc' })
  return <section className={styles.lane} data-lane="upcoming" aria-labelledby="overview-upcoming">
    <SectionHeader title={locale === 'zh' ? '即将发行' : 'Coming Soon'} id="overview-upcoming" variant="compact"
      action={{ label: locale === 'zh' ? '查看全部' : 'View all', internal: true, href }} />
    <ol className={styles.gameRows} role="list">{items.map(game =>
      <li key={game.public_id}><GameCard locale={locale} game={game} shape="row" rowMedia="inset" presentation="upcoming" /></li>)}</ol>
  </section>
}

export function GameUpdates({ items, locale, gameCover }: { items: Home['news']; locale: Locale; gameCover?: boolean }) {
  if (!items.length) return null
  return <section aria-labelledby="overview-updates">
    <SectionHeader id="overview-updates" title={locale === 'zh' ? '游戏动态' : 'Game Updates'} variant="compact" />
    <ul className={styles.updates} role="list">{items.map(item => {
      const path = entityPath('games', item.public_id, item.slug, locale)
      const name = displayCopy(item, locale)
      const cover = mediaURL(item.game_cover?.thumbnail_url ?? item.game_cover?.full_url)
      return <li key={item.public_id + ':' + item.app_id + ':' + item.gid}>
        <MediaFrame ratio="game" src={gameCover ? cover : mediaURL(item.cover_url)}
          fallbackSrc={gameCover ? mediaURL(item.cover_url) : cover} alt="" loading="lazy" />
        <div className={styles.updateCopy}>
          <h3>{newsArticleID(item.article_id) ? <InternalLink variant="footer" to={path} search={{ article: item.article_id }} hash="news">{item.title}</InternalLink>
            : <MainLink variant="footer" href={item.url} target="_blank">{item.title}</MainLink>}</h3>
          <GameUpdateMeta to={path} name={name.name} lang={name.locale}>
            <time dateTime={item.published_at}>{utcDate(item.published_at, locale)}</time>
          </GameUpdateMeta>
        </div>
      </li>
    })}</ul>
  </section>
}
