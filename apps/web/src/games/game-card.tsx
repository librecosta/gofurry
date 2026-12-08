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
import { HeatScore } from '../main/ui/data-display'
import { MediaFrame } from '../main/ui/media-frame'
import type { Locale, Region } from '../locale-path'
import { displayCopy, mediaURL, stores, type Game, type GameCardSummary } from './data'
import { money, utcDate } from './profile-data'
import { text } from './messages'
import styles from './overview.module.scss'

type Presentation = 'released' | 'added' | 'free' | 'offer' | 'trending' | 'upcoming'
type CardGame = GameCardSummary & Partial<Game>
type CardProps = {
  game: CardGame
  locale: Locale
  region: Region
  shape?: 'horizontal' | 'row' | 'vertical'
  presentation?: Presentation
  rank?: number
  value?: ReactNode
}

const platformIcons = { windows: WindowsLogoIcon, macos: AppleLogoIcon, linux: LinuxLogoIcon,
  android: AndroidLogoIcon, ios: AppleLogoIcon, web: GlobeIcon }

export function GameGenres({ game }: { game: CardGame }) {
  const genres = (game.genres ?? []).flatMap(code => game.editorial_tags.find(tag => tag.code === code) ?? [])
  if (!genres.length) return null
  return <span className={styles.genres}>{genres.map((genre, i) => <span key={genre.code} data-primary={i === 0}>
    {genre.name}
  </span>)}</span>
}

export function GameCardValue({ game, presentation, locale }: { game: CardGame; presentation?: Presentation; locale: Locale }) {
  const copy = text[locale]
  if (presentation === 'trending') return <HeatScore value={game.heat_score} locale={locale} />
  if (presentation === 'added' && game.first_published_at) return <time dateTime={game.first_published_at}>{utcDate(game.first_published_at, locale)}</time>
  if (presentation === 'released' || presentation === 'upcoming') {
    const release = game.release
    if (release?.day) return <time dateTime={release.day}>{utcDate(release.day, locale)}</time>
    return release?.text || (presentation === 'upcoming' ? copy.tba : null)
  }
  const quote = game.price_summary
  const amount = quote?.amounts
  if (game.free_distribution && presentation !== 'offer') return <strong className={styles.free}>{copy.free}</strong>
  if (!amount) return null
  return <span className={styles.price}>
    {amount.discount_percent > 0 && amount.initial > amount.final && <>
      <span className={styles.discount}>−{amount.discount_percent}%</span>
      <del>{money(amount.initial, amount.currency, locale)}</del>
    </>}
    <strong>{money(amount.final, amount.currency, locale)}</strong>
  </span>
}

export function GameCard({ game, locale, region, shape = 'horizontal', presentation, rank, value }: CardProps) {
  const localized = displayCopy(game, locale)
  const href = entityPath('games', game.public_id, game.slug, locale, region)
  const image = shape === 'vertical' ? game.portrait ?? game.cover : game.cover
  const cover = mediaURL(image?.thumbnail_url) ?? mediaURL(image?.full_url)
  const channels = new Map(game.platforms?.filter(source => !source.delisted && !source.demo).map(source => [source.platform_code,
    source.channel_name || text[locale][source.platform_code as typeof stores[number]] || source.platform_code]))
  const label = locale === 'zh' ? '暂无封面' : 'No cover available'
  const indicator = value ?? <GameCardValue game={game} presentation={presentation} locale={locale} />

  return <Link to={href} preload={false} className={styles.gameCard} data-shape={shape}>
    {rank !== undefined && <span className={styles.rank}>{rank}</span>}
    <MediaFrame ratio={shape === 'vertical' ? 'portrait' : 'game'} src={cover} alt="" loading="lazy" emptyLabel={label} errorLabel={label} />
    <span className={styles.identity}>
      <strong className={styles.gameName} lang={localized.locale}>{localized.name}</strong>
      <GameGenres game={game} />
    </span>
    {shape === 'horizontal' && <span className={styles.channels}>
      {[...channels].map(([kind, name]) => kind === 'steam' ? <span title={name} key={kind}><SteamLogoIcon size={15} aria-label={name} /></span>
        : <span key={kind}>{name}</span>)}
    </span>}
    {shape === 'horizontal' && game.systems?.length ? <span className={styles.runtime}>
      {game.systems.map(system => {
        const Icon = platformIcons[system as keyof typeof platformIcons] ?? GameControllerIcon
        return <span key={system} title={text[locale][system]}><Icon size={15} aria-label={text[locale][system]} /></span>
      })}
    </span> : null}
    {shape !== 'vertical' && <span className={styles.context}>{indicator}</span>}
  </Link>
}
