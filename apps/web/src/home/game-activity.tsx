import { Link } from '@tanstack/react-router'
import { entityPath } from '../catalog/public-path'
import { criteriaQuery, displayCopy, gamePath, mediaURL, type Game } from '../games/data'
import { text as gamesCopy } from '../games/messages'
import { utcDate } from '../games/profile-data'
import type { Locale, Region } from '../locale-path'
import { InternalLink, Link as MainLink } from '../main/ui/actions'
import { HeatScore } from '../main/ui/data-display'
import { SectionHeader } from '../main/ui/editorial'
import { MediaFrame } from '../main/ui/media-frame'
import type { HomepageContent } from './load'
import styles from './game-activity.module.scss'

const copy = {
  en: {
    updates: 'Game Updates', games: 'Explore games', upcoming: 'Coming Soon', all: 'View all',
    noCover: 'No cover available', coverUnavailable: 'Cover unavailable',
  },
  zh: {
    updates: '游戏动态', games: '探索游戏', upcoming: '即将发行', all: '查看全部',
    noCover: '暂无封面', coverUnavailable: '封面不可用',
  },
}

export function HomepageGameActivity({ updates, upcoming, trending, locale, region }: Pick<HomepageContent, 'updates' | 'upcoming'> & { trending: Game[] } & {
  locale: Locale; region: Region
}) {
  if (!updates.length && !upcoming.length && !trending.length) return null
  const labels = copy[locale]

  return <>
    {trending.length > 0 && <section aria-labelledby="homepage-game-trending">
      <SectionHeader title={gamesCopy[locale].trending} id="homepage-game-trending"
        action={{ label: labels.all, internal: true, href: gamePath('directory', locale, region) + criteriaQuery({ sort: 'heat_7d' }) }} />
      <ul className={styles.upcoming} role="list">
        {trending.map(game => {
          const name = displayCopy(game, locale)
          return <li key={game.public_id}>
            <Link className={styles.game} to={entityPath('games', game.public_id, game.slug, locale, region)} preload={false}>
              <MediaFrame ratio="game" src={mediaURL(game.cover?.thumbnail_url ?? game.cover?.full_url)} alt="" loading="lazy"
                emptyLabel={labels.noCover} errorLabel={labels.coverUnavailable} />
              <div><h3 lang={name.locale}>{name.name}</h3><HeatScore value={game.heat_score} locale={locale} /></div>
            </Link>
          </li>
        })}
      </ul>
    </section>}
    <div className={styles.activity} data-paired={Boolean(updates.length && upcoming.length) || undefined}>
    {updates.length > 0 && <section aria-labelledby="game-updates">
      <SectionHeader title={labels.updates} id="game-updates"
        action={{ label: labels.games, href: gamePath('home', locale, region), internal: true }} />
      <ul className={styles.updates} role="list">
        {updates.map(item => {
          const game = displayCopy(item, locale)
          const thumbnail = mediaURL(item.cover_url)
          const fallback = mediaURL(item.game_cover?.thumbnail_url ?? item.game_cover?.full_url)
          return <li key={item.public_id + ':' + item.app_id + ':' + item.gid}>
            <a className={styles.updateImage} href={item.url} target="_blank" rel="noreferrer" aria-label={item.title}>
              <MediaFrame ratio="landscape" src={thumbnail} fallbackSrc={fallback} alt="" emptyLabel={labels.noCover} errorLabel={labels.coverUnavailable} />
            </a>
            <div className={styles.updateCopy}>
              <h3><MainLink variant="footer" className={styles.updateTitle} href={item.url} target="_blank" rel="noreferrer">
                <span className={styles.ellipsis}>{item.title}</span>
              </MainLink></h3>
              <p className={styles.byline}>
                <InternalLink variant="footer" to={entityPath('games', item.public_id, item.slug, locale, region)} preload={false} lang={game.locale}>
                  <span className={styles.ellipsis}>{game.name}</span>
                </InternalLink>
                {item.author && <><span aria-hidden="true">·</span><span>{item.author}</span></>}
              </p>
            </div>
            <time dateTime={item.published_at}>{utcDate(item.published_at, locale)}</time>
          </li>
        })}
      </ul>
    </section>}
    {upcoming.length > 0 && <section aria-labelledby="coming-soon">
      <SectionHeader title={labels.upcoming} id="coming-soon" action={{ label: labels.all, internal: true,
        href: gamePath('directory', locale, region) + criteriaQuery({ phase: 'upcoming', sort: 'upcoming_asc' }),
      }} />
      <ul className={styles.upcoming} role="list">
        {upcoming.map(game => {
          const name = displayCopy(game, locale)
          return <li key={game.public_id}>
            <Link className={styles.game} to={entityPath('games', game.public_id, game.slug, locale, region)} preload={false}>
              <MediaFrame ratio="game" src={mediaURL(game.cover?.thumbnail_url ?? game.cover?.full_url)} alt="" loading="lazy"
                emptyLabel={labels.noCover} errorLabel={labels.coverUnavailable} />
              <div>
                <h3 lang={name.locale}>{name.name}</h3>
                <p><ReleaseDate release={game.release} locale={locale} /></p>
              </div>
            </Link>
          </li>
        })}
      </ul>
    </section>}
    </div>
  </>
}

function ReleaseDate({ release, locale }: { release: Game['release']; locale: Locale }) {
  if (release?.precision === 'day' && release.day) {
    return <time dateTime={release.day}>{utcDate(release.day, locale)}</time>
  }
  if (release && ['month', 'quarter', 'year'].includes(release.precision) && typeof release.text === 'string' && release.text.trim()) {
    return <span lang={release.locale}>{release.text}</span>
  }
  return gamesCopy[locale].tba
}
