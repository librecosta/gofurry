import type { GalleryOptions } from '../../../i18n/galleryPreferences'
export type Folder = { id: string; parent_id: string | null; name: string }
export const root = 'root'
export type FolderSort = GalleryOptions['folderSort']
export type Zone = 'inside' | 'before' | 'after'
export type FolderMove = { parent_id: string | null; before_id?: string; after_id?: string }

export function predictMove(rows: Folder[], folder: Folder, move: FolderMove) {
  const next = rows.filter(row => row.id !== folder.id)
  const anchor = move.before_id ?? move.after_id
  const index = anchor
    ? next.findIndex(row => row.id === anchor && row.parent_id === move.parent_id)
    : next.length
  if (index < 0) return rows
  next.splice(index + (move.after_id ? 1 : 0), 0, { ...folder, parent_id: move.parent_id })
  return next
}

export function indexFolders(rows: Folder[], sort: FolderSort = 'custom') {
  const byId = new Map(rows.map(row => [row.id, row]))
  const children = new Map<string, Folder[]>()
  for (const row of rows) {
    const key = row.parent_id ?? root
    const list = children.get(key) ?? []
    list.push(row)
    children.set(key, list)
  }
  const positions = new Map<string, number>()
  const compare =
    sort === 'custom' ? undefined : new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  for (const list of children.values()) {
    if (compare)
      list.sort(
        (a, b) =>
          compare.compare(a.name, b.name) * (sort === 'name_asc' ? 1 : -1) ||
          (a.id < b.id ? -1 : a.id === b.id ? 0 : 1),
      )
    list.forEach((row, index) => positions.set(row.id, index))
  }
  function neighbor(folder: Folder, shift: number) {
    return children.get(folder.parent_id ?? root)?.[positions.get(folder.id)! + shift]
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
  // Prepare the subtree constraints once at pickup, never on pointermove.
  function plan(folder: Folder) {
    const allowed = destinations(folder)
    return (target: string, zone: Zone): FolderMove | 'same' | null => {
      if (target === folder.id || !byId.has(folder.id)) return null
      if (zone === 'inside') {
        if (target === (folder.parent_id ?? root)) return 'same'
        return allowed(target) ? { parent_id: target === root ? null : target } : null
      }
      const anchor = byId.get(target)
      if (sort !== 'custom' || !anchor) return null
      if (anchor.parent_id === folder.parent_id) {
        if (neighbor(folder, zone === 'before' ? 1 : -1)?.id === target) return 'same'
      } else if (!allowed(anchor.parent_id ?? root)) return null
      return zone === 'before'
        ? { parent_id: anchor.parent_id, before_id: target }
        : { parent_id: anchor.parent_id, after_id: target }
    }
  }
  return { byId, children, ancestors, descendants, destinations, neighbor, plan }
}

export type FolderTree = ReturnType<typeof indexFolders>

export type Totals = { total_count: number; total_bytes: number }
export type Usage = Totals & { folder_id: string | null }
export function folderUsage(rows: Usage[]) {
  const direct = new Map<string, Totals>()
  const total = { total_count: 0, total_bytes: 0 }
  for (const row of rows) {
    total.total_count += row.total_count
    total.total_bytes += row.total_bytes
    direct.set(row.folder_id ?? root, { total_count: row.total_count, total_bytes: row.total_bytes })
  }
  return { total, direct }
}

// Only walk the requested subtree when its properties are open.
export function properties(tree: FolderTree, usage: ReturnType<typeof folderUsage>, id: string) {
  const direct = usage.direct.get(id) ?? { total_count: 0, total_bytes: 0 }
  const below = tree.descendants(id)
  const total = { total_count: direct.total_count, total_bytes: direct.total_bytes }
  for (const folder of below) {
    const item = usage.direct.get(folder.id)
    if (item) {
      total.total_count += item.total_count
      total.total_bytes += item.total_bytes
    }
  }
  return { direct, total, children: tree.children.get(id)?.length ?? 0 }
}
