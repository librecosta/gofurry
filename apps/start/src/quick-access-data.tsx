import { canCreateShortcut, shortcutID } from './shortcut-id'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

export type QuickSite = { id: string; name: string; url: string }
export const siteLimit = 24
const storageKey = 'gf-quick-access:INTL'

export function siteURL(value: string): URL | null {
  if (value.length > 2048 || /[\p{Cc}\p{Cf}]/u.test(value)) return null
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value.trim()) ? value.trim() : `https://${value.trim()}`)
    return ['http:', 'https:'].includes(url.protocol) && url.hostname && !url.username && !url.password ? url : null
  } catch { return null }
}
export function siteKey(value: string) {
  const url = siteURL(value)
  return url ? url.hostname.replace(/^www\./, '').toLowerCase() + (url.port ? `:${url.port}` : '') : ''
}
function validName(value: unknown): value is string { return typeof value === 'string' && !!value.trim() && [...value].length <= 80 && !/[\p{Cc}\p{Cf}]/u.test(value) }

function readSites(): { sites: QuickSite[]; migrate?: boolean } {
  const sites: QuickSite[] = []
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    const migrate = value?.version === 1
    const entries = migrate ? value.pinned : value?.version === 2 ? value.sites : null
    if (!Array.isArray(entries)) return { sites }
    if (migrate) entries.sort((a, b) => a?.order - b?.order)
    const keys = new Set<string>(), ids = new Set<string>()
    for (const site of entries) {
      if (migrate && (!Number.isSafeInteger(site?.order) || site.order < 0)) continue
      if (!site || typeof site.id !== 'string' || !/^[\w-]{1,80}$/.test(site.id) || ids.has(site.id)
        || !validName(site.name) || typeof site.url !== 'string') continue
      const url = siteURL(site.url)
      const key = siteKey(site.url)
      if (!url || keys.has(key)) continue
      keys.add(key)
      ids.add(site.id)
      sites.push({ id: site.id, name: site.name.trim(), url: url.href })
    }
    // The cap applies only to new additions, never to loading or reordering.
    return { sites, migrate }
  } catch { return { sites } }
}

function persist(sites: QuickSite[]) {
  try { localStorage.setItem(storageKey, JSON.stringify({ version: 2, sites })) } catch { /* Memory-only fallback. */ }
}

type Context = {
  sites: QuickSite[]
  preview: boolean
  canSave: (name: string, url: string, id?: string) => boolean
  save: (name: string, url: string, id?: string) => boolean
  remove: (id: string) => void
  reorder: (sites: QuickSite[]) => void
}
const QuickContext = createContext<Context | null>(null)

export function QuickAccessProvider({ children, previewData }: { children: ReactNode; previewData?: QuickSite[] }) {
  const [sites, setSites] = useState(() => previewData ?? readSites().sites)
  const current = useRef(sites)
  function commit(next: QuickSite[]) {
    current.current = next
    setSites(next)
    if (!previewData) persist(next)
  }
  useEffect(() => {
    if (previewData) return
    const loaded = readSites()
    if (loaded.migrate) persist(loaded.sites)
    const sync = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return
      current.current = readSites().sites
      setSites(current.current)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [previewData])
  const canSave: Context['canSave'] = (name, value, id) => {
    const key = siteKey(value)
    if (!validName(name) || !key || (!id && (!canCreateShortcut() || current.current.length >= siteLimit))) return false
    if (id && !current.current.some(site => site.id === id)) return false
    return !current.current.some(site => site.id !== id && siteKey(site.url) === key)
  }
  const save: Context['save'] = (name, value, id) => {
    if (!canSave(name, value, id)) return false
    const nextID = id ?? shortcutID()
    if (!nextID) return false
    const next = { id: nextID, name: name.trim(), url: siteURL(value)!.href }
    commit(id ? current.current.map(site => site.id === id ? next : site) : [...current.current, next])
    return true
  }
  return <QuickContext value={{ sites, preview: !!previewData, canSave, save,
    remove: id => commit(current.current.filter(site => site.id !== id)),
    reorder: next => {
      const existing = new Set(current.current)
      if (next.length === existing.size && next.every(site => existing.delete(site))) commit(next)
    },
  }}>{children}</QuickContext>
}

export function useQuickAccess() {
  const value = useContext(QuickContext)
  if (!value) throw new Error('QuickAccessProvider is required')
  return value
}
