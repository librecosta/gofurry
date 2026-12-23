import { useStartPreferences } from './preferences'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { registeredWidgets, type WidgetId } from './widget-catalog'
import { readWidgetOrder, sameWidgetSet, toggleWidgetInOrder } from './widget-order'

export const layouts = ['dock', 'floating', 'sidebar', 'hidden'] as const
export type WidgetLayout = typeof layouts[number]
type Preferences = {
  layout: WidgetLayout
  appearance: 'follow' | 'light' | 'dark'
  floatingPosition: 'bottom-left' | 'bottom-right'
  sidebarPosition: 'left' | 'right'
  autoHide: boolean
  magnification: boolean
}
type State = Preferences & { widgets: WidgetId[] }
const key = 'gofurry.start.widgets.v1'
const defaults: State = {
  widgets: ['tools', 'quick-access'], layout: 'dock', appearance: 'follow',
  floatingPosition: 'bottom-right', sidebarPosition: 'right', autoHide: false, magnification: true,
}

function readState(raw: string | null): State {
  if (!raw || raw.length > 8192) return defaults
  try {
    const value = JSON.parse(raw)
    if (!Array.isArray(value?.widgets)) return defaults
    if (value.version !== undefined) return defaults
    return {
      widgets: readWidgetOrder(value.widgets, registeredWidgets),
      layout: layouts.find(layout => layout === value.layout) ?? 'dock',
      floatingPosition: value.floatingPosition === 'bottom-left' ? 'bottom-left' : 'bottom-right',
      sidebarPosition: value.sidebarPosition === 'left' ? 'left' : 'right',
      appearance: value.appearance === 'dark' || value.appearance === 'light' ? value.appearance : 'follow',
      autoHide: value.autoHide === true,
      magnification: value.magnification !== false,
    }
  } catch { return defaults }
}

function load() {
  try { return readState(localStorage.getItem(key)) } catch { return undefined }
}

type WidgetContext = State & {
  configure: (changes: Partial<Preferences>) => void
  toggleWidget: (id: WidgetId) => void
  reorder: (ids: WidgetId[]) => void
}
const Widgets = createContext<WidgetContext | null>(null)

export function WidgetProvider({ children, preview = false }: { children: ReactNode; preview?: boolean }) {
  const { storageWarning } = useStartPreferences()
  const [state, setState] = useState(() => preview ? defaults : load() ?? defaults)
  const latest = useRef(state)
  useEffect(() => {
    if (preview) return
    const sync = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return
      const snapshot = load()
      if (!snapshot) return
      latest.current = snapshot
      setState(latest.current)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [preview])

  const commit = (changes: Partial<State>) => {
    const next = { ...latest.current, ...changes }
    latest.current = next
    setState(next)
    if (preview) return
    const saved = load()
    if (!saved) return storageWarning()
    try { localStorage.setItem(key, JSON.stringify({ ...saved, ...changes })) } catch { storageWarning() }
  }

  return <Widgets value={{
    ...state,
    configure: commit,
    toggleWidget: id => {
      const { widgets } = latest.current
      const next = toggleWidgetInOrder(widgets, id, registeredWidgets)
      if (next !== widgets) commit({ widgets: next })
    },
    reorder: widgets => {
      if (widgets !== latest.current.widgets && sameWidgetSet(latest.current.widgets, widgets)) commit({ widgets })
    },
  }}>{children}</Widgets>
}

export function useWidgets() {
  const state = useContext(Widgets)
  if (!state) throw new Error('WidgetProvider is required')
  return state
}
