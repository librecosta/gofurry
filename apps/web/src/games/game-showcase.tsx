import { sponsoredRel } from '../external-links'
import { useEffect, useState } from 'react'
import { createLink } from '@tanstack/react-router'
import { useReducedMotion } from 'motion/react'
import { adClick, useAdExposure, type Delivery } from '../advertising/delivery'
import { entityPath } from '../catalog/public-path'
import type { Locale } from '../locale-path'
import { ButtonLink } from '../main/ui/actions'
import { LiquidCarousel } from '../main/ui/banner-carousel'
import { MediaFrame } from '../main/ui/media-frame'
import { displayCopy, mediaURL, type Game } from './data'
import { GameCardValue, GameGenres } from './game-card'
import styles from './game-showcase.module.scss'

export type ShowcaseSlide = {
  position: number
  source: 'manual' | 'upcoming' | 'released' | 'growth' | 'sponsored'
  game?: Game
  advertising?: Delivery
}

const copy = {
  en: { showcase: 'Game Showcase', view: 'View game', learn: 'Learn more', manual: 'Editor’s pick',
    upcoming: 'Coming soon', released: 'Recently released', growth: 'Rising on Steam', sponsored: 'Sponsored' },
  zh: { showcase: '游戏推荐', view: '查看游戏', learn: '了解更多', manual: '编辑推荐',
    upcoming: '即将发行', released: '最近发行', growth: '玩家增长', sponsored: '赞助推广' },
}

const GameLink = createLink(ButtonLink)

export function GameShowcase({ items, locale, preview = false }: {
  items: readonly ShowcaseSlide[]; locale: Locale; preview?: boolean
}) {
  const labels = copy[locale]
  const reduced = useReducedMotion()
  const [still, setStill] = useState(false)
  useEffect(() => { setStill(Boolean(reduced)) }, [reduced])
  const entries = items.map(item => {
    const game = item.game ?? item.advertising?.game
    const ad = item.advertising
    const name = game && displayCopy(game, locale)
    return { ...item, game, name, title: ad?.title || name?.name || '' }
  })
  return <LiquidCarousel className={styles.showcase} locale={locale} label={labels.showcase} duration={8} allowCanvasFallback
    slides={entries.map((item, index) => ({
      key: item.position + ':' + (item.advertising?.creative_id ?? item.game?.public_id),
      label: item.title,
      render: (active, moving) => <ShowcaseArtwork item={item} still={still} eager={index === 0}
        countExposure={active && !moving && !preview} />,
    }))}
    overlay={index => {
      const item = entries[index]
      const { game, name, advertising: ad } = item
      const href = game && entityPath('games', game.public_id, game.slug, locale)
      const title = ad?.title ? locale : name?.locale
      const summary = ad?.summary || name?.summary
      const click = (event: { button: number }) => { if (!preview) adClick(ad, event.button) }
      return <div className={styles.overlay}>
        <div className={styles.content}>
          <span className={styles.source}>{labels[item.source]}</span>
          <h2 lang={title}>{item.title}</h2>
          {game && <GameGenres game={game} plain />}
          {summary && <p lang={ad?.summary ? locale : name?.locale}>{summary}</p>}
          <div className={styles.actions}>
            {ad?.target ? <ButtonLink className={styles.cta} href={ad.target} rel={sponsoredRel} size="compact"
              onClick={click} onAuxClick={click}>{game ? labels.view : labels.learn}</ButtonLink>
              : href && <GameLink className={styles.cta} to={href} rel={ad ? sponsoredRel : undefined} size="compact" preload={false} onClick={click} onAuxClick={click}>{labels.view}</GameLink>}
            {game && <GameCardValue game={game} locale={locale} presentation={game.release_state === 'upcoming'
              ? 'upcoming' : game.release_state === 'released' && !game.price_summary?.amounts && !game.free_distribution ? 'released' : undefined} />}
          </div>
        </div>
      </div>
    }} />
}

function ShowcaseArtwork({ item, still, eager, countExposure }: {
  item: ShowcaseSlide; still: boolean; eager: boolean; countExposure: boolean
}) {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const [loaded, setLoaded] = useState<string>()
  const { game, advertising: ad } = item
  const gameArt = mediaURL(game?.background?.full_url) ?? mediaURL(game?.background?.thumbnail_url)
    ?? mediaURL(game?.cover?.full_url) ?? mediaURL(game?.cover?.thumbnail_url)
  const src = (still && ad?.still) || ad?.image || gameArt
  useAdExposure(ad, element, countExposure && Boolean(src && loaded === src))
  return <div ref={setElement} className={styles.artwork}>
    <MediaFrame ratio="game" alt="" src={src} fallbackSrc={gameArt} preferCanvasAccess loading="eager"
      fetchPriority={eager ? 'high' : 'low'} onImageReady={setLoaded} />
  </div>
}
