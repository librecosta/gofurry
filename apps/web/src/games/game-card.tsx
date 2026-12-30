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
import { displayCopy, mediaURL, stores, type Game, type GameCardSummary, type GameTimeline } from './data'
import { genrePalette } from './genre-palette'
import { money, utcDate } from './profile-data'
import { text } from './messages'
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
  shape?: 'horizontal' | 'row' | 'vertical' | 'yearbook'
  rowMedia?: 'inset' | 'flush'
  rowMetadata?: ReactNode
  presentation?: Presentation
  rank?: number
  value?: ReactNode
})

const platformIcons = { windows: WindowsLogoIcon, macos: AppleLogoIcon, linux: LinuxLogoIcon,
  android: AndroidLogoIcon, ios: AppleLogoIcon, web: GlobeIcon }

export function GamePlatforms({ systems, locale }: { systems?: Game['systems']; locale: Locale }) {
  return <span className={styles.runtime}>{systems?.map(system => {
    const Icon = platformIcons[system as keyof typeof platformIcons] ?? GameControllerIcon
    return <Icon key={system} size={15} role="img" aria-label={text[locale][system]} />
  })}</span>
}

export function GameGenres({ game, plain = false }: { game: CardGame; plain?: boolean }) {
  const genres = (game.genres ?? []).flatMap(code => game.editorial_tags?.find(tag => tag.code === code) ?? [])
  if (!genres.length) return null
  return <span className={styles.genres}>{genres.map(genre => <span key={genre.code}>
    {plain ? genre.name : <Tag palette={genrePalette(genre.code)}>{genre.name}</Tag>}
  </span>)}</span>
}

export function GamePrice({ amount, locale, discount = false, showOriginal = true }: {
  amount: NonNullable<NonNullable<Game['price_summary']>['amounts']>; locale: Locale; discount?: boolean; showOriginal?: boolean
}) {
  return <span className={styles.price}>
    {discount && amount.discount_percent > 0 && amount.initial > amount.final && <>
      <span className={styles.discount}>−{amount.discount_percent}%</span>
      {showOriginal && <del>{money(amount.initial, amount.currency, locale, 'symbol')}</del>}
    </>}
    <strong>{money(amount.final, amount.currency, locale, 'symbol')}</strong>
  </span>
}

export function GameCardValue({ game, presentation, locale }: { game: CardGame; presentation?: Presentation; locale: Locale }) {
  const copy = text[locale]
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
  return amount && <GamePrice amount={amount} locale={locale} discount />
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
  if (!date) return <span className={styles.timelineDate}>{copy[timeline.phase]}</span>
  const label = formatTimelineDate(date.window_start, locale, date.precision)
  const dateTime = date.window_start.slice(0, date.precision === 'year' ? 4 : date.precision === 'month' ? 7 : 10)
  const notes = [
    timeline.phase === 'upcoming_overdue' && copy.upcoming_overdue,
    date.source === 'early_access' && copy.early_access,
    date.inferred && copy.inferred,
  ].filter(Boolean).join(' · ')
  return <span className={styles.timelineDate}>
    {date.precision === 'quarter' ? <span>{label}</span> : <time dateTime={dateTime}>{label}</time>}
    {notes && <span className={styles.timelineNote}>{notes}</span>}
  </span>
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
  const name = <strong className={styles.gameName} lang={localized?.locale}>{localized?.name ?? game.public_id}</strong>
  if (props.shape === 'timeline') return <Link to={href} preload={false} className={styles.card} data-shape="timeline">
    {artwork}
    <span className={styles.timelineMetadata}>
      <TimelineDate timeline={props.game.timeline} locale={locale} />
      <GameGenres game={game} />
    </span>
    {name}
    {localized?.summary && <span className={styles.timelineSummary} lang={localized.locale}>{localized.summary}</span>}
  </Link>

  const { rowMedia = 'inset', rowMetadata, presentation, rank, value } = props
  const indicator = value === undefined ? <GameCardValue game={game} presentation={presentation} locale={locale} /> : value
  if (shape === 'row') return <Link to={href} preload={false} className={styles.row}
    data-row-media={rowMedia} data-ranked={rank !== undefined}>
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

  const channels = new Map(game.platforms?.filter(source => !source.delisted).map(source => [source.platform_code,
    source.channel_name || text[locale][source.platform_code as typeof stores[number]] || source.platform_code]))
  return <Link to={href} preload={false} className={styles.card} data-shape={shape}>
    {artwork}
    {name}
    <span className={styles.metadata}>
      <GameGenres game={game} />
      {shape === 'horizontal' && <span className={styles.channels}>
      {[...channels].map(([kind, name]) => kind === 'steam' ? <SteamLogoIcon key={kind} size={16} role="img" aria-label={name} />
        : <span key={kind}>{name}</span>)}
      </span>}
    </span>
    {shape === 'horizontal' && <span className={styles.details}>
      <GamePlatforms systems={game.systems} locale={locale} />
      <span className={styles.context}>{indicator}</span>
    </span>}
  </Link>
}
