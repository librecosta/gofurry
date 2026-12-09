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
import type { Locale, Region } from '../locale-path'
import { displayCopy, mediaURL, stores, type Game, type GameCardSummary } from './data'
import { genrePalette } from './genre-palette'
import { money, utcDate } from './profile-data'
import { text } from './messages'
import styles from './game-card.module.scss'

type Presentation = 'released' | 'added' | 'free' | 'offer' | 'trending' | 'upcoming' | 'updated'
type CardGame = Pick<GameCardSummary, 'public_id' | 'slug' | 'localizations'> & Partial<Game>
type CardProps = {
  game: CardGame
  locale: Locale
  region: Region
  shape?: 'horizontal' | 'row' | 'vertical'
  rowMedia?: 'inset' | 'flush'
  presentation?: Presentation
  rank?: number
  value?: ReactNode
}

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
  return <span className={styles.genres}>{genres.map((genre, i) => <span key={genre.code}>
    {i === 0 && !plain ? <Tag palette={genrePalette(genre.code)}>{genre.name}</Tag> : genre.name}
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

export function GameCard({ game, locale, region, shape = 'horizontal', rowMedia = 'inset', presentation, rank, value }: CardProps) {
  const localized = displayCopy(game, locale)
  const href = entityPath('games', game.public_id, game.slug, locale, region)
  const image = shape === 'vertical' ? game.portrait ?? game.cover : game.cover
  const cover = mediaURL(image?.thumbnail_url) ?? mediaURL(image?.full_url)
  const channels = new Map(game.platforms?.filter(source => !source.delisted && !source.demo).map(source => [source.platform_code,
    source.channel_name || text[locale][source.platform_code as typeof stores[number]] || source.platform_code]))
  const label = locale === 'zh' ? '暂无封面' : 'No cover available'
  const indicator = value === undefined ? <GameCardValue game={game} presentation={presentation} locale={locale} /> : value
  const artwork = <MediaFrame ratio={shape === 'vertical' ? 'portrait' : 'game'} src={cover}
    className={shape === 'row' ? styles.rowMedia : undefined} fallbackSrc={mediaURL(game.cover?.thumbnail_url)}
    alt="" loading="lazy" emptyLabel={label} errorLabel={label} />
  const name = <strong className={styles.gameName} lang={localized?.locale}>{localized?.name ?? game.public_id}</strong>
  if (shape === 'row') return <Link to={href} preload={false} className={styles.row}
    data-row-media={rowMedia} data-ranked={rank !== undefined}>
    {rank !== undefined && <span className={styles.rank}>{rank}</span>}
    {artwork}
    <span className={styles.identity}>{name}<GameGenres game={game} plain /></span>
    <span className={styles.context}>{indicator}</span>
  </Link>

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
