import { browserLocale } from './i18n'
import { clockLayout, dockClearance, searchSpace } from './search-layout'
import { loginDraft, resolvePlatform, submitSearch } from './search-platforms'

function read(key: string) {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}

function boot() {
  if (location.pathname.includes('/lab/')) return
  const root = document.documentElement
  const prefs = read('gofurry.start.preferences.v1') ?? {}
  const { themePreference, colorTheme, startMaterial } = prefs
  if (themePreference === 'dark' || themePreference === 'light') {
    root.dataset.themePreference = themePreference
    document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')!.content = themePreference
  }
  if (typeof colorTheme === 'string') root.dataset.startColorTheme = colorTheme
  if (typeof startMaterial === 'string') root.dataset.startMaterial = startMaterial
  if (prefs.searchMode !== 'typing') return

  const events = ['keydown', 'compositionstart', 'paste']
  function wake(event: Event) {
    if (!document.body || event.defaultPrevented || !document.hasFocus() ||
        !(event.target instanceof HTMLElement) || event.target.isContentEditable ||
        event.target !== document.body && event.target !== root) return
    if (event instanceof KeyboardEvent && (event.metaKey ||
        (event.ctrlKey || event.altKey) && !event.getModifierState('AltGraph') ||
        event.keyCode !== 229 && event.key !== 'Dead' && [...event.key].length !== 1)) return

    const field = document.createElement('input')
    field.type = 'search'
    field.autocomplete = 'off'
    field.tabIndex = -1
    field.setAttribute('aria-label', 'GoFurry Start')
    field.dataset.startDraft = prefs.searchPosition ?? 'upper'
    const bar = read('gofurry.start.widgets.v1')
    const layout = !Array.isArray(bar?.widgets) ? 'dock' : bar.widgets.length ? bar.layout : 'hidden'
    const { edge, maxWidth } = searchSpace(innerWidth, innerHeight, innerWidth <= 767 ? 16 : 24, layout === 'sidebar')
    const height = [56, 64].includes(prefs.searchHeight) ? prefs.searchHeight : 48
    const pair = clockLayout(maxWidth, {
      searchWidth: [360, 600, 720].includes(prefs.searchWidth) ? prefs.searchWidth : 500,
      searchHeight: height, clockFormat: prefs.clockFormat,
      searchLayout: prefs.searchLayout === 'search-clock' ? 'search-clock' : 'search',
    }, prefs.language === 'zh-Hans' || prefs.language !== 'en' && browserLocale() === 'zh')
    field.style.width = pair.field + 'px'
    field.style.height = height + 'px'
    field.style.fontSize = 16 + (height - 48) / 4 + 'px'
    field.style.marginLeft = (pair.field - pair.width) / 2 + 'px'
    field.style.setProperty('--edge', (layout === 'dock' ? edge : 24) + 'px')
    field.style.setProperty('--clearance', (layout === 'dock' ? dockClearance : 0) + 'px')
    if (prefs.searchShape === 'pill') field.style.borderRadius = '99px'

    // Keep editing and composition native. Navigate during the original user
    // gesture, never replay a pending Enter after React takes ownership.
    field.addEventListener('compositionstart', () => { field.dataset.composing = '' })
    field.addEventListener('compositionend', () => { delete field.dataset.composing })
    field.onkeydown = e => {
      if (e.isComposing || e.keyCode === 229 || field.hasAttribute('data-composing')) return
      if (e.key === 'Escape') field.blur()
      if (e.key !== 'Enter' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
      e.preventDefault()
      let id
      try { id = JSON.parse(sessionStorage.getItem(loginDraft) ?? 'null')?.selection?.id } catch { /* Default engine. */ }
      submitSearch(resolvePlatform(id), field.value, true)
    }
    // Firefox also emits blur when the result tab opens. The field still owns
    // document focus in that case and its text must survive until handoff.
    field.onblur = () => {
      if (document.activeElement !== field) field.remove()
    }
    document.body.append(field)
    field.focus({ preventScroll: true })
  }
  for (const type of events) document.addEventListener(type, wake)
  document.addEventListener('start:mounted', () => {
    for (const type of events) document.removeEventListener(type, wake)
  }, { once: true })
}

boot()
