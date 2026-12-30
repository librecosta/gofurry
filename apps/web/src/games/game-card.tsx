import { Link } from '@tanstack/react-router'
import { SteamLogoIcon } from '@phosphor-icons/react/dist/ssr/SteamLogo'
import { WindowsLogoIcon } from '@phosphor-icons/react/dist/ssr/WindowsLogo'
import { AppleLogoIcon } from '@phosphor-icons/react/dist/ssr/AppleLogo'
import { LinuxLogoIcon } from '@phosphor-icons/react/dist/ssr/LinuxLogo'
import { AndroidLogoIcon } from '@phosphor-icons/react/dist/ssr/AndroidLogo'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { type ReactNode } from 'react'
import { entityPath } from '../catalog/public-path'
import { HeatScore, Tag } from '../main/ui/data-display'
import { MediaFrame } from '../main/ui/media-frame'
import { formatTimelineDate } from '../main/ui/timeline-date'
import type { Locale } from '../locale-path'
import { displayCopy, mediaURL, stores, type Game, type GameCardSummary, type GameTimeline, systems as systemOrder } from './data'
import { genrePalette } from './genre-palette'
import { money, utcDate } from './profile-data'
import { text } from './messages'
import { priceMarkets, type Country } from './markets'
import { useStoreRegion } from '../preferences'
import styles from './game-card.module.scss'

type Presentation = 'released' | 'added' | 'free' | 'offer' | 'trending' | 'upcoming' | 'updated'
type CardGame = Pick<GameCardSummary, 'public_id' | 'slug' | 'localizations'> & Partial<Game>
type CardProps = {
  locale: Locale
  priority?: boolean
} & ({
  shape: 'timeline'
  game: CardGame & { timeline: GameTimeline }
  presentation?: never
} | {
  game: CardGame
  shape?: 'editorial' | 'horizontal' | 'row' | 'vertical' | 'yearbook'
  rowMetadata?: ReactNode
  presentation?: Presentation
  rank?: number
  value?: ReactNode
})

const platformIcons = { windows: WindowsLogoIcon, macos: AppleLogoIcon, linux: LinuxLogoIcon,
  android: AndroidLogoIcon, ios: AppleLogoIcon, web: GlobeIcon }

export function GamePlatforms({ systems, locale }: { systems?: Game['systems']; locale: Locale }) {
  return <span className={styles.runtime}>{systemOrder.filter(system => systems?.includes(system)).map(system => {
    const Icon = platformIcons[system as keyof typeof platformIcons] ?? GameControllerIcon
    return <Icon key={system} size={15} role="img" alt={text[locale][system]} aria-label={text[locale][system]} />
  })}</span>
}

export function GameGenres({ game, plain = false }: { game: CardGame; plain?: boolean }) {
  const genres = (game.genres ?? []).flatMap(code => game.editorial_tags?.find(tag => tag.code === code) ?? [])
  if (!genres.length) return null
  return <span className={styles.genres}>{genres.map(genre => <span key={genre.code}>
    {plain ? genre.name : <Tag palette={genrePalette(genre.code)}>{genre.name}</Tag>}
  </span>)}</span>
}

export function GamePrice({ amount, locale, fallbackMarket, discount = false, showOriginal = true }: {
  amount: NonNullable<NonNullable<Game['price_summary']>['amounts']>; locale: Locale; fallbackMarket?: Country; discount?: boolean; showOriginal?: boolean
}) {
  return <span className={styles.price}>
    {fallbackMarket && <small>{fallbackMarket.toUpperCase()}</small>}
    {discount && amount.discount_percent > 0 && amount.initial > amount.final && <>
      <span className={styles.discount}>−{amount.discount_percent}%</span>
      {showOriginal && <del>{money(amount.initial, amount.currency, locale, 'symbol')}</del>}
    </>}
    <strong>{money(amount.final, amount.currency, locale, 'symbol')}</strong>
  </span>
}

export function GameCardValue({ game, presentation, locale }: { game: CardGame; presentation?: Presentation; locale: Locale }) {
  const copy = text[locale]
  const store = useStoreRegion()
  if (presentation === 'trending') return <HeatScore value={game.heat_score} locale={locale} />
  if (presentation === 'added' && game.first_published_at) return <time dateTime={game.first_published_at}>{utcDate(game.first_published_at, locale)}</time>
  if (presentation === 'updated' && game.last_update) return <time dateTime={game.last_update}>{utcDate(game.last_update, locale)}</time>
  if (presentation === 'released' || presentation === 'upcoming') {
    const release = game.release
    if (release?.day) return <time dateTime={release.day}>{utcDate(release.day, locale)}</time>
    return release?.text || (presentation === 'upcoming' ? copy.tba : null)
  }
  const quote = game.price_summary
  const amount = quote?.amounts
  if ((game.free_distribution || quote?.state === 'free') && presentation !== 'offer') return <strong className={styles.free}>{copy.free}</strong>
  const fallback = store === 'auto' && quote?.store_country !== priceMarkets(locale, store)[0]
  return amount && <GamePrice amount={amount} locale={locale} discount fallbackMarket={fallback ? quote?.store_country : undefined} />
}

const timelineLabels = {
  en: { released_unknown: 'Released · date unknown', upcoming_tba: 'Release date TBD', unknown: 'Release status unknown',
    upcoming_overdue: 'Release overdue', early_access: 'Early Access', inferred: 'Estimated' },
  zh: { released_unknown: '已发行 · 日期未知', upcoming_tba: '发行日期待定', unknown: '发行状态未知',
    upcoming_overdue: '已过预计发行时间', early_access: '抢先体验', inferred: '推定' },
}

function TimelineDate({ timeline, locale }: { timeline: GameTimeline; locale: Locale }) {
  const copy = timelineLabels[locale]
  const date = timeline.chronology
  if (!date) return <>{copy[timeline.phase]}</>
  const label = formatTimelineDate(date.window_start, locale, date.precision)
  const dateTime = date.window_start.slice(0, date.precision === 'year' ? 4 : date.precision === 'month' ? 7 : 10)
  const notes = [
    timeline.phase === 'upcoming_overdue' && copy.upcoming_overdue,
    date.source === 'early_access' && copy.early_access,
    date.inferred && copy.inferred,
  ].filter(Boolean).join(' · ')
  return <>
    {date.precision === 'quarter' ? <span>{label}</span> : <time dateTime={dateTime}>{label}</time>}
    {notes && <span className={styles.timelineNote}>{notes}</span>}
  </>
}

export function GameCard(props: CardProps) {
  const { game, locale, shape = 'horizontal' } = props
  const localized = displayCopy(game, locale)
  const href = entityPath('games', game.public_id, game.slug, locale)
  const image = shape === 'vertical' ? game.portrait ?? game.cover : game.cover
  const cover = mediaURL(image?.thumbnail_url) ?? mediaURL(image?.full_url)
  const label = locale === 'zh' ? '暂无封面' : 'No cover available'
  const artwork = <MediaFrame ratio={shape === 'vertical' ? 'portrait' : 'game'} src={cover}
    className={shape === 'row' ? styles.rowMedia : undefined} fallbackSrc={mediaURL(game.cover?.thumbnail_url)}
    alt="" loading={props.priority ? 'eager' : 'lazy'} fetchPriority={props.priority ? 'high' : undefined} emptyLabel={label} errorLabel={label} />
  const name = <strong title={localized?.name} className={styles.gameName} lang={localized?.locale}>{localized?.name ?? game.public_id}</strong>
  if (props.shape === 'timeline' || props.shape === 'editorial') {
    const date = props.shape === 'timeline' ? <TimelineDate timeline={props.game.timeline} locale={locale} />
      : game.release && <GameCardValue game={game} presentation={game.release_state === 'upcoming' ? 'upcoming' : 'released'} locale={locale} />
    return <Link to={href} preload={false} className={styles.card} data-shape={shape}>
      {artwork}
      <span className={styles.timelineMetadata}>{name}<span className={styles.timelineDate}>{date}</span></span>
      <GameGenres game={game} />
      {localized?.summary && <span className={styles.timelineSummary} lang={localized.locale}>{localized.summary}</span>}
      {shape === 'editorial' && <span className={styles.edition}>
        <GameIcons game={game} locale={locale} />
        <GameCardValue game={game} locale={locale} />
      </span>}
    </Link>
  }

  const { rowMetadata, presentation, rank, value } = props
  const indicator = value === undefined ? <GameCardValue game={game} presentation={presentation} locale={locale} /> : value
  if (shape === 'row') return <Link to={href} preload={false} className={styles.row}
    data-ranked={rank !== undefined}>
    {rank !== undefined && <span className={styles.rank}>{rank}</span>}
    {artwork}
    <span className={styles.identity}>{name}{rowMetadata ?? <GameGenres game={game} plain />}</span>
    <span className={styles.context}>{indicator}</span>
  </Link>

  if (shape === 'yearbook') return <Link to={href} preload={false} className={styles.card} data-shape={shape}>
    {artwork}
    {name}
    <GameGenres game={game} />
    {indicator && <span className={styles.yearbookDate}>{indicator}</span>}
  </Link>

  return <Link to={href} preload={false} className={styles.card} data-shape={shape}>
    {artwork}
    {shape === 'horizontal' ? <span className={styles.title}>
      <GameIcons game={game} locale={locale} />{name}
    </span> : name}
    <GameGenres game={game} />
    {shape === 'horizontal' && <span className={styles.fact}>{indicator}</span>}
  </Link>
}

function GameIcons({ game, locale }: { game: CardGame; locale: Locale }) {
  const channels = new Map(game.platforms?.filter(source => !source.delisted).map(source => [source.platform_code,
    source.channel_name || text[locale][source.platform_code as typeof stores[number]] || source.platform_code]))
  if (!channels.size && !game.systems?.length) return null
  return <span className={styles.icons}>
    {[...channels].map(([kind, name]) => {
      const Icon = kind === 'steam' ? SteamLogoIcon : kind === 'website' ? GlobeIcon : GameControllerIcon
      return <Icon key={kind} size={15} role="img" alt={name} aria-label={name} />
    })}
    <GamePlatforms systems={game.systems} locale={locale} />
  </span>
}
