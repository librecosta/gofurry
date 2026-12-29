import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { DotsSixVerticalIcon } from '@phosphor-icons/react/dist/csr/DotsSixVertical'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight'
import { SortAscendingIcon } from '@phosphor-icons/react/dist/csr/SortAscending'
import { write } from '@gofurry/account/client'
import { Button, IconButton } from '../../ui/actions/Actions'
import { useToast } from '../../ui/feedback/Toast'
import type { Album } from './Collections'
import style from './Collections.module.scss'

export function useAlbumOrder(
  zh: boolean,
  tag: string,
  albums: Album[],
  save: (next: Album[]) => void,
  reload: () => void,
) {
  const [draft, set] = useState<Album[]>()
  const original = useRef<Album[]>([])
  const [saving, busy] = useState(false)
  const [conflict, stale] = useState(false)
  const [drag, show] = useState<{ from: number; to: number }>()
  const grid = useRef<HTMLDivElement>(null)
  const stop = useRef<() => void>(undefined)
  const toast = useToast()
  function cancel() {
    stop.current?.()
    set(undefined)
    stale(false)
  }
  useEffect(() => {
    if (!draft || saving) return
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) cancel()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [!!draft, saving])
  useEffect(() => () => stop.current?.(), [])
  function move(from: number, to: number, focus = true) {
    if (!draft || saving || from === to || to < 0 || to >= draft.length) return
    const next = draft.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    set(next)
    if (focus)
      requestAnimationFrame(() => {
        const handle = grid.current?.children[to]?.querySelector('button')
        handle?.focus({ preventScroll: true })
        handle?.scrollIntoView({ block: 'nearest' })
      })
  }
  function start(event: PointerEvent<HTMLButtonElement>, from: number) {
    if (!event.isPrimary || event.button !== 0 || stop.current || saving) return
    const handle = event.currentTarget
    const container = grid.current!
    const view = container.closest('main')!
    const { clientX, clientY, pointerId } = event
    let x = clientX,
      y = clientY,
      to = from,
      frame = 0,
      active = false
    function hit() {
      const box = view.getBoundingClientRect()
      const top = Math.max(box.top, container.previousElementSibling!.getBoundingClientRect().bottom)
      const bottom = box.bottom
      const speed = y < top + 44 ? -14 : y > bottom - 44 ? 14 : 0
      if (speed) view.scrollTop += speed
      const card = document
        .elementFromPoint(x, Math.min(bottom - 12, Math.max(top + 12, y)))
        ?.closest('article')
      if (card?.parentElement === container) {
        const index = Number(card.dataset.position)
        if (index !== to) {
          to = index
          show({ from, to })
        }
      }
      frame = speed ? requestAnimationFrame(hit) : 0
    }
    function track(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointerId) return
      x = e.clientX
      y = e.clientY
      if (!active) {
        if (Math.hypot(x - clientX, y - clientY) < 6) return
        active = true
        show({ from, to })
      }
      if (!frame) frame = requestAnimationFrame(hit)
    }
    function end(e?: globalThis.PointerEvent) {
      if (e && e.pointerId !== pointerId) return
      cancelAnimationFrame(frame)
      handle.removeEventListener('pointermove', track)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('lostpointercapture', end)
      handle.removeEventListener('pointercancel', end)
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
      stop.current = undefined
      show(undefined)
      if (active && e?.type === 'pointerup') {
        const card = document.elementFromPoint(e.clientX, e.clientY)?.closest('article')
        if (card?.parentElement === container) to = Number(card.dataset.position)
        move(from, to, false)
      }
    }
    stop.current = end
    handle.setPointerCapture(pointerId)
    handle.addEventListener('pointermove', track)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('lostpointercapture', end)
    handle.addEventListener('pointercancel', end)
  }
  async function finish() {
    if (!draft || saving || stop.current) return
    const previous = original.current.map(a => a.id)
    const arrangement = draft.map(a => a.id)
    if (arrangement.every((id, i) => id === previous[i])) return cancel()
    busy(true)
    try {
      const { order } = await write<{ order: string[] }>(tag, 'gallery/albums', 'POST', {
        action: 'reorder',
        previous,
        arrangement,
      })
      if (order.length !== arrangement.length || order.some((id, i) => id !== arrangement[i]))
        throw Error('gallery_changed')
      save(draft)
      cancel()
      toast.show({ tone: 'success', message: zh ? '已保存相册顺序' : 'Album order saved' })
    } catch (e) {
      if (e instanceof Error && e.message === 'gallery_changed') stale(true)
      else toast.show({ tone: 'error', message: zh ? '未能保存，请重试' : 'Could not save. Try again.' })
    } finally {
      busy(false)
    }
  }
  function controls(a: Album, i: number) {
    const label = (zh ? '拖动排序' : 'Drag to reorder') + ' · ' + a.name
    return (
      <div className={style.handles}>
        <IconButton
          aria-label={label}
          title={label}
          className={style.handle}
          disabled={saving}
          onPointerDown={e => start(e, i)}
          onKeyDown={e => {
            if (!draft || stop.current) return
            const cols = getComputedStyle(grid.current!).gridTemplateColumns.split(' ').length
            const target: Record<string, number> = {
              ArrowLeft: i - 1,
              ArrowRight: i + 1,
              ArrowUp: i - cols,
              ArrowDown: i + cols,
              Home: 0,
              End: draft.length - 1,
            }
            if (typeof target[e.key] === 'number') {
              e.preventDefault()
              move(i, target[e.key])
            }
          }}
        >
          <DotsSixVerticalIcon weight="bold" />
        </IconButton>
        <IconButton
          disabled={!i || saving}
          aria-label={zh ? '向前移动' : 'Move earlier'}
          onClick={() => move(i, i - 1)}
        >
          <ArrowLeftIcon />
        </IconButton>
        <IconButton
          disabled={i === draft!.length - 1 || saving}
          aria-label={zh ? '向后移动' : 'Move later'}
          onClick={() => move(i, i + 1)}
        >
          <ArrowRightIcon />
        </IconButton>
      </div>
    )
  }
  return {
    draft,
    grid,
    controls,
    drag,
    begin: (disabled: boolean) => (
      <Button
        disabled={disabled}
        icon={<SortAscendingIcon />}
        onClick={() => {
          original.current = albums
          set(albums)
        }}
      >
        {zh ? '排序' : 'Reorder'}
      </Button>
    ),
    actions: (
      <>
        {conflict && (
          <span role="alert">
            {zh ? '相册列表已变化，请重新加载。' : 'Albums changed. Reload to continue.'}
          </span>
        )}
        <Button disabled={saving} onClick={cancel}>
          {zh ? '取消' : 'Cancel'}
        </Button>
        {conflict ? (
          <Button
            variant="primary"
            onClick={() => {
              cancel()
              reload()
            }}
          >
            {zh ? '重新加载' : 'Reload'}
          </Button>
        ) : (
          <Button variant="primary" loading={saving} disabled={!!drag} onClick={() => void finish()}>
            {zh ? '完成' : 'Done'}
          </Button>
        )}
      </>
    ),
  }
}
