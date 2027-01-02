import { useLayoutEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { PlayIcon } from '@phosphor-icons/react/dist/ssr/Play'
import { PauseIcon } from '@phosphor-icons/react/dist/ssr/Pause'
import type { Locale } from '../locale-path'
import { MovieControls } from '../main/ui/media-controls'
import { SeekFrame } from './seek-frame'
import { profileCopy } from './profile-copy'
import styles from './profile.module.scss'

type Player = { host: HTMLElement; current: HTMLVideoElement }

function DemoControl({ video, locale }: { video: HTMLVideoElement; locale: Locale }) {
  const [paused, setPaused] = useState(video.paused)
  const [failed, setFailed] = useState(false)

  useLayoutEffect(() => {
    const sync = () => setPaused(video.paused)
    const error = () => setFailed(true)
    video.addEventListener('play', sync)
    video.addEventListener('pause', sync)
    video.addEventListener('error', error)
    sync()
    return () => {
      video.removeEventListener('play', sync)
      video.removeEventListener('pause', sync)
      video.removeEventListener('error', error)
    }
  }, [video])

  if (failed) return <span className={styles.movieStatus} role="status">{profileCopy[locale].mediaFailed}</span>
  return <button className={styles.demoControl} type="button"
    aria-label={paused ? (locale === 'zh' ? '播放演示' : 'Play demo') : (locale === 'zh' ? '暂停演示' : 'Pause demo')}
    onClick={() => {
      if (video.paused) {
        delete video.dataset.userPaused
        void video.play().catch(() => setFailed(true))
      } else {
        video.dataset.userPaused = ''
        video.pause()
      }
    }}>
    {paused ? <PlayIcon weight="fill" /> : <PauseIcon weight="fill" />}
  </button>
}

function isDemo(video: HTMLVideoElement) {
  return video.loop && video.defaultMuted
}

// Leave sanitized sources, posters and preload hints on their original elements.
export function IntroductionMedia({ body, locale }: { body: RefObject<HTMLDivElement | null>; locale: Locale }) {
  const [players, setPlayers] = useState<Player[]>([])
  useLayoutEffect(() => {
    const root = body.current!
    for (const block of root.querySelectorAll<HTMLElement>('p,h3,h4')) {
      if (block.textContent.trim()) continue
      if (block.querySelector('img,video,picture')) block.dataset.mediaOnly = ''
      else if (!block.querySelector('hr')) block.hidden = true
    }
    const videos = Array.from(root.querySelectorAll('video'))
    if (!videos.length) return
    const entries = videos.map(video => {
      const host = document.createElement('span')
      host.className = styles.inlineMovie
      if (video.width) host.style.width = video.width + 'px'
      video.before(host)
      host.append(video)
      video.controls = false
      if (isDemo(video)) video.muted = true
      return { host, current: video }
    })
    setPlayers(entries)

    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const visible = new Set<HTMLVideoElement>()
    const article = root.closest('article') ?? root
    const update = () => {
      for (const video of videos) {
        if (isDemo(video) && (!visible.has(video) || document.hidden)) video.pause()
      }
      if (document.hidden || reduce.matches || Array.from(article.querySelectorAll('video')).some(v => !v.paused)) return
      const next = Array.from(visible).find(v => !v.hasAttribute('data-user-paused') && !v.error)
      if (next) void next.play().catch(() => { /* Manual playback remains available. */ })
    }
    const observer = new IntersectionObserver(changes => {
      for (const entry of changes) {
        const video = entry.target as HTMLVideoElement
        if (entry.intersectionRatio >= .45) visible.add(video)
        else visible.delete(video)
      }
      update()
    }, { threshold: .45 })
    const preference = () => {
      if (reduce.matches) visible.forEach(video => video.pause())
      else update()
    }
    videos.filter(isDemo).forEach(video => observer.observe(video))
    reduce.addEventListener('change', preference)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      reduce.removeEventListener('change', preference)
      document.removeEventListener('visibilitychange', update)
      for (const { host, current } of entries) {
        current.pause()
        current.controls = true
        host.replaceWith(current)
      }
    }
  }, [body])

  return players.map((player, i) => createPortal(isDemo(player.current)
    ? <DemoControl video={player.current} locale={locale} />
    : <MovieControls video={player} locale={locale}
      preview={(source, seconds) => <SeekFrame source={source} seconds={seconds} />} />, player.host, String(i)))
}
