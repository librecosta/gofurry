import { PlayIcon } from '@phosphor-icons/react/dist/ssr/Play'
import { StopIcon } from '@phosphor-icons/react/dist/ssr/Stop'
import { ImageControls } from '../../games/movie-controls'
import { useMediaDialog } from '../ui/use-media-dialog'
import { MinusIcon } from '@phosphor-icons/react/dist/ssr/Minus'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { CornersOutIcon } from '@phosphor-icons/react/dist/ssr/CornersOut'
import { CornersInIcon } from '@phosphor-icons/react/dist/ssr/CornersIn'
import { ArrowsInSimpleIcon } from '@phosphor-icons/react/dist/ssr/ArrowsInSimple'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { CircleIcon } from '@phosphor-icons/react/dist/ssr/Circle'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { useRef, useEffect, useLayoutEffect, useState } from 'react'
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
  single = false,
  large = false,
  play = false,
  z,
  ready,
}: {
  reader?: ReturnType<typeof thumbnailReader>
  photo: Photo
  load: Load
  data: Data
  single?: boolean
  large?: boolean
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
  }, [p, play, large, attempt, reader])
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
      ) : single ? (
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
  const gap = width < 600 ? 6 : 10
  const [reader] = useState(thumbnailReader)
  useEffect(() => {
    window.addEventListener('pagehide', reader.clear)
    return () => {
      window.removeEventListener('pagehide', reader.clear)
      reader.clear()
    }
  }, [reader])
  const target = Math.max(128, Math.min(228, width * 0.24))
  const layout = useRows(data.items, width, target, gap, { caption: 30 })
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
              const caption = [...p.path, p.name].filter(Boolean).join(' / ')
              return (
                <article key={p.id} style={{ width }} data-marked={picked || undefined}>
                  <div style={{ height: row.height }} className={css.tile}>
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
                        aria-label={
                          (picked ? (z ? '取消选择 ' : 'Deselect ') : z ? '选择 ' : 'Select ') + name
                        }
                        selected={picked}
                        onClick={() => choose(p.id)}
                      >
                        {picked ? <CheckIcon weight="bold" /> : <CircleIcon />}
                      </IconButton>
                    )}
                  </div>
                  <small title={caption}>{caption}</small>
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
  back,
  blocked,
}: Props & {
  index: number
  step: (n: number) => void
  back: () => void
  blocked: boolean
}) {
  const p = data.items[index]
  const stage = useRef<HTMLDivElement>(null)
  const [size, resize] = useState<{ id: string; w: number; h: number }>()
  const [playing, play] = useState('')
  const [full, fullscreen] = useState(false),
    [expanded, expand] = useState(false)
  const [idle, hide] = useState(false)
  const timer = useRef<number>(undefined)
  const many = data.total > 1
  const { viewer, web, toggleWeb } = useMediaDialog()
  const zoom = useZoom(
    p.id,
    size?.id === p.id ? size.w : p.width || 1,
    size?.id === p.id ? size.h : p.height || 1,
    forward => step(forward ? 1 : -1),
    () => {},
  )
  function wake() {
    hide(false)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => hide(true), 2500)
  }
  useEffect(() => {
    function check() {
      fullscreen(document.fullscreenElement === stage.current)
    }
    document.addEventListener('fullscreenchange', check)
    return () => {
      document.removeEventListener('fullscreenchange', check)
      clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    play('')
    wake()
  }, [p.id])
  function toggleFullscreen() {
    if (full) void document.exitFullscreen()
    else if (expanded) expand(false)
    else if (stage.current?.requestFullscreen)
      void stage.current.requestFullscreen().catch(() => expand(true))
    else expand(true)
  }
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
        if (web || (!many && full)) return
        if (full || expanded) toggleFullscreen()
        else if (many) back()
        else zoom.reset()
      } else return
      e.preventDefault()
      wake()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  const out = z ? '缩小' : 'Zoom out',
    into = z ? '放大' : 'Zoom in',
    fit = z ? '适应窗口' : 'Fit to window'
  const screen = expanded || full ? (z ? '退出全屏' : 'Exit fullscreen') : z ? '全屏' : 'Fullscreen'
  const surface = (
    <div
      ref={stage}
      data-single={!many || undefined}
      className={css.stage}
      data-expanded={expanded || undefined}
      data-idle={idle || undefined}
      onPointerMove={wake}
      onPointerDown={wake}
      onFocus={wake}
      onWheel={wake}
    >
      <div className={css.plane} ref={zoom.ref} {...zoom.events} data-move={zoom.movable || undefined}>
        <div style={zoom.style}>
          <Picture
            large
            single={!many}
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
          <IconButton
            className={css.prev}
            aria-label={z ? '上一张' : 'Previous'}
            disabled={!index}
            onClick={() => step(-1)}
          >
            <CaretLeftIcon />
          </IconButton>
          <IconButton
            className={css.next}
            aria-label={z ? '下一张' : 'Next'}
            disabled={index + 1 >= data.total}
            onClick={() => step(1)}
          >
            <CaretRightIcon />
          </IconButton>
          <IconButton className={css.close} aria-label={z ? '返回图片列表' : 'Back to photos'} onClick={back}>
            <XIcon />
          </IconButton>
        </>
      )}
      {!many ? (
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
      ) : (
        <div role="group" aria-label={z ? '图片工具' : 'Image tools'} className={css.controls}>
          <span aria-live="polite">
            {index + 1} / {data.total}
          </span>
          <IconButton
            title={out}
            aria-label={out}
            disabled={zoom.zoom <= zoom.min}
            onClick={() => zoom.adjust(zoom.zoom / 1.25)}
          >
            <MinusIcon />
          </IconButton>
          <span>{Math.round(zoom.zoom * 100)}%</span>
          <IconButton
            title={into}
            aria-label={into}
            disabled={zoom.zoom >= zoom.max}
            onClick={() => zoom.adjust(zoom.zoom * 1.25)}
          >
            <PlusIcon />
          </IconButton>
          <IconButton title={fit} aria-label={fit} onClick={() => zoom.reset()}>
            <ArrowsInSimpleIcon />
          </IconButton>
          <IconButton title={screen} aria-label={screen} onClick={toggleFullscreen}>
            {expanded || full ? <CornersInIcon /> : <CornersOutIcon />}
          </IconButton>
        </div>
      )}
    </div>
  )
  if (!many)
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
        {surface}
      </dialog>
    )
  return (
    <>
      {surface}
      <div className={css.caption}>
        {p.animated &&
          (data.download === 'original' ? (
            <Button variant="secondary" size="compact" onClick={() => play(playing === p.id ? '' : p.id)}>
              {playing === p.id ? (z ? '停止' : 'Stop') : z ? '加载动态原图' : 'Load animated original'}
            </Button>
          ) : (
            <small>{z ? '动画仅展示静态封面' : 'Animation shown as a still cover'}</small>
          ))}
        <small>
          {p.author} {p.source}
        </small>
      </div>
    </>
  )
}
