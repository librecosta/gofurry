import { canWake } from './desktop-input'
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { useStartPreferences } from './preferences'
import { SearchBox } from './search-box'
import { QuickAccess } from './quick-access'
import { desktopLayout, type WorkspaceBounds } from './desktop-layout'
import { useWidgets } from './widget-state'
import styles from './page.module.scss'

export function Workspace({ rememberSearch, wake }: { rememberSearch?: Ref<() => void>; wake?: Ref<() => void> }) {
  const prefs = useStartPreferences()
  const { searchMode, searchLayout, searchPosition, searchHeight, quickAccess, preview, locale } = prefs
  const bar = useWidgets()
  const clock = searchLayout === 'search-clock'

  const [show, setShow] = useState(() => !preview && !!document.activeElement?.hasAttribute('data-start-draft'))
  const typing = searchMode === 'typing'
  const awake = typing && show
  const slot = useRef<HTMLDivElement>(null)
  const [bounds, setBounds] = useState<WorkspaceBounds>()
  useLayoutEffect(() => {
    const node = slot.current!, page = node.parentElement!
    const viewport = page.parentElement!
    const actions = viewport.querySelector<HTMLElement>('[data-start-actions]')
    const header = actions?.parentElement
    const logo = header?.querySelector<HTMLElement>('[data-start-logo]')?.parentElement
    const platforms = !typing && node.querySelector<HTMLElement>('[data-desktop-platforms]')
    function measure() {
      const style = getComputedStyle(page)
      const x = header?.offsetLeft ?? 0, y = header?.offsetTop ?? 0
      const next = desktopLayout({
        width: page.clientWidth, height: page.clientHeight,
        margin: parseFloat(style.paddingLeft), safeBottom: parseFloat(style.paddingBottom),
        preferredTop: parseFloat(style.paddingTop),
        logo: { x, y, width: logo?.offsetWidth ?? 0, height: logo?.offsetHeight ?? 0 },
        actions: { width: actions?.offsetWidth ?? 0, height: actions?.offsetHeight ?? 0 },
        platforms: platforms ? { width: platforms.offsetWidth, height: platforms.offsetHeight } : { width: 0, height: 0 },
      }, prefs, preview && !viewport.querySelector('[data-start-widgets]') ? { ...bar, layout: 'hidden' } : bar, locale === 'zh')
      viewport.style.setProperty('--toolbar-x', next.toolbar.x - x + 'px')
      viewport.style.setProperty('--toolbar-y', next.toolbar.y - y + 'px')
      viewport.style.setProperty('--rail-top', next.railTop + 'px')
      viewport.style.setProperty('--rail-bottom', next.railBottom + 'px')
      setBounds(next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(page)
    if (actions) observer.observe(actions)
    if (logo) observer.observe(logo)
    if (platforms) observer.observe(platforms)
    return () => observer.disconnect()
  }, [prefs, bar, typing, locale, preview])

  const origin = useRef<HTMLElement | null>(null)

  function open() {
    if (searchMode === 'hidden') return
    if (!typing || awake) {
      slot.current?.querySelector('input')?.focus({ preventScroll: true })
      return
    }
    const focused = document.activeElement
    origin.current = focused instanceof HTMLElement && slot.current?.closest('[data-start-page]')?.contains(focused) ? focused : null
    // Focus the real field before the browser delivers text, IME or paste.
    flushSync(() => setShow(true))
    const input = slot.current?.querySelector('input')
    input?.focus({ preventScroll: true })
    input?.select()
  }
  function close() {
    setShow(false)
    if (origin.current?.isConnected) origin.current.focus({ preventScroll: true })
    else if (document.activeElement instanceof HTMLElement && slot.current?.contains(document.activeElement)) document.activeElement.blur()
  }
  useImperativeHandle(wake, () => open)
  useLayoutEffect(() => {
    if (preview) return
    document.dispatchEvent(new Event('start:mounted'))
    const draft = document.querySelector<HTMLInputElement>('[data-start-draft]')
    if (!draft) return
    if (!typing) { draft.remove(); return }
    const handoff = () => queueMicrotask(() => {
      if (document.activeElement !== draft || !slot.current) return
      const { value, selectionStart, selectionEnd } = draft
      open()
      const field = slot.current?.querySelector('input')
      if (!field || field !== document.activeElement) return
      field.setRangeText(value, 0, field.value.length, 'end')
      field.setSelectionRange(selectionStart, selectionEnd)
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const cancel = (event: FocusEvent) => {
      if (document.activeElement !== draft && event.relatedTarget !== slot.current?.querySelector('input')) setShow(false)
    }
    if (draft.hasAttribute('data-composing')) {
      draft.addEventListener('compositionend', handoff, { once: true })
      draft.addEventListener('blur', cancel)
      return () => {
        draft.removeEventListener('compositionend', handoff)
        draft.removeEventListener('blur', cancel)
      }
    }
    handoff()
  }, [preview, typing])
  useLayoutEffect(() => {
    if (!typing) { setShow(false); return }
    if (awake || preview && !slot.current?.closest('[data-start-page]')) return
    function start(event: Event) {
      if (!canWake(event)) return
      open()
    }
    document.addEventListener('keydown', start)
    document.addEventListener('compositionstart', start)
    document.addEventListener('paste', start)
    return () => {
      document.removeEventListener('keydown', start)
      document.removeEventListener('compositionstart', start)
      document.removeEventListener('paste', start)
    }
  }, [typing, awake, preview])

  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const node = slot.current!
    if (!viewport || preview) return
    function fit() {
      const focused = document.activeElement?.matches('input[name=q]')
      const bottom = viewport!.height + viewport!.offsetTop
      const y = node.getBoundingClientRect().top
      const shift = focused ? Math.max(0, Math.min(y - viewport!.offsetTop - 8, y + searchHeight + (searchPosition === 'bottom' ? 8 : 106) - bottom)) : 0
      node.style.setProperty('--keyboard-offset', shift + 'px')
      const room = searchPosition === 'bottom' ? y - shift - viewport!.offsetTop : bottom - y + shift - searchHeight
      node.style.setProperty('--suggestion-room', room - 16 + 'px')
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    node.addEventListener('focusin', fit)
    node.addEventListener('focusout', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
      node.removeEventListener('focusin', fit)
      node.removeEventListener('focusout', fit)
    }
  }, [preview, searchHeight, searchPosition, awake, bounds?.formTop])

  const pair = bounds?.pair
  const shift = pair && pair.clock && !pair.stack
  const position = bounds && {
    // Leave the unrestricted field fluid even before ResizeObserver runs.
    top: bounds.formTop === bounds.preferredTop ? undefined : bounds.formTop,
    '--row-limit': bounds.maxWidth < bounds.width - bounds.margin * 2 ? bounds.maxWidth + 'px' : undefined,
    '--field-width': clock || bounds.pair.field < Math.min(bounds.width - bounds.margin * 2, prefs.searchWidth)
      ? bounds.pair.field + 'px' : undefined,
    '--clock-width': bounds.pair.clock + 'px',
    '--clock-shift': (shift ? (pair.field + 10) / 2 : 0) + 'px',
    '--field-shift': (shift ? -(pair.clock + 10) / 2 : 0) + 'px',
    '--clock-rise': (pair?.stack ? -searchHeight - 8 : 0) + 'px',
  } as React.CSSProperties

  return <main className={styles.page} data-position={searchPosition} data-awake={awake || undefined}
    style={{ '--form-height': searchHeight + 'px' } as React.CSSProperties}>
    {awake && <div className={styles.shade} onPointerDown={close} />}
    <div data-search-slot ref={slot} className={styles.slot} style={position}
      data-clock={clock ? pair?.mode : undefined} data-solo={clock && typing && !awake || undefined} data-temporary={typing || undefined}
      onKeyDownCapture={event => {
        if (awake && event.key === 'Escape' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
          event.preventDefault()
          close()
        }
      }}>
      {searchMode !== 'hidden' && <div className={styles.layer} hidden={!clock && typing && !awake}
        onBlur={event => { if (awake && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setShow(false) }}>
        <SearchBox rememberSearch={rememberSearch} wakeClock={typing && clock ? open : undefined} solo={clock && typing && !awake} />
      </div>}
    </div>
    {quickAccess && bounds && <QuickAccess bounds={bounds} />}
  </main>
}
