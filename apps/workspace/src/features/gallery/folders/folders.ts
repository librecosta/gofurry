import { useEffect, useMemo, useRef, useState } from 'react'
import { galleryPath } from '../../../app/routes/paths'
import { AccountError, request, write } from '@gofurry/account/client'

export type Folder = { id: string; parent_id: string | null; name: string }
export type Place = 'heading' | 'cards' | 'tree' | 'drawer'
export type Action =
  | { kind: 'create'; place: Place; parent: string | null }
  | { kind: 'rename'; place: Place; folder: Folder }
  | { kind: 'move' | 'delete'; folder: Folder }

const endpoint = 'gallery/folders'
export const root = 'root'
const selection = () => new URLSearchParams(location.search).get('folder')
export const path = (id: string | null) => id === null ? galleryPath : galleryPath + '?folder=' + encodeURIComponent(id)

export function indexFolders(rows: Folder[]) {
  const byId = new Map(rows.map(row => [row.id, row]))
  const children = new Map<string, Folder[]>()
  for (const row of rows) {
    const key = row.parent_id ?? root
    const list = children.get(key) ?? []
    list.push(row)
    children.set(key, list)
  }
  function ancestors(id: string | null) {
    const result: Folder[] = []
    let node = id && byId.get(id)
    while (node) {
      result.unshift(node)
      node = node.parent_id && byId.get(node.parent_id)
    }
    return result
  }
  function descendants(id: string): Folder[] {
    return (children.get(id) ?? []).flatMap(child => [child, ...descendants(child.id)])
  }
  // Moving a branch consumes its entire height at the new destination.
  function destinations(folder: Folder) {
    const branch = [folder, ...descendants(folder.id)]
    const excluded = new Set(branch.map(row => row.id))
    const height = Math.max(...branch.map(row => ancestors(row.id).length)) - ancestors(folder.id).length + 1
    return (id: string) => {
      if (id === (folder.parent_id ?? root) || excluded.has(id)) return false
      if (id !== root && !byId.has(id)) return false
      if (ancestors(id).length + height > 16) return false
      return !children.get(id)?.some(row => row.name.toLowerCase() === folder.name.toLowerCase())
    }
  }
  return { byId, children, ancestors, descendants, destinations }
}

export type FolderTree = ReturnType<typeof indexFolders>
export type GalleryState = ReturnType<typeof useGallery>

export function sessionError(reason: unknown) {
  return reason instanceof AccountError &&
    (reason.status === 401 || reason.status === 403 || reason.message === 'session_changed')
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
  const tree = useMemo(() => indexFolders(rows ?? []), [rows])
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
        headers: { 'X-GoFurry-Session': tag }, signal: controller.signal,
      })
      if (!controller.signal.aborted) setRows(data.folders)
    } catch (reason) {
      if (!controller.signal.aborted && !sessionChanged(reason)) {
        setRows(undefined)
        setFailed(true)
      }
    }
  }

  const load = () => fetchFolders()

  useEffect(() => {
    if (!tag) return
    function back() {
      setMissing(false)
      setCurrent(selection())
      setAction(undefined)
    }
    window.addEventListener('popstate', back)
    let mounted = true
    queueMicrotask(() => { if (mounted) void load() })
    return () => {
      mounted = false
      pending.current?.abort()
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

  async function save(value: string, move?: Folder) {
    const operation = move ? { kind: 'move' as const, folder: move } : action
    if (!tag || !operation || saving) return
    setSaving(true)
    setError('')
    const controller = new AbortController()
    pending.current = controller
    try {
      if (operation.kind === 'create') {
        await write(tag, endpoint, 'POST', { name: value, parent_id: operation.parent }, controller.signal)
        if (!controller.signal.aborted && current === null && selection() === null) navigate(root)
      } else {
        const target = endpoint + '/' + operation.folder.id
        if (operation.kind === 'delete') {
          await write(tag, target, 'DELETE', undefined, controller.signal)
          if (!controller.signal.aborted && tree.ancestors(selection()).some(row => row.id === operation.folder.id)) {
            navigate(operation.folder.parent_id ?? root, true)
          }
        } else {
          const data = operation.kind === 'rename' ? { name: value } : { parent_id: value === root ? null : value }
          await write(tag, target, 'PATCH', data, controller.signal)
        }
      }
      if (!controller.signal.aborted) {
        setAction(undefined)
        // Keep the query, editor context and loaded pages mounted while updating the tree.
        await fetchFolders(true)
      }
    } catch (reason) {
      if (controller.signal.aborted || sessionChanged(reason)) return
      if (reason instanceof AccountError && reason.status === 404) {
        setMissing(true)
        setAction(undefined)
        await load()
      } else if (move) throw reason
      else setError(reason instanceof AccountError ? reason.message : 'unavailable')
    } finally {
      setSaving(false)
    }
  }

  function toggle(id: string) {
    setExpanded(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  return { tag, sessionChanged, tree, folder, crumbs, current, navigate, expanded, setExpanded, toggle, loaded: !!rows, failed, missing, load, action, saving, open, save, error }
}
