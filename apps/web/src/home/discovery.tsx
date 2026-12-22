import { Link } from '@tanstack/react-router'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { motion, useReducedMotion, type Variants } from 'motion/react'
import { entityPath } from '../catalog/public-path'
import { GameCardValue, GameGenres } from '../games/game-card'
import { displayCopy, gamePath, mediaURL, type EditorialLabel, type GameCardSummary } from '../games/data'
import { text as gamesCopy } from '../games/messages'
import { localizedPath, type Locale } from '../locale-path'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import { MediaFrame } from '../main/ui/media-frame'
import { SiteLogo } from '../navigation/cards'
import { SiteOperatingBadge } from '../navigation/site-operating'
import { directoryPath, type Card } from '../navigation/data'
import { categories, copy as sitesCopy } from '../navigation/messages'
import styles from './discovery.module.scss'

const copy = {
  en: {
    featuredSites: 'Featured Sites', featuredGames: 'Featured Games',
    exploreSites: 'Explore sites', exploreGames: 'Explore games', interest: 'Explore More', sites: 'Sites',
    noCover: 'No cover available', coverUnavailable: 'Cover unavailable',
  },
  zh: {
    featuredSites: '精选网站', featuredGames: '精选游戏',
    exploreSites: '探索网站', exploreGames: '探索游戏', interest: '探索更多', sites: '网站',
    noCover: '暂无封面', coverUnavailable: '封面不可用',
  },
}

const coverMotion = {
  rest: { scale: 1, transition: { duration: 0.2, ease: 'easeOut' } },
  hover: { scale: 1.025, transition: { duration: 0.2, ease: 'easeOut' } },
} satisfies Variants

type DiscoveryContext = { locale: Locale }

export function FeaturedDiscovery({ locale, sites, games }: DiscoveryContext & { sites: Card[]; games: (GameCardSummary & { genres?: string[] })[] }) {
  const labels = copy[locale]
  const reducedMotion = useReducedMotion()
  if (!sites.length && !games.length) return null

  return <div className={styles.featured} data-paired={Boolean(sites.length && games.length) || undefined}>
    {sites.length > 0 && <section aria-labelledby="featured-sites">
      <SectionHeader title={labels.featuredSites} id="featured-sites"
        action={{ label: labels.exploreSites, href: localizedPath('/sites', locale), internal: true }} />
      <ul className={styles.siteList} role="list">
        {sites.map(site => {
          const { name, summary, locale: language } = displayCopy(site, locale)
          const category = site.primary_category ? categories[site.primary_category][locale] : sitesCopy[locale].uncategorized
          return <li key={site.public_id}>
            <Link className={styles.siteLink} to={entityPath('sites', site.public_id, site.slug, locale)} preload={false}>
              <SiteLogo className={styles.siteLogo} name={name} locale={language} src={site.logo_url} />
              <div className={styles.siteCopy}>
                <h3 lang={language}>{name}</h3>
                <p className={styles.category}>{category}</p>
                <SiteOperatingBadge status={site.operating_status} locale={locale} compact />
                {summary && <p lang={language} className={styles.summary}>{summary}</p>}
              </div>
            </Link>
          </li>
        })}
      </ul>
    </section>}
    {games.length > 0 && <section aria-labelledby="featured-games">
      <SectionHeader title={labels.featuredGames} id="featured-games"
        action={{ label: labels.exploreGames, href: gamePath('home', locale), internal: true }} />
      <ul className={styles.gameList} role="list">
        {games.map(game => {
          const { name, locale: language } = displayCopy(game, locale)
          return <motion.li key={game.public_id} initial={false} animate="rest" whileHover={reducedMotion ? undefined : 'hover'}>
            <Link className={styles.gameLink} to={entityPath('games', game.public_id, game.slug, locale)} preload={false}>
              <MediaFrame ratio="game" src={mediaURL(game.cover?.thumbnail_url ?? game.cover?.full_url)} alt="" loading="lazy"
                emptyLabel={labels.noCover} errorLabel={labels.coverUnavailable} imageVariants={coverMotion} />
              <div className={styles.gameCopy}>
                <h3 lang={language}>{name}</h3>
                {game.genres?.length ? <GameGenres game={game} />
                  : <Metadata items={game.editorial_tags.map(tag => ({ text: tag.name }))} />}
                <GameCardValue game={game} locale={locale} />
              </div>
            </Link>
          </motion.li>
        })}
      </ul>
    </section>}
  </div>
}

export function ExploreMore({ locale, sites, games }: DiscoveryContext & { sites: EditorialLabel[]; games: EditorialLabel[] }) {
  const labels = copy[locale]
  if (!sites.length && !games.length) return null
  return <section className={styles.interest} aria-labelledby="explore-more">
    <SectionHeader title={labels.interest} id="explore-more" />
    <div className={styles.interestRows}>
      {sites.length > 0 && <div className={styles.interestRow}>
        <h3><GlobeIcon size={16} aria-hidden="true" />{labels.sites}</h3>
        <ul role="list">
          {sites.map(({ code, name }) => <li key={code}>
            <Link to={directoryPath(locale)} search={{ category: code }} preload={false}>{name}</Link>
          </li>)}
        </ul>
      </div>}
      {games.length > 0 && <div className={styles.interestRow}>
        <h3><GameControllerIcon size={16} aria-hidden="true" />{gamesCopy[locale].home}</h3>
        <ul role="list">
          {games.map(({ code, name }) => <li key={code}>
            <Link to={gamePath('directory', locale)} search={{ tag: code }} preload={false}>{name}</Link>
          </li>)}
        </ul>
      </div>}
    </div>
  </section>
}
