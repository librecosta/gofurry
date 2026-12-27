import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { ProhibitIcon } from '@phosphor-icons/react/dist/csr/Prohibit'
import type { Locale } from '../../i18n/preferences'
import { root, type GalleryState, type Folder } from './folders/folders'
import { galleryText } from './folders/gallery-text'
import { problem } from './organize/organize'
import { organizeText } from './organize/organize-text'
import type { Collection, Picture } from './images/images'
import styles from './Drag.module.scss'

type Source = { folder: Folder } | { image: Picture; collection: Collection }
type Preview = { kind: 'image' | 'folder'; label: string }
type Start = (event: ReactPointerEvent, source: Source) => void
export const DragContext = createContext<Start>(() => {})
export function useFolderDrag(folder: Folder) {
  const start = useContext(DragContext)
  return { draggable: false, onPointerDown: (event: ReactPointerEvent) => start(event, { folder }) }
}
export function DragPreview({ kind, label, invalid }: Preview & { invalid?: boolean }) {
  const Icon = invalid ? ProhibitIcon : kind === 'folder' ? FolderIcon : ImagesSquareIcon
  return (
    <span className={styles.preview} data-invalid={invalid}>
      <Icon weight="duotone" />
      <bdi>{label}</bdi>
    </span>
  )
}

// Pointer movement stays in the document. Native drag data must never contain private URLs.
export function useGalleryDrag(gallery: GalleryState, locale: Locale) {
  const [peek, setPeek] = useState(false)
  const [preview, setPreview] = useState<Preview>()
  const [invalid, setInvalid] = useState(false)
  const [error, setError] = useState('')
  const layer = useRef<HTMLDivElement>(null)
  const stop = useRef<() => void>(undefined)
  const { tree, current } = gallery

  useEffect(() => {
    setError('')
    return () => stop.current?.()
  }, [tree, current])

  const start: Start = (e, source) => {
    if (e.button !== 0 || !e.isPrimary || e.pointerType !== 'mouse' || gallery.action || gallery.saving)
      return
    stop.current?.()
    const { clientX: x, clientY: y, pointerId } = e
    const rows =
      'image' in source
        ? source.collection.selection.picked.has(source.image.id)
          ? source.collection.page.images.filter(row => source.collection.selection.picked.has(row.id))
          : [source.image]
        : []
    const allowed =
      'folder' in source
        ? tree.destinations(source.folder)
        : (id: string) =>
            rows.length <= 100 &&
            (id === root || tree.byId.has(id)) &&
            rows.some(row => (row.folder_id ?? root) !== id)
    const summary: Preview =
      'folder' in source
        ? { kind: 'folder', label: source.folder.name }
        : {
            kind: 'image',
            label:
              rows.length === 1 ? source.image.original_filename : organizeText[locale].count(rows.length),
          }
    let active = false,
      px = x,
      py = y,
      frame = 0,
      timer = 0
    let target: HTMLElement | null = null
    let opened = false

    const destination = (el: HTMLElement | null) =>
      el?.dataset.directory ?? el?.dataset.breadcrumbId ?? el?.dataset.treeId
    const closedBranch = '[role=treeitem][aria-expanded=false]'
    function hit() {
      const under = document.elementFromPoint(px, py)
      const next =
        under?.closest<HTMLElement>(
          '[data-directory], [data-breadcrumb-id], [data-tree-id], [data-folder-rail]',
        ) ?? null
      if (next !== target) {
        target?.removeAttribute('data-drop')
        clearTimeout(timer)
        target = next
        const id = destination(next)
        const ok = !!id && allowed(id)
        setInvalid(!!id && !ok)
        if (next && id) {
          next.dataset.drop = ok ? 'valid' : 'invalid'
          if (tree.children.has(id) && next.dataset.treeId && next.querySelector(closedBranch)) {
            timer = window.setTimeout(() => {
              if (next.querySelector(closedBranch)) gallery.toggle(id)
            }, 550)
          }
        } else if (next && !opened) {
          timer = window.setTimeout(() => {
            opened = true
            setPeek(true)
          }, 400)
        }
      }
      return under
    }

    function draw() {
      const el = layer.current
      if (el) {
        el.style.left =
          Math.max(0, px + 16 + el.offsetWidth > innerWidth ? px - el.offsetWidth - 16 : px + 16) + 'px'
        el.style.top =
          Math.max(0, py + 16 + el.offsetHeight > innerHeight ? py - el.offsetHeight - 16 : py + 16) + 'px'
      }
      const under = hit()
      const scroller = under?.closest<HTMLElement>('[data-sidebar-scroll],main > [data-axis] > [role=region]')
      if (scroller) {
        const rect = scroller.getBoundingClientRect()
        if (py < rect.top + 36) scroller.scrollTop -= 9
        else if (py > rect.bottom - 36) scroller.scrollTop += 9
      }
      frame = requestAnimationFrame(draw)
    }

    function move(event: PointerEvent) {
      if (event.pointerId !== pointerId) return
      px = event.clientX
      py = event.clientY
      if (active || Math.hypot(px - x, py - y) < 6) return
      active = true
      // Capture only after the threshold, so a normal click still opens the item.
      document.body.setPointerCapture(pointerId)
      setError('')
      setPreview(summary)
      frame = requestAnimationFrame(draw)
    }
    function cancel() {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', end)
      document.removeEventListener('pointercancel', cancel)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', cancel)
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      target?.removeAttribute('data-drop')
      stop.current = undefined
      if (active) {
        setPeek(false)
        setPreview(undefined)
        setInvalid(false)
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        cancel()
      }
    }
    function end(event: PointerEvent) {
      if (event.pointerId !== pointerId) return
      if (!active) {
        cancel()
        return
      }
      px = event.clientX
      py = event.clientY
      hit()
      const id = destination(target)
      cancel()
      if (!id || !allowed(id)) return
      const write =
        'folder' in source
          ? gallery.save(id, source.folder)
          : source.collection.moveImages(rows, id === root ? null : id)
      void write.catch(reason => {
        if (!gallery.sessionChanged(reason)) {
          const text = galleryText[locale]
          const key = reason instanceof Error ? reason.message : ''
          setError(
            Object.prototype.hasOwnProperty.call(text, key)
              ? text[key as keyof typeof text]
              : problem(reason, locale),
          )
        }
      })
    }

    stop.current = cancel
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', end)
    document.addEventListener('pointercancel', cancel)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('blur', cancel)
  }
  return {
    start,
    peek,
    error,
    overlay:
      preview &&
      createPortal(
        <div data-workspace-design="" ref={layer} className={styles.layer}>
          <DragPreview {...preview} invalid={invalid} />
        </div>,
        document.body,
      ),
  }
}
