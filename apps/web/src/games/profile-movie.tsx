import { useEffect, useRef, useState } from 'react'
import { useHydrated } from '@tanstack/react-router'
import { Button } from '../main/ui/actions'
import { BrandLoader } from '../main/ui/feedback'
import { ImageControls, MovieControls, type Cinema } from '../main/ui/media-controls'
import { SeekFrame } from './seek-frame'
import type { Locale } from '../locale-path'
import { profileCopy } from './profile-copy'
import type { PublicGameMovie, SteamMovieSources } from './profile-data'
import { movieStream } from './movie-stream'
import { editorialMovieID } from './published-media'
import styles from './profile.module.scss'

const files = [
  ['mp4_max', 'video/mp4'], ['mp4_480', 'video/mp4'],
  ['webm_max', 'video/webm'], ['webm_480', 'video/webm'],
] as const satisfies readonly (readonly [keyof SteamMovieSources, string])[]
const hlsMime = 'application/vnd.apple.mpegurl'

type Failure = 'videoNetwork' | 'videoDecode' | 'videoUnsupported' | 'videoManifest'
type State = 'loading' | 'ready' | Failure | 'videoDash' | 'videoNoSource'

export function PublishedMoviePlayer({ movie, label, locale, cinema }: {
  movie: PublicGameMovie; label: string; locale: Locale; cinema: Cinema
}) {
  const hydrated = useHydrated()
  const video = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<State>('loading')
  const [retry, setRetry] = useState(0)
  const m = profileCopy[locale]

  useEffect(() => {
    const element = video.current!
    const options = files.flatMap(([key, mime]) => {
      const url = movie.sources[key]
      return url && element.canPlayType(mime) ? [{ url, mode: 'file' as const }] : []
    })
    const hls = movie.sources.hls_h264
    const playback: { url: string; mode: 'file' | 'native-hls' | 'mse' }[] = [...options]
    if (hls) {
      if (element.canPlayType(hlsMime)) playback.push({ url: hls, mode: 'native-hls' })
      playback.push({ url: hls, mode: 'mse' })
    }
    const onlyDash = !files.some(([key]) => movie.sources[key]) && !hls && (movie.sources.dash_av1 || movie.sources.dash_h264)
    const hasSources = Object.keys(movie.sources).length > 0

    let disposed = false
    let player: import('hls.js').default | undefined
    let generation = 0
    let timeout: ReturnType<typeof setTimeout> | undefined
    function clearTimer() { clearTimeout(timeout) }
    function release() {
      clearTimer()
      element.onerror = element.oncanplay = element.onwaiting = element.onplaying = element.onpause = null
      element.onloadedmetadata = element.onseeking = element.onseeked = element.onplay = null
      element.pause()
      player?.destroy()
      player = undefined
      if (element.hasAttribute('src')) {
        element.removeAttribute('src')
        element.load()
      }
    }

    async function attempt(index: number, previous?: Failure) {
      const current = ++generation
      release()
      const option = playback[index]
      if (!option) {
        setStatus(previous ?? (onlyDash ? 'videoDash' : hasSources ? 'videoUnsupported' : 'videoNoSource'))
        return
      }
      const active = () => !disposed && current === generation
      const advance = (failure: Failure) => queueMicrotask(() => {
        if (active()) void attempt(index + 1, failure === 'videoUnsupported' ? previous ?? failure : failure)
      })
      function watch(failure: Failure) {
        clearTimer()
        timeout = setTimeout(() => advance(failure), 14000)
      }

      setStatus('loading')
      watch(option.mode === 'file' ? 'videoNetwork' : 'videoManifest')
      function ready() {
        if (!active()) return
        clearTimer()
        setStatus('ready')
      }
      function buffering() {
        if (!active() || element.paused || element.seeking || element.ended) return
        setStatus('loading')
        watch('videoNetwork')
      }
      // With metadata preloading the paused poster can be ready long before canplay.
      element.onloadedmetadata = () => { if (element.paused) ready() }
      element.oncanplay = element.onplaying = element.onpause = element.onseeking = ready
      element.onwaiting = buffering
      element.onplay = element.onseeked = () => {
        if (element.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) buffering()
        else ready()
      }
      element.onerror = () => advance(element.error?.code === 3 ? 'videoDecode' :
        option.mode === 'native-hls' ? 'videoManifest' : 'videoNetwork')

      if (option.mode !== 'mse') {
        element.src = option.url
        return
      }
      try {
        const module = await import('hls.js/light')
        const Hls = module.default
        if (!active()) return
        if (!Hls.isSupported()) { advance('videoUnsupported'); return }
        const instance = movieStream(module, movie, option.url)
        player = instance
        instance.on(Hls.Events.MEDIA_ATTACHED, () => { if (active()) instance.loadSource(option.url) })
        instance.on(Hls.Events.ERROR, (_, error) => {
          if (!error.fatal) return
          advance(error.type === Hls.ErrorTypes.MEDIA_ERROR ? 'videoDecode' :
            /manifest|level|audioTrack/i.test(error.details) ? 'videoManifest' : 'videoNetwork')
        })
        instance.attachMedia(element)
      } catch {
        advance('videoUnsupported')
      }
    }

    void attempt(0)
    return () => { disposed = true; release() }
  }, [movie, retry])

  const failed = status !== 'ready' && status !== 'loading'
  return <div className={styles.movie}>
    <video ref={video} aria-label={label} playsInline preload="metadata" crossOrigin={editorialMovieID(movie.movie_id) ? undefined : 'anonymous'}
      poster={movie.thumbnail_url} hidden={failed} />
    {!failed && hydrated && <MovieControls video={video} locale={locale} cinema={cinema}
      preview={(source, seconds) => <SeekFrame source={source} movie={movie} seconds={seconds} />} />}
    {failed && hydrated && <ImageControls locale={locale} cinema={cinema} />}
    {failed && movie.thumbnail_url && <img src={movie.thumbnail_url} alt={label}
      decoding="async" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true }} />}
    {status === 'loading' && <BrandLoader label={m.loading} className={styles.mediaLoader} />}
    {failed && <div className={styles.mediaFailed}>
      <span role="status">{m[status]}</span>
      {status !== 'videoDash' && status !== 'videoNoSource' && status !== 'videoUnsupported' &&
        <Button type="button" variant="secondary" size="compact" onClick={() => setRetry(value => value + 1)}>{m.retry}</Button>}
    </div>}
  </div>
}
