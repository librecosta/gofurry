import { useEffect, useMemo, useRef, useState } from 'react'
import { galleryPath } from '../../../app/routes/paths'
import { AccountError, request, write } from '@gofurry/account/client'

import { read, save as persist } from '../../../i18n/preferences'
import { indexFolders, predictMove, root, type Folder, type FolderSort, type FolderMove } from './order'
export { root, type Folder, type FolderTree } from './order'
const sortKey = 'gofurry.workspace.gallery.folderSort'
export type Place = 'heading' | 'cards' | 'tree' | 'drawer'
export type Action =
  | { kind: 'create'; place: Place; parent: string | null }
  | { kind: 'rename'; place: Place; folder: Folder }
  | { kind: 'move' | 'delete'; folder: Folder }

const endpoint = 'gallery/folders'
const selection = () => new URLSearchParams(location.search).get('folder')
export const path = (id: string | null) =>
  id === null ? galleryPath : galleryPath + '?folder=' + encodeURIComponent(id)

export type GalleryState = ReturnType<typeof useGallery>

export function sessionError(reason: unknown) {
  return (
    reason instanceof AccountError &&
    (reason.status === 401 || reason.status === 403 || reason.message === 'session_changed')
  )
}

export function useGallery(tag: string | undefined, refresh: () => Promise<unknown>) {
  const [rows, setRows] = useState<Folder[]>()
  const [failed, setFailed] = useState(false)
  const [missing, setMissing] = useState(false)
  const [current, setCurrent] = useState(selection)
  const [expanded, setExpanded] = useState(new Set([root]))
  const [action, setAction] = useState<Action>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  const writer = useRef<AbortController | null>(null)
  const [sort, setSort] = useState<FolderSort>(() => {
    const v = read(sortKey)
    return v === 'name_asc' || v === 'name_desc' ? v : 'custom'
  })
  function changeSort(value: FolderSort) {
    setSort(value)
    persist(sortKey, value)
  }
  const tree = useMemo(() => indexFolders(rows ?? [], sort), [rows, sort])
  const crumbs = useMemo(() => tree.ancestors(current), [tree, current])
  const folder = current ? tree.byId.get(current) : undefined

  function navigate(id: string | null, replace = false) {
    if (replace) history.replaceState(null, '', path(id))
    else if (id !== current) history.pushState(null, '', path(id))
    if (!replace) setMissing(false)
    setCurrent(id)
  }

  useEffect(() => {
    if (!rows) return
    if (current !== null && current !== root && !folder) {
      setMissing(true)
      navigate(root, true)
      return
    }
    setExpanded(previous => new Set([...previous, root, ...crumbs.map(row => row.id)]))
  }, [rows, current, crumbs, folder])

  function sessionChanged(reason: unknown) {
    if (!sessionError(reason)) return false
    pending.current?.abort()
    writer.current?.abort()
    setRows(undefined)
    setAction(undefined)
    setFailed(true)
    void refresh()
    return true
  }

  async function fetchFolders(keepVisible = false) {
    if (!tag) return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setFailed(false)
    if (!keepVisible) setRows(undefined)
    try {
      const data = await request<{ folders: Folder[] }>(endpoint, {
        headers: { 'X-GoFurry-Session': tag },
        signal: controller.signal,
      })
      if (!controller.signal.aborted) setRows(data.folders)
    } catch (reason) {
      if (!controller.signal.aborted && !sessionChanged(reason)) {
        if (keepVisible) setError('unavailable')
        else {
          setRows(undefined)
          setFailed(true)
        }
      }
    }
  }

  const load = async () => {
    if (!writer.current) await fetchFolders()
  }

  useEffect(() => {
    if (!tag) return
    function back() {
      setMissing(false)
      setCurrent(selection())
      setAction(undefined)
    }
    window.addEventListener('popstate', back)
    let mounted = true
    queueMicrotask(() => {
      if (mounted) void load()
    })
    return () => {
      mounted = false
      pending.current?.abort()
      writer.current?.abort()
      window.removeEventListener('popstate', back)
    }
  }, [tag])

  function open(next?: Action) {
    if (saving) return
    if (next?.kind === 'create') {
      const path = tree.ancestors(next.parent)
      setExpanded(previous => new Set([...previous, root, ...path.map(row => row.id)]))
    }
    setMissing(false)
    setError('')
    setAction(next)
  }

  async function save(value: string, move?: { folder: Folder; placement: FolderMove }) {
    const operation = move ? { kind: 'move' as const, folder: move.folder } : action
    if (!tag || !operation || writer.current || !rows) return
    setSaving(true)
    setError('')
    const controller = new AbortController()
    pending.current?.abort()
    writer.current = controller
    if (move) setRows(predictMove(rows, move.folder, move.placement))
    try {
      if (operation.kind === 'create') {
        await write(tag, endpoint, 'POST', { name: value, parent_id: operation.parent }, controller.signal)
        if (!controller.signal.aborted && current === null && selection() === null) navigate(root)
      } else {
        const target = endpoint + '/' + operation.folder.id
        if (operation.kind === 'delete') {
          await write(tag, target, 'DELETE', undefined, controller.signal)
          if (
            !controller.signal.aborted &&
            tree.ancestors(selection()).some(row => row.id === operation.folder.id)
          ) {
            navigate(operation.folder.parent_id ?? root, true)
          }
        } else {
          const data =
            operation.kind === 'rename'
              ? { name: value }
              : (move?.placement ?? { parent_id: value === root ? null : value })
          await write(tag, target, 'PATCH', data, controller.signal)
        }
      }
      if (!controller.signal.aborted) {
        setAction(undefined)
        if (operation.kind === 'move' && operation.folder.parent_id !== (value === root ? null : value)) {
          setExpanded(prev => new Set([...prev, root, ...tree.ancestors(value).map(row => row.id)]))
        }
        // Keep the query, editor context and loaded pages mounted while updating the tree.
        await fetchFolders(true)
      }
    } catch (reason) {
      if (controller.signal.aborted || sessionChanged(reason)) return
      if (move) setRows(rows)
      if (reason instanceof AccountError && reason.status === 404) {
        setMissing(true)
        setAction(undefined)
        await fetchFolders(true)
      } else if (move) {
        await fetchFolders(true)
        if (!controller.signal.aborted)
          setError(reason instanceof AccountError ? reason.message : 'unavailable')
      } else setError(reason instanceof AccountError ? reason.message : 'unavailable')
    } finally {
      writer.current = null
      setSaving(false)
    }
  }

  function moveFolder(folder: Folder, move: FolderMove) {
    return save(move.parent_id ?? root, { folder, placement: move })
  }
  return {
    tag,
    sort,
    changeSort,
    moveFolder,
    sessionChanged,
    tree,
    folder,
    crumbs,
    current,
    navigate,
    expanded,
    setExpanded,
    loaded: !!rows,
    failed,
    missing,
    load,
    action,
    saving,
    open,
    save,
    error,
  }
}
