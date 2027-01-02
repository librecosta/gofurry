import { useEffect, useRef } from 'react'
import type { PublicGameMovie } from './profile-data'
import { movieStream } from './movie-stream'

// A paused, detached decoder is only needed while inspecting the timeline.
// Never seek the playing element, and don't show an old frame under a new time.
export function SeekFrame({ source, movie, seconds }: {
  source: HTMLVideoElement; movie?: PublicGameMovie; seconds: number
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const decoder = useRef<HTMLVideoElement>(null)
  const target = useRef(seconds)

  useEffect(() => {
    const frame = canvas.current!
    const clip = document.createElement('video')
    clip.muted = true
    clip.playsInline = true
    clip.preload = 'auto'
    if (source.crossOrigin) clip.crossOrigin = source.crossOrigin
    decoder.current = clip
    let stream: import('hls.js').default | undefined

    let lastFrame: number | undefined
    const draw = () => {
      if (lastFrame !== undefined && Math.abs(target.current - lastFrame) > .25) return
      if (clip.seeking || clip.readyState < 2 || Math.abs(target.current - clip.currentTime) > .25) return
      const context = frame.getContext('2d')
      if (!context || !clip.videoWidth) return
      const scale = Math.min(frame.width / clip.videoWidth, frame.height / clip.videoHeight)
      const w = clip.videoWidth * scale
      const h = clip.videoHeight * scale
      context.clearRect(0, 0, frame.width, frame.height)
      context.drawImage(clip, (frame.width - w) / 2, (frame.height - h) / 2, w, h)
      frame.hidden = false
    }
    clip.onloadedmetadata = () => { clip.currentTime = target.current }
    // A seek may finish before the compositor replaces the previous frame.
    let callback: number | undefined
    if (typeof clip.requestVideoFrameCallback === 'function') {
      lastFrame = -1
      const presented: VideoFrameRequestCallback = (_, frame) => {
        lastFrame = frame.mediaTime
        draw()
        callback = clip.requestVideoFrameCallback(presented)
      }
      callback = clip.requestVideoFrameCallback(presented)
    }
    clip.onseeked = clip.onloadeddata = draw
    const timer = setTimeout(async () => {
      if (!source.currentSrc.startsWith('blob:')) {
        clip.src = source.currentSrc
        return
      }
      const url = movie?.sources.hls_h264
      if (!movie || !url) return
      try {
        const module = await import('hls.js/light')
        if (decoder.current !== clip) return
        stream = movieStream(module, movie, url, target.current)
        stream.on(module.default.Events.ERROR, (_, error) => { if (error.fatal) stream?.destroy() })
        stream.loadSource(url)
        stream.attachMedia(clip)
      } catch { /* Keep the timestamp if preview decoding is unavailable. */ }
    }, 160)
    return () => {
      clearTimeout(timer)
      if (callback !== undefined) clip.cancelVideoFrameCallback(callback)
      decoder.current = null
      clip.onloadedmetadata = clip.onseeked = clip.onloadeddata = null
      stream?.destroy()
      clip.removeAttribute('src')
      clip.load()
    }
  }, [source, movie])

  useEffect(() => {
    const clip = decoder.current!
    target.current = Math.min(seconds, source.duration - .01)
    if (Math.abs(target.current - clip.currentTime) > .25) canvas.current!.hidden = true
    const timer = setTimeout(() => {
      if (clip.readyState && !clip.error) clip.currentTime = target.current
    }, 85)
    return () => clearTimeout(timer)
  }, [seconds, source])

  return <canvas ref={canvas} hidden width={320} height={180} />
}
