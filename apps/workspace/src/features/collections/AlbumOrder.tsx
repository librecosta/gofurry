import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { flushSync } from 'react-dom'
import { write } from '@gofurry/account/client'
import { follow } from '../../app/routes/navigation'
import { useToast } from '../../ui/feedback/Toast'
import type { Album } from './Collections'

const ids = (albums: Album[]) => albums.map(a => a.id)
const same = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i])

// One request in flight. Acknowledgements advance the server baseline only.
// A later drag always starts from the visible order, even while saving.
export function useAlbumOrder(
  zh: boolean,
  tag: string,
  albums: Album[],
  display: (albums: Album[]) => void,
  reload: () => void,
) {
  const toast = useToast()
  const pending = useRef<Promise<void> | undefined>(undefined)
  const latest = useRef<Album[]>([])
  async function persist(confirmed: Album[]) {
    try {
      while (confirmed !== latest.current) {
        const next = latest.current
        const previous = ids(confirmed),
          arrangement = ids(next)
        if (same(previous, arrangement)) break
        const { order } = await write<{ order: string[] }>(tag, 'gallery/albums', 'POST', {
          action: 'reorder',
          previous,
          arrangement,
        })
        if (!same(order, arrangement)) throw Error('gallery_changed')
        confirmed = next
      }
    } catch (error) {
      // A lost response may follow a successful commit. Re-read before accepting another move.
      latest.current = confirmed
      display(confirmed)
      const conflict = error instanceof Error && error.message === 'gallery_changed'
      toast.show({
        tone: 'error',
        message: conflict
          ? zh
            ? '相册列表已变化，正在重新加载。'
            : 'Albums changed. Reloading.'
          : zh
            ? '未能保存相册顺序，正在重新加载。'
            : 'Could not save album order. Reloading.',
      })
      reload()
    } finally {
      pending.current = undefined
    }
  }
  function reorder(from: number, to: number) {
    const next = albums.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    display(next)
    latest.current = next
    pending.current ??= persist(albums)
  }
  return { reorder, pending }
}

type Move = (from: number, to: number) => void
const translate = (x: number, y: number) => `translate(${x}px, ${y}px)`
const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n))

// Measure the grid once. Neither hit testing nor pointer tracking depends on
// the transient positions of neighbours that are still sliding into place.
function preview(grid: HTMLElement, from: number, grabX: number, grabY: number) {
  const view = grid.closest('main')!
  const cards = Array.from(grid.children) as HTMLElement[]
  const active = cards[from]
  for (const card of cards) for (const animation of card.getAnimations()) animation.cancel()
  const box = grid.getBoundingClientRect()
  const slots = cards.map(card => {
    const rect = card.getBoundingClientRect()
    return { x: rect.left - box.left, y: rect.top - box.top }
  })
  const cols = slots.findIndex(slot => slot.y !== slots[0].y)
  const columns = cols < 0 ? slots.length : cols
  const xs = slots.slice(0, columns).map(slot => slot.x)
  const ys = slots.filter((_, i) => i % columns === 0).map(slot => slot.y)
  const bounds = view.getBoundingClientRect()
  const start = view.scrollTop
  const limit = view.scrollHeight - view.clientHeight
  const touched = new Set<HTMLElement>([active])
  let target = from
  let stamp = performance.now()
  // Reserve the measured cell while the original card follows the pointer
  // in viewport coordinates, even if the user scrolls with the wheel.
  const rect = active.getBoundingClientRect()
  grid.style.setProperty('--slot', `${Math.floor(from / columns) + 1} / ${(from % columns) + 1}`)
  grid.style.setProperty('--slot-height', rect.height + 'px')
  grid.style.setProperty('--slot-width', rect.width + 'px')
  active.style.transform = translate(rect.left, rect.top)
  active.dataset.moving = ''
  grid.dataset.dragging = ''

  // Retain the current slot across a narrow band on either side of a boundary.
  function axis(position: number, starts: number[], current: number) {
    let low = 0,
      high = starts.length - 1
    while (low < high) {
      const i = (low + high) >> 1
      const boundary = (starts[i] + starts[i + 1]) / 2
      if (position < boundary + (current <= i ? 7 : -7)) high = i
      else low = i + 1
    }
    return low
  }
  function position(x: number, y: number, scroll: boolean) {
    const now = performance.now()
    const edge =
      Math.max(0, Math.min(1, (y - bounds.bottom + 60) / 60)) -
      Math.max(0, Math.min(1, (bounds.top + 60 - y) / 60))
    const before = view.scrollTop
    if (scroll && edge) view.scrollTop = clamp(before + edge * Math.min(32, now - stamp) * 0.85, limit)
    stamp = now
    const left = x - grabX - box.left
    const top = y - grabY - box.top + view.scrollTop - start
    const col = axis(left, xs, target % columns)
    const row = axis(top, ys, Math.floor(target / columns))
    const next = Math.min(row * columns + col, slots.length - 1)
    active.style.transform = translate(x - grabX, y - grabY)
    if (next !== target) {
      for (let i = Math.min(next, target); i <= Math.max(next, target); i++) {
        if (i === from) continue
        const j = i > from && i <= next ? i - 1 : i < from && i >= next ? i + 1 : i
        cards[i].style.transform = i === j ? '' : translate(slots[j].x - slots[i].x, slots[j].y - slots[i].y)
        touched.add(cards[i])
      }
      target = next
    }
    return scroll && edge !== 0 && (edge < 0 ? view.scrollTop > 0 : view.scrollTop < limit)
  }
  function finish(move?: Move) {
    const drop = move && target !== from
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches
    const before = animate ? Array.from(touched, card => ({ card, rect: card.getBoundingClientRect() })) : []
    delete grid.dataset.dragging
    delete active.dataset.moving
    for (const prop of ['--slot', '--slot-height', '--slot-width']) grid.style.removeProperty(prop)
    for (const card of touched) card.style.transform = ''
    if (drop) flushSync(() => move(from, target))
    // React moves the original keyed cards. Invert the remaining distance
    // before paint so an unfinished transition never snaps back on release.
    const offsets = before.map(({ card, rect }) => {
      const final = card.getBoundingClientRect()
      return { card, x: rect.left - final.left, y: rect.top - final.top }
    })
    for (const { card, x, y } of offsets)
      if (x || y)
        card.animate([{ transform: translate(x, y) }, { transform: 'none' }], {
          duration: 150,
          easing: 'ease-out',
        })
  }
  return { position, finish }
}

export function useAlbumDrag(enabled: boolean, albums: Album[], move: Move) {
  const cancel = useRef<(() => void) | undefined>(undefined)
  const suppress = useRef(false)
  useLayoutEffect(() => () => cancel.current?.(), [enabled, albums])

  function start(event: ReactPointerEvent<HTMLAnchorElement>, from: number) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return
    cancel.current?.()
    suppress.current = false
    if (!enabled) return
    const anchor: HTMLAnchorElement = event.currentTarget,
      grid = anchor.parentElement!.parentElement!
    const { pointerId, clientX, clientY } = event
    const rect = anchor.parentElement!.getBoundingClientRect()
    const touch = event.pointerType === 'touch'
    let drag: ReturnType<typeof preview> | undefined
    let x = clientX,
      y = clientY,
      frame = 0,
      timer = 0
    const controller = new AbortController()
    const signal = controller.signal
    function track() {
      frame = drag?.position(x, y, true) ? requestAnimationFrame(track) : 0
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(track)
    }
    function activate() {
      drag = preview(grid, from, clientX - rect.left, clientY - rect.top)
      suppress.current = true
      anchor.setPointerCapture(pointerId)
      grid.closest('main')!.addEventListener('scroll', schedule, { signal })
    }
    function update(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      x = e.clientX
      y = e.clientY
      if (!drag) {
        if (Math.hypot(x - clientX, y - clientY) < 6) return
        if (touch) return abort()
        activate()
      }
      schedule()
    }
    function end(e?: PointerEvent) {
      if (e && e.pointerId !== pointerId) return
      cancel.current = undefined
      controller.abort()
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      if (anchor.hasPointerCapture(pointerId)) anchor.releasePointerCapture(pointerId)
      if (!drag) return
      const commit = e?.type === 'pointerup'
      if (commit) drag.position(e.clientX, e.clientY, false)
      drag.finish(commit ? move : undefined)
    }
    function abort() {
      end()
    }
    cancel.current = abort
    window.addEventListener('pointermove', update, { signal })
    window.addEventListener('pointerup', end, { signal })
    window.addEventListener('pointercancel', end, { signal })
    anchor.addEventListener(
      'lostpointercapture',
      e => {
        if (e.target === anchor) end(e)
      },
      { signal },
    )
    window.addEventListener(
      'keydown',
      e => {
        if (e.key === 'Escape') abort()
      },
      { signal },
    )
    window.addEventListener('blur', abort, { signal })
    window.addEventListener('resize', abort, { signal })
    document.addEventListener('visibilitychange', abort, { signal })
    if (touch) {
      timer = window.setTimeout(activate, 340)
      anchor.addEventListener('contextmenu', e => e.preventDefault(), { signal })
      anchor.addEventListener(
        'touchmove',
        e => {
          if (e.touches.length > 1) abort()
          else if (drag && e.cancelable) e.preventDefault()
        },
        { passive: false, signal },
      )
    }
  }
  function key(e: KeyboardEvent<HTMLAnchorElement>, from: number) {
    if (!enabled || !e.ctrlKey || cancel.current) return
    const link = e.currentTarget,
      grid = link.parentElement!.parentElement!
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const targets: Record<string, number> = {
      ArrowLeft: from - 1,
      ArrowRight: from + 1,
      ArrowUp: from - columns,
      ArrowDown: from + columns,
      Home: 0,
      End: albums.length - 1,
    }
    const to = targets[e.key]
    if (typeof to !== 'number') return
    e.preventDefault()
    if (to === from || to < 0 || to >= albums.length) return
    flushSync(() => move(from, to))
    link.focus({ preventScroll: true })
    link.scrollIntoView({ block: 'nearest' })
  }
  return (index: number) => ({
    'aria-keyshortcuts': enabled
      ? 'Control+ArrowLeft Control+ArrowRight Control+ArrowUp Control+ArrowDown Control+Home Control+End'
      : undefined,
    onPointerDown: (e: ReactPointerEvent<HTMLAnchorElement>) => start(e, index),
    onKeyDown: (e: KeyboardEvent<HTMLAnchorElement>) => key(e, index),
    onClick: (e: MouseEvent<HTMLAnchorElement>) => {
      if (e.detail && suppress.current) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
      follow(e)
    },
  })
}
