import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { PlayIcon } from '@phosphor-icons/react/dist/ssr/Play'
import { PauseIcon } from '@phosphor-icons/react/dist/ssr/Pause'
import { SpeakerHighIcon } from '@phosphor-icons/react/dist/ssr/SpeakerHigh'
import { SpeakerSlashIcon } from '@phosphor-icons/react/dist/ssr/SpeakerSlash'
import { ArrowsOutIcon } from '@phosphor-icons/react/dist/ssr/ArrowsOut'
import { ArrowsInIcon } from '@phosphor-icons/react/dist/ssr/ArrowsIn'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { GearSixIcon } from '@phosphor-icons/react/dist/ssr/GearSix'
import { CornersOutIcon } from '@phosphor-icons/react/dist/ssr/CornersOut'
import { CornersInIcon } from '@phosphor-icons/react/dist/ssr/CornersIn'
import { RectangleIcon } from '@phosphor-icons/react/dist/ssr/Rectangle'
import { SeekFrame } from './seek-frame'
import type { PublicGameMovie } from './profile-data'
import type { Locale } from '../locale-path'
import styles from './movie-controls.module.scss'

function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return minutes + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

const labels = {
  en: { play: 'Play', pause: 'Pause', mute: 'Mute', unmute: 'Unmute', volume: 'Volume', seek: 'Video position',
    speed: 'Playback speed', theater: 'Enter theater mode', leave: 'Exit theater mode',
    web: 'Enter web fullscreen', leaveWeb: 'Exit web fullscreen',
    enter: 'Enter fullscreen', exit: 'Exit fullscreen', failed: 'Playback was interrupted. Try again.' },
  zh: { play: '播放', pause: '暂停', mute: '静音', unmute: '取消静音', volume: '音量', seek: '视频播放进度',
    speed: '播放速度', theater: '进入影院模式', leave: '退出影院模式',
    web: '进入网页全屏', leaveWeb: '退出网页全屏',
    enter: '进入全屏', exit: '退出全屏', failed: '播放中断，请重试。' },
}

export type Cinema = {
  stage: RefObject<HTMLDivElement | null>
  active?: boolean; toggle?: () => void
  web: boolean; toggleWeb: () => void
}

function ModeButtons({ locale, cinema, video, fallback }: {
  locale: Locale; cinema?: Cinema; video?: RefObject<HTMLVideoElement | null>; fallback?: () => void
}) {
  const m = labels[locale]
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  async function expand() {
    const el = video?.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    const target = cinema?.stage.current ?? el?.parentElement
    setFailed(false)
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (document.fullscreenEnabled && target) await target.requestFullscreen()
      else if (el?.webkitEnterFullscreen) el.webkitEnterFullscreen()
      else fallback?.()
    } catch { setFailed(true) }
  }

  async function switchMode(mode: 'theater' | 'web') {
    if (!cinema) return
    if (document.fullscreenElement) {
      try { await document.exitFullscreen() } catch { setFailed(true); return }
      if (mode === 'web' ? cinema.web : cinema.active && !cinema.web) return
    }
    if (mode === 'web') cinema.toggleWeb()
    else cinema.toggle?.()
  }

  const theater = cinema?.active && !cinema.web && !fullscreen
  const web = cinema?.web && !fullscreen
  return <>
    {cinema && <>
      {cinema.toggle && <button type="button" aria-label={theater ? m.leave : m.theater}
        aria-pressed={theater} onClick={() => void switchMode('theater')}>
        <RectangleIcon weight="bold" />
      </button>}
      <button type="button" aria-label={web ? m.leaveWeb : m.web}
        aria-pressed={web} onClick={() => void switchMode('web')}>
        {web ? <CornersInIcon weight="bold" /> : <CornersOutIcon weight="bold" />}
      </button>
    </>}
    {(document.fullscreenEnabled || fallback || (video && 'webkitEnterFullscreen' in HTMLVideoElement.prototype)) &&
      <button type="button" aria-label={fullscreen ? m.exit : m.enter} onClick={expand}>
        {fullscreen ? <ArrowsInIcon /> : <ArrowsOutIcon />}
      </button>}
    {failed && <span role="alert">{locale === 'zh' ? '无法切换全屏' : 'Could not switch fullscreen'}</span>}
  </>
}

export function MediaArrows({ previous, next, step, first, last }: {
  previous: string; next: string; step: (delta: number) => void; first?: boolean; last?: boolean
}) {
  return <div className={styles.mediaArrows}>
    <button type="button" className={styles.previous} data-step="-1" disabled={first}
      aria-label={previous} onClick={() => step(-1)}><CaretLeftIcon weight="bold" /></button>
    <button type="button" className={styles.next} data-step="1" disabled={last}
      aria-label={next} onClick={() => step(1)}><CaretRightIcon weight="bold" /></button>
  </div>
}

export function ImageControls({ locale, cinema, fallback, children }: {
  locale: Locale; cinema: Cinema; fallback?: () => void; children?: React.ReactNode
}) {
  return <div className={styles.controls} data-picture>
    <div className={styles.bar}>
      {children}
      <ModeButtons locale={locale} cinema={cinema} fallback={fallback} />
    </div>
  </div>
}

const speeds = [.5, .75, 1, 1.25, 1.5, 2]

function SpeedMenu({ label, speed, change }: { label: string; speed: number; change: (rate: number) => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      document.removeEventListener('keydown', escape, true)
    }
  }, [open])

  useLayoutEffect(() => {
    if (open) menu.current?.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus({ preventScroll: true })
  }, [open])

  return <div className={styles.settings} ref={root}>
    <button type="button" ref={trigger} aria-label={label} data-hint={label + ' · ' + speed + '×'}
      aria-expanded={open} aria-controls={id} aria-haspopup="menu" onClick={() => setOpen(!open)}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          setOpen(true)
        }
      }}>
      <GearSixIcon aria-hidden="true" weight="fill" />
    </button>
    <div role="menu" aria-label={label} id={id} ref={menu} className={styles.rates} inert={!open} aria-hidden={!open}
      onKeyDown={event => {
        const items = event.currentTarget.querySelectorAll('button')
        const index = Array.from(items).indexOf(event.target as HTMLButtonElement)
        const keys: Record<string, number> = { Home: 0, End: items.length - 1, ArrowUp: index - 1, ArrowDown: index + 1 }
        if (!Object.hasOwn(keys, event.key)) return
        event.preventDefault()
        items[(keys[event.key] + items.length) % items.length].focus()
      }}>
      {speeds.map(rate => <button type="button" key={rate} role="menuitemradio" aria-checked={speed === rate} tabIndex={-1}
        onClick={() => { change(rate); close() }}>
        {rate}×{speed === rate && <CheckIcon aria-hidden="true" weight="bold" />}
      </button>)}
    </div>
  </div>
}

export function MovieControls({ video, locale, cinema, movie }: {
  video: RefObject<HTMLVideoElement | null>; locale: Locale; cinema?: Cinema; movie?: PublicGameMovie
}) {
  const m = labels[locale]
  const [hover, setHover] = useState<number>()
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [failed, setFailed] = useState(false)
  const [buffer, setBuffer] = useState<{ left: string; width: string }[]>([])
  const [idle, setIdle] = useState(false)

  useEffect(() => {
    const el = video.current!
    const host = el.parentElement!
    const controller = new AbortController()
    const options = { signal: controller.signal }
    let timer: ReturnType<typeof setTimeout>
    function reveal() {
      clearTimeout(timer)
      setIdle(false)
      if (!el.paused) timer = setTimeout(() => setIdle(true), 2600)
    }
    function readBuffer() {
      const ranges = el.buffered
      const length = el.duration
      if (!Number.isFinite(length) || !length) { setBuffer([]); return }
      setBuffer(Array.from({ length: ranges.length }, (_, i) => ({
        left: 100 * ranges.start(i) / length + '%',
        width: 100 * (ranges.end(i) - ranges.start(i)) / length + '%',
      })))
    }
    function sync() {
      readBuffer()
      setPlaying(!el.paused && !el.ended)
      setDuration(Number.isFinite(el.duration) ? el.duration : 0)
      setTime(el.currentTime)
      setVolume(el.volume)
      setMuted(el.muted || !el.volume)
      setSpeed(el.playbackRate)
    }
    sync()
    for (const event of ['play', 'pause', 'ended', 'durationchange', 'ratechange', 'volumechange', 'emptied']) {
      el.addEventListener(event, sync, options)
    }
    for (const event of ['progress', 'canplay', 'seeked']) el.addEventListener(event, readBuffer, options)
    el.addEventListener('timeupdate', () => { setTime(el.currentTime); readBuffer() }, options)
    el.addEventListener('playing', () => { reveal(); setFailed(false) }, options)
    el.addEventListener('error', () => { if (el.error) setFailed(true) }, options)
    host.addEventListener('pointermove', reveal, options)
    host.addEventListener('pointerdown', reveal, options)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [video])

  async function toggle() {
    const el = video.current!
    setFailed(false)
    if (!el.paused) { el.pause(); return }
    try { await el.play() } catch (error) {
      if (el.isConnected && !(error instanceof DOMException && error.name === 'AbortError')) setFailed(true)
    }
  }

  const play = playing ? m.pause : m.play
  return <div className={styles.controls} data-idle={playing && idle || undefined}>
    <div className={styles.screen} aria-hidden="true" onClick={toggle} />
    {failed && <span role="alert">{m.failed}</span>}
    <div className={styles.bar}>
      <div className={styles.seek} onPointerLeave={() => setHover(undefined)}>
        <div className={styles.track} aria-hidden="true">
          {buffer.map((range, index) => <span key={index} style={range} />)}
          <strong style={{ width: (duration ? 100 * time / duration : 0) + '%' }} />
        </div>
        <input type="range" aria-label={m.seek} aria-valuetext={clock(time) + ' / ' + clock(duration)}
          onPointerMove={event => {
            if (!duration || event.pointerType === 'touch') return
            const box = event.currentTarget.getBoundingClientRect()
            setHover(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)))
          }}
          min={0} max={duration} step={0.1} value={time} disabled={!duration}
          onChange={event => { video.current!.currentTime = event.target.valueAsNumber; setTime(event.target.valueAsNumber) }} />
        {hover !== undefined && duration > 0 && video.current && <div className={styles.preview} aria-hidden="true" style={{ '--point': hover * 100 + '%' } as CSSProperties}>
          <SeekFrame source={video.current} movie={movie} seconds={duration * hover} />
          <small>{clock(duration * hover)}</small>
        </div>}
      </div>
      <button type="button" aria-label={play} onClick={toggle}>
        {playing ? <PauseIcon weight="fill" /> : <PlayIcon weight="fill" />}
      </button>
      <div className={styles.volume}>
        <button type="button" aria-label={muted ? m.unmute : m.mute} onClick={event => {
          event.currentTarget.focus({ preventScroll: true })
          const el = video.current!
          if (!el.volume) el.volume = .5
          el.muted = !muted
        }}>{muted ? <SpeakerSlashIcon /> : <SpeakerHighIcon />}</button>
        <input type="range" aria-label={m.volume} min={0} max={1} step={.01} value={muted ? 0 : volume}
          style={{ '--level': (muted ? 0 : volume * 100) + '%' } as CSSProperties}
          onChange={event => {
            const el = video.current!
            el.volume = event.target.valueAsNumber
            el.muted = !el.volume
          }} />
      </div>
      <span className={styles.clock}>{clock(time)} / {clock(duration)}</span>
      <SpeedMenu label={m.speed} speed={speed} change={rate => { video.current!.playbackRate = rate }} />
      <ModeButtons locale={locale} cinema={cinema} video={video} />
    </div>
  </div>
}
