export type QuickSite = { id: string; name: string; url: string }
export const siteLimit = 24

export function siteURL(value: string): URL | null {
  if (value.length > 2048 || /[\s\\]/u.test(value.trim()) || /[\p{Cc}\p{Cf}]/u.test(value)) return null
  const raw = value.trim()
  if (/^[a-z][a-z\d+.-]*:/i.test(raw) && !/^https?:\/\/[^/?#]/i.test(raw)) return null
  try {
    const url = new URL(/^https?:/i.test(raw) ? raw : 'https://' + raw)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) return null
    // Validate ASCII labels after URL has canonicalized IDNs and IP literals.
    const host = url.hostname.replace(/\.$/, '')
    if (!host.startsWith('[') && (host.length > 253 || !host.split('.').every(label =>
      /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label)))) return null
    return url
  } catch { return null }
}
export function siteKey(value: string) {
  const url = siteURL(value)
  return url ? url.hostname.replace(/^www\./, '').toLowerCase() + (url.port ? `:${url.port}` : '') : ''
}
function validName(value: unknown): value is string { return typeof value === 'string' && !!value.trim() && [...value].length <= 80 && !/[\p{Cc}\p{Cf}]/u.test(value) }

export type QuickFolder = { id: string; name: string; siteIds: string[] }
// Both kinds of entry share an ID namespace, so each order needs only IDs.
export type QuickData = {
  sites: QuickSite[]
  folders: QuickFolder[]
  launcherOrder: string[]
  desktopIds: string[] // Membership only. Position always comes from the launcher.
}
export type QuickEntry = QuickSite | QuickFolder
export const folderLimit = 6

export function validFolderName(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > 1024 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value)) return false
  const text = value.trim()
  if (!/[^\p{Cf}\s]/u.test(text)) return false
  if (typeof Intl.Segmenter === 'function') {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)).length <= 16
  }
  // Firefox before Segmenter: count combining marks, flags and joined emoji with their base.
  return Array.from(text.normalize('NFC').replace(/\p{M}|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}]/gu, '')
    .replace(/\p{Regional_Indicator}{2}/gu, 'x').replace(/(\p{Extended_Pictographic})(?:\u200d\p{Extended_Pictographic})+/gu, 'x')).length <= 16
}

export function initialData(sites: QuickSite[]): QuickData {
  if (sites.length > siteLimit) sites = sites.slice(0, siteLimit)
  const ids = sites.map(site => site.id)
  return { sites, folders: [], launcherOrder: ids, desktopIds: [...ids] }
}

function isID(id: unknown): id is string {
  return typeof id === 'string' && /^[\w-]{1,80}$/.test(id)
}

function ids(value: unknown) {
  return Array.isArray(value) ? value.slice(0, siteLimit + folderLimit).filter((id): id is string => typeof id === 'string') : []
}

export function readQuickData(raw: string | null): QuickData {
  const empty = initialData([])
  if (!raw || raw.length > 256 * 1024) return empty
  try {
    const value = JSON.parse(raw)
    if (value?.version !== undefined || !Array.isArray(value?.sites)) return empty
    const sites: QuickSite[] = []
    const keys = new Set<string>(), taken = new Set<string>()
    const validId = (id: unknown): id is string => isID(id) && !taken.has(id)
    for (const site of value.sites) {
      if (sites.length === siteLimit) break
      if (!validId(site?.id) || !validName(site.name) || typeof site.url !== 'string') continue
      const url = siteURL(site.url), key = siteKey(site.url)
      if (!url || keys.has(key)) continue
      keys.add(key)
      taken.add(site.id)
      sites.push({ id: site.id, name: site.name.trim(), url: url.href })
    }
    const data = initialData(sites)
    const root = new Set(data.launcherOrder)
    for (const folder of Array.isArray(value.folders) ? value.folders : []) {
      if (data.folders.length >= folderLimit) break
      if (!validId(folder?.id) || !validFolderName(folder.name)) continue
      const siteIds = [...new Set(ids(folder.siteIds))].filter(id => root.has(id)).slice(0, siteLimit)
      if (!siteIds.length) continue
      siteIds.forEach(id => root.delete(id))
      taken.add(folder.id)
      data.folders.push({ id: folder.id, name: folder.name.trim(), siteIds })
    }
    for (const folder of data.folders) root.add(folder.id)
    data.launcherOrder = [...ids(value.launcherOrder).filter(id => root.delete(id)), ...root]
    data.desktopIds = [...new Set(ids(value.desktopIds).filter(id => taken.has(id)))]
    return data
  } catch { return empty }
}

export type Order = { kind: 'desktop' } | { kind: 'root' } | { kind: 'folder'; id: string }
export function orderFor(data: QuickData, scope: Order) {
  if (scope.kind === 'desktop') return desktopGroups(data).flatMap(group => group.items)
  if (scope.kind === 'root') return data.launcherOrder
  return data.folders.find(folder => folder.id === scope.id)?.siteIds ?? []
}

export function reordered(order: string[], id: string, index: number) {
  const from = order.indexOf(id)
  if (from < 0 || from === index || !Number.isInteger(index) || index < 0 || index >= order.length) return order
  const next = [...order]
  next.splice(from, 1)
  next.splice(index, 0, id)
  return next
}

// A folder keeps its root slot even when only its members are on the desktop.
function desktopGroups(data: QuickData) {
  const visible = new Set(data.desktopIds)
  const folders = new Map(data.folders.map(f => [f.id, f.siteIds]))
  return data.launcherOrder.map(root => ({
    root, items: [root, ...(folders.get(root) ?? [])].filter(id => visible.has(id)),
  })).filter(group => group.items.length)
}

function moveVisible(slots: string[], visible: string[], id: string, target: string) {
  const moved = reordered(visible, id, visible.indexOf(target))
  const occupied = new Set(visible)
  let index = 0
  return slots.map(item => occupied.has(item) ? moved[index++] : item)
}

// The preview and the drop use the same projected order. Crossing a folder
// boundary moves the entire group, never a site into or out of a folder.
export function desktopMove(data: QuickData, id: string, index: number): { data: QuickData; group?: string[] } {
  const groups = desktopGroups(data)
  const target = groups.flatMap(g => g.items)[index]
  const from = groups.find(g => g.items.includes(id))
  const to = groups.find(g => g.items.includes(target))
  if (!from || !to || id === target) return { data }
  if (from !== to) {
    const launcherOrder = moveVisible(data.launcherOrder, groups.map(g => g.root), from.root, to.root)
    return { data: { ...data, launcherOrder }, group: from.items.length > 1 ? from.items : undefined }
  }
  if (id === from.root || target === from.root) return { data }
  const members = from.items.filter(item => item !== from.root)
  const folders = data.folders.map(f => f.id === from.root
    ? { ...f, siteIds: moveVisible(f.siteIds, members, id, target) } : f)
  return { data: { ...data, folders } }
}

export type QuickAction =
  | { type: 'sort'; scope: Order; id: string; index: number }
  | { type: 'save'; site: QuickSite; create: boolean; folder?: string; desktop: boolean }
  | { type: 'pin'; id: string }
  | { type: 'delete' | 'dissolve'; id: string }
  | { type: 'rename'; id: string; name: string }
  | { type: 'move'; id: string; folder?: string }
  | { type: 'merge'; id: string; target: string; folder: string; name: string }

export function validSite(data: QuickData, name: string, url: string, id?: string) {
  const key = siteKey(url)
  return validName(name) && !!key && (id !== undefined || data.sites.length < siteLimit)
    && !data.sites.some(site => site.id !== id && siteKey(site.url) === key)
}

function pin(order: string[], id: string, enabled: boolean) {
  if (order.includes(id) === enabled) return order
  return enabled ? [...order, id] : order.filter(item => item !== id)
}

// Clear references to a disappearing entry, preserving the order of every survivor.
function remove(data: QuickData, id: string, members: string[] = []): QuickData {
  return {
    ...data, sites: data.sites.filter(site => site.id !== id),
    folders: data.folders.filter(folder => folder.id !== id),
    launcherOrder: data.launcherOrder.flatMap(item => item === id ? members : [item]),
    desktopIds: pin(data.desktopIds, id, false),
  }
}

export function applyQuickAction(data: QuickData, action: QuickAction): QuickData {
  const { sites, folders, launcherOrder, desktopIds } = data
  const exists = (id: string) => sites.some(site => site.id === id) || folders.some(folder => folder.id === id)
  if (action.type === 'save') {
    const { id, name, url } = action.site
    if (action.create ? !isID(id) || exists(id) : !sites.some(site => site.id === id)) return data
    if (!validSite(data, name, url, action.create ? undefined : id)) return data
    const site = { id, name: name.trim(), url: siteURL(url)!.href }
    const next = { ...data, desktopIds: pin(desktopIds, id, action.desktop) }
    if (!action.create) return { ...next, sites: sites.map(item => item.id === id ? site : item) }
    next.sites = [...sites, site]
    if (!action.folder) return { ...next, launcherOrder: [...launcherOrder, id] }
    if (!folders.some(folder => folder.id === action.folder && folder.siteIds.length < siteLimit)) return data
    return { ...next, folders: folders.map(f => f.id === action.folder ? { ...f, siteIds: [...f.siteIds, id] } : f) }
  }
  const { id } = action
  if (!exists(id)) return data
  if (action.type === 'pin') return { ...data, desktopIds: pin(desktopIds, id, !desktopIds.includes(id)) }
  if (action.type === 'sort') {
    const { scope } = action
    if (scope.kind === 'desktop') return desktopMove(data, id, action.index).data
    const order = orderFor(data, scope)
    const next = reordered(order, id, action.index)
    if (order === next) return data
    if (scope.kind === 'root') return { ...data, launcherOrder: next }
    return { ...data, folders: folders.map(f => f.id === scope.id ? { ...f, siteIds: next } : f) }
  }
  const folder = folders.find(f => f.id === id)
  if (folder) {
    if (action.type === 'dissolve') return remove(data, id, folder.siteIds)
    if (action.type !== 'rename' || !validFolderName(action.name)) return data
    return { ...data, folders: folders.map(f => f === folder ? { ...f, name: action.name.trim() } : f) }
  }
  if (action.type === 'merge') {
    const { target, folder, name } = action
    if (id === target || !launcherOrder.includes(id) || !launcherOrder.includes(target)
      || !sites.some(site => site.id === target) || folders.length >= folderLimit || !isID(folder) || exists(folder) || !validFolderName(name)) return data
    return {
      ...data, folders: [...folders, { id: folder, name: name.trim(), siteIds: [target, id] }],
      launcherOrder: launcherOrder.filter(item => item !== id).map(item => item === target ? folder : item),
    }
  }
  if (action.type !== 'move' && action.type !== 'delete') return data
  const parent = folders.find(f => f.siteIds.includes(id))
  const destination = action.type === 'move' ? action.folder : undefined
  if (action.type === 'move' && destination === parent?.id) return data
  if (destination && !folders.some(f => f.id === destination && f.siteIds.length < siteLimit)) return data

  let next: QuickData = {
    ...data,
    folders: folders.map(f => {
      if (f === parent) return { ...f, siteIds: f.siteIds.filter(item => item !== id) }
      if (f.id === destination) return { ...f, siteIds: [...f.siteIds, id] }
      return f
    }),
  }
  if (action.type === 'delete') next = remove(next, id)
  else if (destination) next.launcherOrder = launcherOrder.filter(item => item !== id)
  else if (parent) next.launcherOrder = launcherOrder.flatMap(item => item === parent.id ? [item, id] : [item])
  return parent?.siteIds.length === 1 ? remove(next, parent.id) : next
}
