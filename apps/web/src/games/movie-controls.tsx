import { useEffect, useState, type CSSProperties, type RefObject } from 'react'
import { PlayIcon } from '@phosphor-icons/react/dist/ssr/Play'
import { PauseIcon } from '@phosphor-icons/react/dist/ssr/Pause'
import { SpeakerHighIcon } from '@phosphor-icons/react/dist/ssr/SpeakerHigh'
import { SpeakerSlashIcon } from '@phosphor-icons/react/dist/ssr/SpeakerSlash'
import { ArrowsOutIcon } from '@phosphor-icons/react/dist/ssr/ArrowsOut'
import { ArrowsInIcon } from '@phosphor-icons/react/dist/ssr/ArrowsIn'
import { GearSixIcon } from '@phosphor-icons/react/dist/ssr/GearSix'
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
    enter: 'Enter fullscreen', exit: 'Exit fullscreen', failed: 'Playback was interrupted. Try again.' },
  zh: { play: '播放', pause: '暂停', mute: '静音', unmute: '取消静音', volume: '音量', seek: '视频播放进度',
    speed: '播放速度', theater: '进入影院模式', leave: '退出影院模式',
    enter: '进入全屏', exit: '退出全屏', failed: '播放中断，请重试。' },
}

export type Cinema = { active: boolean; toggle: () => void }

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
  const [fullscreen, setFullscreen] = useState(false)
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
      setFullscreen(document.fullscreenElement === host)
    }
    sync()
    for (const event of ['play', 'pause', 'ended', 'durationchange', 'ratechange', 'volumechange', 'emptied']) {
      el.addEventListener(event, sync, options)
    }
    for (const event of ['progress', 'canplay', 'seeked']) el.addEventListener(event, readBuffer, options)
    el.addEventListener('timeupdate', () => { setTime(el.currentTime); readBuffer() }, options)
    el.addEventListener('playing', () => { reveal(); setFailed(false) }, options)
    el.addEventListener('error', () => { if (el.error) setFailed(true) }, options)
    document.addEventListener('fullscreenchange', sync, options)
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

  async function expand() {
    const el = video.current! as HTMLVideoElement & { webkitEnterFullscreen?: () => void }
    try {
      if (fullscreen) await document.exitFullscreen()
      else if (document.fullscreenEnabled) await el.parentElement!.requestFullscreen()
      else el.webkitEnterFullscreen?.()
    } catch { setFailed(true) }
  }

  const theater = cinema?.active ? m.leave : m.theater
  const play = playing ? m.pause : m.play
  return <div className={styles.controls} data-idle={playing && idle || undefined}>
    <div className={styles.screen} aria-hidden="true" onClick={toggle}>
      {!playing && <PlayIcon size={28} weight="fill" />}
    </div>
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
      <label className={styles.settings} data-hint={m.speed + ' · ' + speed + '×'}>
        <GearSixIcon aria-hidden="true" weight="fill" />
        <select aria-label={m.speed} value={speed} onChange={event => { video.current!.playbackRate = Number(event.target.value) }}>
          {[.5, .75, 1, 1.25, 1.5, 2].map(value => <option key={value} value={value}>{value}×</option>)}
        </select>
      </label>
      {cinema && !fullscreen && <button type="button" aria-label={theater} aria-pressed={cinema.active} onClick={cinema.toggle}>
        <RectangleIcon weight="bold" />
      </button>}
      {typeof document !== 'undefined' && (document.fullscreenEnabled || 'webkitEnterFullscreen' in HTMLVideoElement.prototype) &&
        <button type="button" aria-label={fullscreen ? m.exit : m.enter} onClick={expand}>
          {fullscreen ? <ArrowsInIcon /> : <ArrowsOutIcon />}
        </button>}
    </div>
  </div>
}
