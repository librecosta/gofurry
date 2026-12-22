import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { useStartPreferences } from './preferences'
import { SearchBox } from './search-box'
import { QuickAccess } from './quick-access'
import type { WorkspaceBounds } from './quick-layout'
import styles from './page.module.scss'

export function Workspace({ rememberSearch, wake }: { rememberSearch?: Ref<() => void>; wake?: Ref<() => void> }) {
  const { searchMode, searchPosition, searchHeight, quickAccess, preview } = useStartPreferences()
  const [show, setShow] = useState(false)
  const typing = searchMode === 'typing'
  const awake = typing && show
  const slot = useRef<HTMLDivElement>(null)
  const [bounds, setBounds] = useState<WorkspaceBounds>()
  useLayoutEffect(() => {
    const node = slot.current!, page = node.parentElement!
    const viewport = page.parentElement!
    function measure() {
      const style = getComputedStyle(page)
      const width = page.clientWidth, height = page.clientHeight
      const searchTop = node.offsetTop, footprint = node.offsetHeight
      const form = node.querySelector('form'), platforms = node.querySelector<HTMLElement>('[data-desktop-platforms]')
      const searchLeft = (width - Math.max(form?.offsetWidth ?? 0, platforms?.offsetWidth ?? 0)) / 2
      const head = parseFloat(style.scrollPaddingTop)
      const margin = parseFloat(style.paddingLeft)
      const clearance = footprint && searchLeft < margin + 72 ? searchTop + footprint + 8 : head
      viewport.style.setProperty('--rail-clearance', clearance + 'px')
      setBounds({ width, height, margin, head, safeBottom: parseFloat(style.paddingBottom), searchTop, searchHeight: footprint, searchLeft })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(page)
    observer.observe(node)
    const form = node.querySelector('form')
    if (form && searchMode === 'visible') observer.observe(form)
    return () => observer.disconnect()
  }, [searchMode, searchPosition, searchHeight, quickAccess])

  const origin = useRef<HTMLElement | null>(null)

  function open() {
    if (!typing || awake) return
    origin.current = document.activeElement as HTMLElement | null
    // Focus the real field before the browser delivers text, IME or paste.
    flushSync(() => setShow(true))
    const input = slot.current?.querySelector('input')
    input?.focus({ preventScroll: true })
    input?.select()
  }
  function close() {
    setShow(false)
    origin.current?.focus({ preventScroll: true })
  }
  useImperativeHandle(wake, () => open)
  useEffect(() => {
    if (!typing) { setShow(false); return }
    if (awake || preview) return
    function start(event: Event) {
      if (event.defaultPrevented || (event.target !== document.body && event.target !== document.documentElement)) return
      if (document.body.isContentEditable || document.querySelector('[role="dialog"], [role="menu"], [aria-modal="true"], dialog[open]')) return
      if (event instanceof KeyboardEvent) {
        if (event.metaKey || (event.ctrlKey || event.altKey) && !event.getModifierState('AltGraph')) return
        if (event.key !== 'Dead' && event.keyCode !== 229 && [...event.key].length !== 1) return
      }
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
      const focused = node.contains(document.activeElement)
      const bottom = viewport!.height + viewport!.offsetTop
      const y = node.getBoundingClientRect().top
      const shift = focused ? Math.max(0, Math.min(y - viewport!.offsetTop - 8, y + searchHeight + 106 - bottom)) : 0
      node.style.setProperty('--keyboard-offset', shift + 'px')
      node.style.setProperty('--suggestion-room', bottom - y + shift - searchHeight - 16 + 'px')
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
  }, [preview, searchHeight, searchPosition, awake])

  return <main className={styles.page} data-position={searchPosition} data-awake={awake || undefined}
    style={{ '--form-height': searchHeight + 'px' } as React.CSSProperties}>
    {awake && <div className={styles.shade} onPointerDown={close} />}
    <div data-search-slot ref={slot} className={styles.slot} data-temporary={typing || undefined}
      onKeyDownCapture={event => {
        if (awake && event.key === 'Escape' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
          event.preventDefault()
          close()
        }
      }}>
      {searchMode !== 'hidden' && <div className={styles.layer} hidden={typing && !awake}
        onBlur={event => { if (awake && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setShow(false) }}>
        <SearchBox rememberSearch={rememberSearch} />
      </div>}
    </div>
    {quickAccess && bounds && <QuickAccess bounds={bounds} />}
  </main>
}
