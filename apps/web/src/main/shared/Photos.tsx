import { PlayIcon } from '@phosphor-icons/react/dist/ssr/Play'
import { StopIcon } from '@phosphor-icons/react/dist/ssr/Stop'
import { ImageControls, MediaArrows } from '../../games/movie-controls'
import { useMediaDialog } from '../ui/use-media-dialog'
import { MinusIcon } from '@phosphor-icons/react/dist/ssr/Minus'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { ArrowsInSimpleIcon } from '@phosphor-icons/react/dist/ssr/ArrowsInSimple'
import { CircleIcon } from '@phosphor-icons/react/dist/ssr/Circle'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { useRef, useEffect, useEffectEvent, useLayoutEffect, useState } from 'react'
import { Button, IconButton } from '../ui/actions'
import { BrandLoader, Skeleton } from '../ui/feedback'
import { useRows } from '../../../../workspace/src/features/gallery/images/useRows'
import { useZoom } from '@gofurry/browser/use-zoom'
import { media, fetchPicture, label, type Photo, type Data, type Load } from './access'
import css from '../Shared.module.scss'

// Reuse only thumbnail bytes already delivered to this grid, never a preview,
// authorization result or download. A new visit creates new Photo objects.
function thumbnailReader() {
  const entries = new Map<Photo, { blob: Blob; expires: number }>()
  const listeners = new Map<Element, (visible: boolean) => void>()
  let bytes = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let observer: IntersectionObserver | undefined
  const pending = new Set<Element>()
  let scheduled: ReturnType<typeof setTimeout> | undefined
  function deliver() {
    scheduled = undefined
    for (const node of pending) listeners.get(node)?.(true)
    pending.clear()
  }
  function prune() {
    clearTimeout(timer)
    for (const [key, entry] of entries) {
      const remaining = entry.expires - performance.now()
      if (remaining > 0 && bytes <= 8 * 1024 * 1024 && entries.size <= 48) {
        timer = setTimeout(prune, remaining)
        break
      }
      bytes -= entry.blob.size
      entries.delete(key)
    }
  }
  function clear() {
    clearTimeout(timer)
    entries.clear()
    bytes = 0
  }
  return {
    clear,
    watch(node: Element, change: (on: boolean) => void) {
      observer ??= new IntersectionObserver(
        events => {
          for (const { target, isIntersecting } of events) {
            if (isIntersecting) pending.add(target)
            else {
              pending.delete(target)
              listeners.get(target)?.(false)
            }
          }
          // Give a fast fling time to pass over intermediate rows. Never
          // postpone the initial viewport or restart an existing deadline.
          if (!window.scrollY) {
            clearTimeout(scheduled)
            deliver()
          } else if (pending.size) scheduled ??= setTimeout(deliver, 60)
        },
        { rootMargin: '100px' },
      )
      listeners.set(node, change)
      observer.observe(node)
      return () => {
        listeners.delete(node)
        observer?.unobserve(node)
        pending.delete(node)
        if (!listeners.size) {
          clearTimeout(scheduled)
          scheduled = undefined
          observer?.disconnect()
        }
      }
    },
    async read(data: Data, p: Photo, load: Load, signal: AbortSignal) {
      const cached = entries.get(p)
      if (cached && cached.expires > performance.now()) return cached.blob
      const { blob } = await media(data, p.grant, signal).catch(error => {
        signal.throwIfAborted()
        if (!(error instanceof Error) || error.message !== 'expired_grant') throw error
        return fetchPicture(load, p, 'thumbnail', signal)
      })
      signal.throwIfAborted()
      bytes += blob.size - (entries.get(p)?.blob.size ?? 0)
      entries.delete(p)
      entries.set(p, { blob, expires: performance.now() + 10000 })
      prune()
      return blob
    },
  }
}

type Props = { data: Data; z: boolean; load: Load }
function Picture({
  photo: p,
  reader,
  data,
  load,
  play = false,
  z,
  ready,
}: {
  reader?: ReturnType<typeof thumbnailReader>
  photo: Photo
  load: Load
  data: Data
  play?: boolean
  z: boolean
  ready?: (width: number, height: number) => void
}) {
  const [attempt, retry] = useState(0)
  const ref = useRef<HTMLSpanElement>(null)
  const [url, set] = useState(''),
    [failure, fail] = useState('')
  useEffect(() => {
    let controller: AbortController | undefined
    let url = ''
    set('')
    fail('')
    async function read(signal: AbortSignal) {
      try {
        const blob = reader
          ? await reader.read(data, p, load, signal)
          : (await fetchPicture(load, p, play ? 'download' : 'preview', signal)).blob
        if (!signal.aborted) {
          url = URL.createObjectURL(blob)
          set(url)
        }
      } catch (e) {
        if (!signal.aborted) fail((e as Error).message)
      }
    }
    function release() {
      controller?.abort()
      controller = undefined
      if (url) URL.revokeObjectURL(url)
      url = ''
    }
    function visible(on: boolean) {
      if (on && !controller) {
        controller = new AbortController()
        fail('')
        void read(controller.signal)
      } else if (!on) {
        release()
        set('')
      }
    }
    const stop = reader?.watch(ref.current!, visible)
    if (!reader) visible(true)
    return () => {
      stop?.()
      release()
    }
  }, [p, play, attempt, reader])
  return (
    <span ref={ref} className={css.image}>
      {url ? (
        <img
          draggable={false}
          onLoad={e => ready?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
          onError={() => {
            fail('error')
            set('')
          }}
          src={url}
          alt={p.name || 'GoFurry'}
        />
      ) : failure ? (
        <Button
          variant="secondary"
          size="compact"
          onClick={() => retry(n => n + 1)}
          title={label(z, failure)}
        >
          {z ? '重试' : 'Retry'}
        </Button>
      ) : !reader ? (
        <BrandLoader label={z ? '加载中' : 'Loading'} />
      ) : (
        <Skeleton className={css.skeleton} />
      )}
    </span>
  )
}

export function PhotoGrid({
  data,
  z,
  load,
  selected,
  selecting,
  choose,
  open,
}: Props & {
  selected: string[]
  selecting: boolean
  choose?: (id: string) => void
  open: (n: number) => void
}) {
  const grid = useRef<HTMLDivElement>(null)
  const [width, measure] = useState(0)
  useLayoutEffect(() => {
    const el = grid.current!
    measure(el.clientWidth)
    const observer = new ResizeObserver(([entry]) => measure(Math.floor(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const gap = 4
  const [reader] = useState(thumbnailReader)
  useEffect(() => {
    window.addEventListener('pagehide', reader.clear)
    return () => {
      window.removeEventListener('pagehide', reader.clear)
      reader.clear()
    }
  }, [reader])
  const target = Math.max(128, Math.min(228, width * 0.24))
  const layout = useRows(data.items, width, target, gap, {})
  const marked = new Set(selected)
  return (
    <div ref={grid}>
      <div
        ref={layout.host}
        className={css.grid}
        style={{ ...layout.style, gap }}
        data-loaded={data.items.length}
        data-selecting={selecting || undefined}
      >
        {!!width &&
          layout.rows.flatMap(row =>
            row.widths.map((width, i) => {
              const n = row.start + i,
                p = data.items[n]
              const picked = marked.has(p.id)
              const name = p.name || (z ? '图片 ' : 'Image ') + (n + 1)
              return (
                <article key={p.id} style={{ width, height: row.height }} className={css.tile}>
                  <Picture reader={reader} photo={p} data={data} load={load} z={z} />
                  <button
                    type="button"
                    className={css.photo}
                    data-photo={n}
                    aria-label={name}
                    aria-pressed={selecting ? picked : undefined}
                    onClick={e =>
                      selecting || ((e.ctrlKey || e.metaKey) && choose) ? choose?.(p.id) : open(n)
                    }
                  />
                  {choose && (
                    <IconButton
                      className={css.pick}
                      aria-label={(picked ? (z ? '取消选择 ' : 'Deselect ') : z ? '选择 ' : 'Select ') + name}
                      selected={picked}
                      onClick={() => choose(p.id)}
                    >
                      {picked ? <CheckIcon weight="bold" /> : <CircleIcon />}
                    </IconButton>
                  )}
                </article>
              )
            }),
          )}
      </div>
    </div>
  )
}
export function PhotoViewer({
  data,
  z,
  load,
  index,
  step,
  close,
  blocked,
}: Props & {
  index: number
  step: (n: number) => void
  close: () => void
  blocked: boolean
}) {
  const p = data.items[index]
  const stage = useRef<HTMLDivElement>(null)
  const [size, resize] = useState<{ id: string; w: number; h: number }>()
  const [playing, play] = useState('')
  const many = data.total > 1
  const { viewer, web, toggleWeb } = useMediaDialog()
  const zoom = useZoom(
    p.id,
    size?.id === p.id ? size.w : p.width || 1,
    size?.id === p.id ? size.h : p.height || 1,
    forward => step(forward ? 1 : -1),
    () => {},
  )
  useEffect(() => {
    play('')
  }, [p.id])
  const restore = useEffectEvent(() => {
    if (!document.fullscreenElement && !web) {
      close()
      return
    }
    // Back exits one display mode at a time. Keep the viewer's history entry.
    history.pushState({ ...history.state, sharedViewer: true }, '')
    if (document.fullscreenElement) void document.exitFullscreen()
    else toggleWeb()
  })
  useLayoutEffect(() => {
    if (!many) return
    // Stay subscribed while the router and the image load update the same page.
    const onPop = () => restore()
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [many])
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        blocked ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        document.querySelector('[role="menu"]') ||
        (!web && document.querySelector('[role="dialog"]'))
      )
        return
      if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === '+' || e.key === '=') zoom.adjust(zoom.zoom * 1.25)
      else if (e.key === '-') zoom.adjust(zoom.zoom / 1.25)
      else if (e.key === '0') zoom.reset()
      else if (e.key === 'Escape') {
        if (document.fullscreenElement) void document.exitFullscreen()
        else if (web) return
        else if (many) history.back()
        else zoom.reset()
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  const out = z ? '缩小' : 'Zoom out',
    into = z ? '放大' : 'Zoom in',
    fit = z ? '适应窗口' : 'Fit to window'
  return (
    <dialog
      ref={viewer}
      open
      className={css.viewer}
      role={web ? 'dialog' : 'presentation'}
      aria-label={web ? data.title || (z ? '图片分享' : 'Image share') : undefined}
      onCancel={event => {
        event.preventDefault()
        if (web && !document.fullscreenElement) toggleWeb()
      }}
    >
      <div ref={stage} className={css.stage}>
        <div className={css.plane} ref={zoom.ref} {...zoom.events} data-move={zoom.movable || undefined}>
          <div style={zoom.style}>
            <Picture
              play={playing === p.id}
              key={p.id}
              data={data}
              photo={p}
              load={load}
              z={z}
              ready={(w, h) => resize({ id: p.id, w, h })}
            />
          </div>
        </div>
        {many && (
          <>
            <MediaArrows
              previous={z ? '上一张' : 'Previous'}
              next={z ? '下一张' : 'Next'}
              step={step}
              first={index === 0}
              last={index + 1 === data.total}
            />
            <span aria-live="polite" className={css.position}>
              {index + 1} / {data.total}
            </span>
          </>
        )}
        <ImageControls locale={z ? 'zh' : 'en'} cinema={{ stage, web, toggleWeb }}>
          {p.animated && data.download === 'original' && (
            <button
              type="button"
              aria-label={playing ? (z ? '停止' : 'Stop') : z ? '播放动画' : 'Play animation'}
              onClick={() => play(playing ? '' : p.id)}
            >
              {playing ? <StopIcon /> : <PlayIcon />}
            </button>
          )}
          <button
            type="button"
            aria-label={out}
            disabled={zoom.zoom <= zoom.min}
            onClick={() => zoom.adjust(zoom.zoom / 1.25)}
          >
            <MinusIcon />
          </button>
          <button
            type="button"
            aria-label={into}
            disabled={zoom.zoom >= zoom.max}
            onClick={() => zoom.adjust(zoom.zoom * 1.25)}
          >
            <PlusIcon />
          </button>
          <button type="button" aria-label={fit} onClick={() => zoom.reset()}>
            <ArrowsInSimpleIcon />
          </button>
        </ImageControls>
      </div>
    </dialog>
  )
}
