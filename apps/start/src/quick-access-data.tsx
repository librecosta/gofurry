import { useStartPreferences } from './preferences'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { applyQuickAction, readQuickData, initialData, type QuickData, type QuickAction, type QuickEntry, type QuickSite } from './quick-model'
import { DeferredPanel } from './ui/deferred-panel'

const loadLauncher = () => import('./quick-launcher')

const storageKey = 'gofurry.start.quick-access.v1'

export type Launch = {
  source: 'widget' | 'desktop' | 'settings' | 'gallery'
  trigger?: HTMLElement | null
  folder?: string
  editing?: boolean
  add?: boolean
  edit?: string
  rename?: boolean
}

type ShowSettings = (target?: 'quick' | 'basic' | 'materials' | 'wallpaper') => void

type Context = {
  data: QuickData
  entries: Map<string, QuickEntry>
  iconAttempts: RefObject<Map<string, number>>
  preview: boolean
  previewIcons?: Record<string, string>
  commit: (action: QuickAction) => boolean
  openLauncher: (launch: Launch) => void
  launcher: Launch | null
  settings: RefObject<ShowSettings | null>
}
const QuickContext = createContext<Context | null>(null)

function load() {
  try { return readQuickData(localStorage.getItem(storageKey)) }
  catch { return undefined }
}

export function QuickAccessProvider({ children, previewData, previewIcons }: { children: ReactNode; previewData?: QuickSite[] | QuickData; previewIcons?: Record<string, string> }) {
  const preview = !!previewData
  const { storageWarning } = useStartPreferences()
  const [snapshot, setData] = useState(() => {
    if (!previewData) return load()
    return Array.isArray(previewData) ? initialData(previewData) : previewData
  })
  const readable = useRef(snapshot !== undefined)
  const data = useMemo(() => snapshot ?? initialData([]), [snapshot])
  const current = useRef(data)
  const [launcher, openLauncher] = useState<Launch | null>(null)
  const iconAttempts = useRef(new Map<string, number>())
  const settings = useRef<ShowSettings | null>(null)
  const entries = useMemo(() => new Map([...data.sites, ...data.folders].map(item => [item.id, item])), [data])

  function commit(action: QuickAction) {
    const next = applyQuickAction(current.current, action)
    if (next === current.current) return false
    current.current = next
    setData(next)
    if (!preview) {
      if (!readable.current) storageWarning()
      else try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { storageWarning() }
    }
    return true
  }
  useEffect(() => {
    if (preview) return
    const sync = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return
      const saved = load()
      if (!saved) return
      readable.current = true
      current.current = saved
      setData(current.current)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [preview])
  return <QuickContext value={{ data, entries, iconAttempts, preview, previewIcons, commit, launcher, openLauncher, settings }}>
    {children}
    <DeferredPanel open={!!launcher} load={loadLauncher} close={() => openLauncher(null)}>
      {({ QuickLauncher }) => <QuickLauncher close={() => openLauncher(null)} />}
    </DeferredPanel>
  </QuickContext>
}

export function useQuickAccess() {
  const value = useContext(QuickContext)
  if (!value) throw new Error('QuickAccessProvider is required')
  return value
}
