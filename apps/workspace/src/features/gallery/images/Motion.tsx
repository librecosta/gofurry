import { useLayoutEffect, useRef } from 'react'
import { PlayIcon } from '@phosphor-icons/react/dist/csr/Play'
import { StopIcon } from '@phosphor-icons/react/dist/csr/Stop'
import { useGalleryPreferences } from '../../../i18n/galleryPreferences'
import type { Picture } from './images'
import type { Locale } from '../../../i18n/preferences'
import styles from './Images.module.scss'

export const motionFormat = (row: Picture, locale: Locale) =>
  row.mime === 'image/png'
    ? 'APNG'
    : row.mime === 'image/gif'
      ? 'GIF'
      : locale === 'zh'
        ? '动态 WebP'
        : 'Animated WebP'
let stopCurrent: (() => void) | undefined
export function stopPlayback() {
  stopCurrent?.()
}

export function Motion({
  image,
  locale,
  grid,
  active,
  change,
  disabled,
}: {
  image: Picture
  locale: Locale
  grid: boolean
  active: boolean
  change: (next: boolean) => void
  disabled: boolean
}) {
  const { playback } = useGalleryPreferences()
  const el = useRef<HTMLSpanElement>(null)
  const toggle = useRef<() => void>(() => {})
  const zh = locale === 'zh'
  const label = active ? (zh ? '停止播放' : 'Stop animation') : zh ? '播放' : 'Play animation'
  // Only the single active image needs intersection and visibility observers.
  useLayoutEffect(() => {
    if (!active) return
    const stop = stopCurrent
    const hidden = () => {
      if (document.hidden) stop?.()
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const reduce = () => {
      if (reduced.matches) stop?.()
    }
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting) stop?.()
          })
    observer?.observe(el.current!)
    document.addEventListener('visibilitychange', hidden)
    reduced.addEventListener('change', reduce)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      reduced.removeEventListener('change', reduce)
      observer?.disconnect()
    }
  }, [active])
  useLayoutEffect(() => {
    const node = el.current!
    const target = grid ? node.parentElement : node.closest('[data-photo]')
    if (!target || disabled) {
      change(false)
      return
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let timer: number | undefined,
      manual = false
    function stop() {
      manual = false
      clearTimeout(timer)
      change(false)
      if (stopCurrent === stop) stopCurrent = undefined
    }
    function enter(e: Event) {
      if (manual || playback !== 'hover' || reduced.matches || (e as PointerEvent).pointerType !== 'mouse')
        return
      timer = window.setTimeout(() => {
        if (document.hidden || reduced.matches || document.querySelector('[data-viewer]')) return
        stopPlayback()
        stopCurrent = stop
        change(true)
      }, 400)
    }
    function leave() {
      clearTimeout(timer)
      if (!manual) stop()
    }
    toggle.current = () => {
      clearTimeout(timer)
      if (stopCurrent === stop) {
        stop()
        return
      }
      stopPlayback()
      manual = true
      stopCurrent = stop
      change(true)
    }
    target.addEventListener('pointerenter', enter)
    target.addEventListener('pointerleave', leave)
    return () => {
      stop()
      target.removeEventListener('pointerenter', enter)
      target.removeEventListener('pointerleave', leave)
    }
  }, [playback, disabled, image.content_id, grid])
  const format = motionFormat(image, locale)
  if (!grid) return <span ref={el} className={styles.watch} aria-hidden />
  return (
    <span ref={el} className={styles.motion}>
      {disabled ? (
        format
      ) : (
        <button type="button" aria-label={label + ' · ' + format} onClick={() => toggle.current()}>
          {active ? <StopIcon /> : <PlayIcon />}
          {format}
        </button>
      )}
    </span>
  )
}
