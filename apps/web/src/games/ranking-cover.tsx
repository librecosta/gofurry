import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { entityPath } from '../catalog/public-path'
import type { Locale } from '../locale-path'
import { MediaFrame } from '../main/ui/media-frame'
import { displayCopy, mediaURL, type GameCardSummary } from './data'
import styles from './steam-rankings.module.scss'

export function RankingCover({ cover }: Pick<GameCardSummary, 'cover'>) {
  return <MediaFrame ratio="game" src={mediaURL(cover?.thumbnail_url) ?? mediaURL(cover?.full_url)}
    alt="" loading="lazy" className={styles.cover} emptyLabel="" errorLabel="" />
}

export function RankingItem({ game, locale, children, value }: {
  game: Pick<GameCardSummary, 'public_id' | 'slug' | 'localizations' | 'cover'>
  locale: Locale
  children?: ReactNode
  value?: string
}) {
  const copy = displayCopy(game, locale)
  const title = <strong lang={copy?.locale} title={copy?.name}>{copy?.name ?? game.public_id}</strong>
  return <li>
    <Link className={styles.item} to={entityPath('games', game.public_id, game.slug, locale)} preload={false}>
      <RankingCover cover={game.cover} />
      {value === undefined ? <>{title}{children}</> : <>
        <span>{title}{children}</span>
        <strong>{value}</strong>
      </>}
    </Link>
  </li>
}
