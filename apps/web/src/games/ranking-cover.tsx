import { MediaFrame } from '../main/ui/media-frame'
import { mediaURL, type GameCardSummary } from './data'
import styles from './steam-rankings.module.scss'

export function RankingCover({ cover }: Pick<GameCardSummary, 'cover'>) {
  return <MediaFrame ratio="game" src={mediaURL(cover?.thumbnail_url) ?? mediaURL(cover?.full_url)}
    alt="" loading="lazy" className={styles.cover} emptyLabel="" errorLabel="" />
}
