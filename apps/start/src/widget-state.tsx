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
type State = Preferences & { version: 2; widgets: WidgetId[] }
const key = 'gf-widget-rails:INTL'
const defaults: State = {
  version: 2, widgets: ['tools', 'quick-access'], layout: 'dock', appearance: 'follow',
  floatingPosition: 'bottom-right', sidebarPosition: 'right', autoHide: false, magnification: true,
}

function readState(raw: string | null): State {
  if (!raw || raw.length > 8192) return defaults
  try {
    const value = JSON.parse(raw)
    if (!Array.isArray(value?.widgets)) return defaults
    if (value.version === 1) {
      // Only old installations get Tools automatically. An empty v2 order is intentional.
      return {
        ...defaults, widgets: readWidgetOrder(['tools', ...value.widgets], registeredWidgets),
        layout: value.leftEnabled === false && value.rightEnabled === false ? 'hidden' : 'dock',
      }
    }
    if (value.version !== 2) return defaults
    return {
      version: 2,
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
  try { return readState(localStorage.getItem(key)) } catch { return defaults }
}

type WidgetContext = State & {
  configure: (changes: Partial<Preferences>) => void
  toggleWidget: (id: WidgetId) => void
  reorder: (ids: WidgetId[]) => void
}
const Widgets = createContext<WidgetContext | null>(null)

export function WidgetProvider({ children, preview = false }: { children: ReactNode; preview?: boolean }) {
  const [state, setState] = useState(() => preview ? defaults : load())
  const latest = useRef(state)
  useEffect(() => {
    if (preview) return
    const sync = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return
      latest.current = load()
      setState(latest.current)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [preview])

  const commit = (changes: Partial<State>) => {
    const next = { ...latest.current, ...changes }
    latest.current = next
    setState(next)
    if (!preview) try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Memory-only fallback. */ }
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
