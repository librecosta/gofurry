import {
  createContext,
  useContext,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { DragPreview, thumbnails, type PreviewHandle } from './DragPreview'
import type { Locale } from '../../i18n/preferences'
import { root, type GalleryState, type Folder } from './folders/folders'
import type { FolderMove } from './folders/order'
import { problem } from './organize/organize'
import type { Collection, Picture } from './images/images'
import { dropTarget, markTarget, type Target } from './dropTarget'
import { trackPointer } from './pointerDrag'
type Source = { folder: Folder } | { image: Picture; collection: Collection }
type Start = (event: ReactPointerEvent, source: Source) => void
export const DragContext = createContext<{ start: Start; cancel: () => void }>({
  start: () => {},
  cancel: () => {},
})
export function useFolderDrag(folder: Folder) {
  const { start } = useContext(DragContext)
  return { draggable: false, onPointerDown: (event: ReactPointerEvent) => start(event, { folder }) }
}

export function useGalleryDrag(gallery: GalleryState, locale: Locale) {
  const [peek, setPeek] = useState(false)
  const preview = useRef<PreviewHandle>(null)
  const [error, setError] = useState('')
  const session = useRef<ReturnType<typeof trackPointer>>(undefined)
  const { tree, current, setExpanded } = gallery
  const cancel = useCallback(() => session.current?.cancel(), [])
  useLayoutEffect(() => {
    setError('')
    return cancel
  }, [tree, current, cancel])
  useLayoutEffect(() => {
    session.current?.schedule()
  }, [peek, gallery.expanded])

  const start: Start = (e, source) => {
    if (
      e.button !== 0 ||
      !e.isPrimary ||
      e.pointerType !== 'mouse' ||
      gallery.action ||
      gallery.saving ||
      e.defaultPrevented
    )
      return
    session.current?.cancel()
    const handle = e.currentTarget as HTMLElement
    const origin = handle.closest<HTMLElement>('[data-tree-id],[data-directory]') ?? handle
    const rows =
      'image' in source
        ? source.collection.selection.picked.has(source.image.id)
          ? source.collection.selection.rows
          : [source.image]
        : []
    let plan: ReturnType<typeof tree.plan> | undefined
    const custom = 'folder' in source && gallery.sort === 'custom'
    const opened = new Set<string>()
    let timer = 0,
      peeked = false
    let target: Target | undefined
    let placement: FolderMove | undefined
    let clearMark: (() => void) | undefined
    let width = 0,
      height = 0
    let invalid = false
    function hit(_x: number, y: number, under: Element | null) {
      const next = dropTarget(under, y, target, tree, custom)
      if (next?.element === target?.element && next?.zone === target?.zone) return
      clearMark?.()
      clearMark = undefined
      clearTimeout(timer)
      target = next
      placement = undefined
      invalid = false
      if (!next) return
      const { element, id, zone } = next
      if (!id) {
        if (!peeked)
          timer = window.setTimeout(() => {
            peeked = true
            setPeek(true)
          }, 400)
        return
      }
      const move = plan
        ? plan(id, zone)
        : rows.length > 100 || (id !== root && !tree.byId.has(id))
          ? null
          : rows.some(row => (row.folder_id ?? root) !== id)
            ? { parent_id: id === root ? null : id }
            : 'same'
      invalid = move === null
      clearMark = markTarget(next, invalid ? 'invalid' : move === 'same' ? 'same' : 'valid')
      if (!move || move === 'same') return
      placement = move
      const closed = '[role=treeitem][aria-expanded=false]'
      if (
        zone === 'inside' &&
        element.dataset.treeId &&
        tree.children.has(id) &&
        element.querySelector(closed)
      ) {
        timer = window.setTimeout(() => {
          if (!element.isConnected || !element.querySelector(closed)) return
          opened.add(id)
          setExpanded(prev => new Set([...prev, id]))
        }, 500)
      }
    }
    function draw(x: number, y: number) {
      const el = preview.current?.element()
      if (!el) {
        session.current?.schedule()
        return
      }
      if (!width) {
        width = el.offsetWidth
        height = el.offsetHeight
      }
      const left = x + width + 16 > innerWidth ? Math.max(0, x - width - 16) : x + 16
      const top = y + height + 16 > innerHeight ? Math.max(0, y - height - 16) : y + 16
      el.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0)'
      el.toggleAttribute('data-invalid', invalid)
    }
    session.current = trackPointer(e.nativeEvent, handle, {
      begin() {
        setError('')
        if ('folder' in source) plan = tree.plan(source.folder)
        document.body.dataset.resourceDrag = custom ? 'reorder' : 'move'
        origin.dataset.dragging = ''
        preview.current?.show(
          'folder' in source
            ? { name: source.folder.name }
            : { count: rows.length, photos: thumbnails(source.image, rows) },
        )
      },
      hit,
      draw,
      finish(commit) {
        const move = commit ? placement : undefined
        session.current = undefined
        clearTimeout(timer)
        clearMark?.()
        delete document.body.dataset.resourceDrag
        delete origin.dataset.dragging
        if (opened.size) {
          const keep = move
            ? new Set([root, ...tree.ancestors(move.parent_id).map(row => row.id)])
            : new Set<string>()
          setExpanded(prev => new Set([...prev].filter(id => !opened.has(id) || keep.has(id))))
        }
        if (peeked) setPeek(false)
        preview.current?.show()
        if (!move) return
        if ('folder' in source) void gallery.moveFolder(source.folder, move)
        else
          void source.collection.moveImages(rows, move.parent_id).catch(reason => {
            if (!gallery.sessionChanged(reason)) setError(problem(reason, locale))
          })
      },
    })
  }
  return {
    context: { start, cancel },
    peek,
    error,
    overlay: <DragPreview ref={preview} />,
  }
}
