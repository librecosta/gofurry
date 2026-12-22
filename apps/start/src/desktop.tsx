import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Menu } from '@base-ui/react/menu'
import { AnimatePresence } from 'motion/react'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { PaletteIcon } from '@phosphor-icons/react/dist/csr/Palette'
import { GearSixIcon } from '@phosphor-icons/react/dist/csr/GearSix'
import { EyeSlashIcon } from '@phosphor-icons/react/dist/csr/EyeSlash'
import { EyeIcon } from '@phosphor-icons/react/dist/csr/Eye'
import { DesktopMenuOpen, dragSelector } from './desktop-input'
import { useStartPreferences } from './preferences'
import { mainLink } from './navigation'
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House'
import { useStartMessages } from './messages'
import { useQuickMessages } from './quick-access-messages'
import { useQuickAccess } from './quick-access-data'
import { siteLimit } from './quick-model'
import { canCreateShortcut } from './shortcut-id'
import { StartMenuItem, StartMenuPopup, StartMenuSeparator } from './ui/overlays'
import overlay from './ui/overlays.module.scss'
import styles from './page.module.scss'

type Point = { x: number; y: number }

export function Desktop({ children, wake }: { children: ReactNode; wake: RefObject<(() => void) | null> }) {
  const desktop = useRef<HTMLDivElement>(null)
  const [point, setPoint] = useState<Point | null>(null)
  const [clean, setClean] = useState(false)
  const { data, openLauncher, settings } = useQuickAccess()
  const { searchMode, preview, locale } = useStartPreferences()
  const m = useStartMessages(), q = useQuickMessages()

  useEffect(() => {
    const surface = desktop.current!
    function context(event: MouseEvent) {
      const target = event.target
      if (!(target instanceof Element) || event.defaultPrevented) return
      if (preview && !surface.contains(target)) return
      if (document.querySelector(dragSelector)) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      if (target.closest('input, textarea, [contenteditable]:not([contenteditable=false]), [data-quick-tile]')) {
        setPoint(null)
        return
      }
      const selection = window.getSelection()
      if (selection && !selection.isCollapsed && selection.containsNode(target, true)) return
      event.preventDefault()
      if (!surface.contains(target) || target.closest('button, a, [data-start-widgets], [data-search-panel]')) return
      setPoint({ x: event.clientX, y: event.clientY })
    }
    function key(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return
      if (clean && event.key === 'Escape') {
        event.preventDefault()
        setPoint(null)
        setClean(false)
        return
      }
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
      if (document.querySelector(dragSelector)) { event.preventDefault(); return }
      const target = event.target
      if (!(target instanceof HTMLElement) || target.isContentEditable || target.closest('input, textarea, [data-quick-tile]')) return
      if (!surface.contains(target) && (preview || target !== document.body)) return
      event.preventDefault()
      if (target.closest('[data-start-widgets]')) return
      const rect = target.getBoundingClientRect()
      setPoint({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
    }
    document.addEventListener('contextmenu', context, true)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('contextmenu', context, true)
      document.removeEventListener('keydown', key)
    }
  }, [clean, preview])

  function view(value: boolean) {
    setClean(value)
    if (value) queueMicrotask(() => desktop.current?.focus({ preventScroll: true }))
  }
  const anchor = point && { getBoundingClientRect: () => new DOMRect(point.x, point.y, 0, 0) }
  return <div ref={desktop} className={styles.desktop} tabIndex={clean ? -1 : undefined} data-clean-view={clean || undefined}
    onPointerUp={event => {
      if (clean && !point && event.pointerType === 'touch' && event.target === desktop.current) view(false)
    }}>
    <div className={styles.controls} inert={clean} aria-hidden={clean || undefined}
      onFocusCapture={clean ? () => desktop.current?.focus({ preventScroll: true }) : undefined}>
      <DesktopMenuOpen value={!!point}>{children}</DesktopMenuOpen>
    </div>
    <Menu.Root modal={false} open={!!point} onOpenChange={open => { if (!open) setPoint(null) }}>
      <AnimatePresence>{anchor && <Menu.Portal keepMounted>
        <Menu.Positioner anchor={anchor} positionMethod="fixed" align="start" sideOffset={2} collisionPadding={8} className={overlay.positioner}>
          <StartMenuPopup data-desktop-menu aria-label={m.desktop.label} finalFocus={false} className={overlay.context}>
            {clean ? <StartMenuItem onClick={() => view(false)}><EyeIcon />{m.desktop.exit}</StartMenuItem> : <>
              {searchMode !== 'hidden' && <StartMenuItem onClick={() => queueMicrotask(() => wake.current?.())}><MagnifyingGlassIcon />{q.search}</StartMenuItem>}
              <StartMenuItem onClick={() => window.location.assign(mainLink('/', locale))}><HouseIcon />{m.openHome}</StartMenuItem>
              <StartMenuItem onClick={() => openLauncher({ source: 'desktop' })}><SquaresFourIcon />{q.launcher}</StartMenuItem>
              <StartMenuItem disabled={data.sites.length >= siteLimit || !canCreateShortcut()}
                onClick={() => openLauncher({ source: 'desktop', add: true })}><PlusIcon />{m.desktop.add}</StartMenuItem>
              <StartMenuSeparator />
              <StartMenuItem onClick={() => settings.current?.('wallpaper')}><ImageIcon />{m.desktop.wallpaper}</StartMenuItem>
              <StartMenuItem onClick={() => settings.current?.('materials')}><PaletteIcon />{m.desktop.appearance}</StartMenuItem>
              <StartMenuItem onClick={() => settings.current?.('basic')}><GearSixIcon />{m.settings}</StartMenuItem>
              <StartMenuSeparator />
              <StartMenuItem onClick={() => view(true)}><EyeSlashIcon />{m.desktop.clean}</StartMenuItem>
            </>}
          </StartMenuPopup>
        </Menu.Positioner>
      </Menu.Portal>}</AnimatePresence>
    </Menu.Root>
  </div>
}
