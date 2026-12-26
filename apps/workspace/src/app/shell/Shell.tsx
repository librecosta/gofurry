import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { CompassIcon } from '@phosphor-icons/react/dist/csr/Compass'
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House'
import { ListIcon } from '@phosphor-icons/react/dist/csr/List'
import { SidebarSimpleIcon } from '@phosphor-icons/react/dist/csr/SidebarSimple'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { IconButton } from '../../ui/components/Button'
import { Tooltip } from '../../ui/components/Tooltip'
import { Preferences } from './menus'
import { copy, type usePreferences, type Locale } from '../../i18n/preferences'
import symbol from '../../assets/symbol.svg'
import { follow, overviewPath } from '../routes/navigation'
import styles from './Shell.module.scss'

export type Navigation = (options: { compact: boolean; close?: () => void; expand?: () => void }) => ReactNode
type Settings = ReturnType<typeof usePreferences>
type HeaderProps = { preferences: Settings; account?: ReactNode; navigation?: Navigation; loading?: boolean }

function Products({ locale }: { locale: Locale }) {
  const text = copy[locale]
  return (
    <nav aria-label={text.products} className={styles.products}>
      <a href={locale === 'zh' ? '/zh' : '/'}>
        <HouseIcon />
        {text.main}
      </a>
      <a href="/start/">
        <CompassIcon />
        {text.start}
      </a>
    </nav>
  )
}

function Drawer({ locale, navigation }: { locale: Locale; navigation?: Navigation }) {
  const [open, setOpen] = useState(false)
  const text = copy[locale]
  useEffect(() => {
    if (!open) return
    const desktop = matchMedia('(min-width: 841px)')
    const dismiss = () => {
      if (desktop.matches) setOpen(false)
    }
    desktop.addEventListener('change', dismiss)
    return () => desktop.removeEventListener('change', dismiss)
  }, [open])
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        render={
          <IconButton className={styles.trigger} aria-label={text.navigation}>
            <ListIcon />
          </IconButton>
        }
      />
      <Dialog.Portal>
        <Dialog.Backdrop className="backdrop" />
        <Dialog.Popup data-workspace-drawer="" className={styles.drawer}>
          <div>
            <Dialog.Title>{text.navigation}</Dialog.Title>
            <Dialog.Close
              render={
                <IconButton aria-label={text.close}>
                  <XIcon />
                </IconButton>
              }
            />
          </div>
          {navigation?.({ compact: false, close: () => setOpen(false) })}
          <Products locale={locale} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function Header({ preferences, account, navigation, loading = false }: HeaderProps) {
  const { locale, collapsed } = preferences
  const text = copy[locale]
  return (
    <header
      data-workspace-header=""
      data-compact={(loading || !!navigation) && collapsed}
      className={styles.header}
    >
      <Drawer locale={locale} navigation={navigation} />
      <a className={styles.brand} href={overviewPath} onClick={follow} aria-label={text.brand}>
        <img alt="" src={symbol} />
        <strong>{text.workspace}</strong>
      </a>
      <Products locale={locale} />
      <div className={styles.tools}>{account ?? <Preferences {...preferences} />}</div>
    </header>
  )
}

export function Sidebar({ preferences, navigation }: { preferences: Settings; navigation: Navigation }) {
  const { locale, collapsed, changeSidebar } = preferences
  const text = copy[locale]
  const label = collapsed ? text.expand : text.collapse
  const list = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const offset = useRef(0)
  const id = useId()

  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = collapsed ? 0 : offset.current
  }, [collapsed])

  function expand() {
    toggle.current?.focus({ preventScroll: true })
    changeSidebar(false)
  }

  return (
    <aside className={styles.sidebar} data-compact={collapsed}>
      <div
        id={id}
        ref={list}
        data-sidebar-scroll=""
        className={styles.scroll}
        onScroll={event => {
          if (!collapsed) offset.current = event.currentTarget.scrollTop
        }}
      >
        {navigation({ compact: collapsed, expand })}
      </div>
      <div className={styles.footer}>
        <Tooltip label={label} side="right">
          <IconButton
            ref={toggle}
            aria-label={label}
            aria-expanded={!collapsed}
            aria-controls={id}
            onClick={() => changeSidebar(!collapsed)}
          >
            <SidebarSimpleIcon weight={collapsed ? 'regular' : 'duotone'} />
          </IconButton>
        </Tooltip>
      </div>
    </aside>
  )
}

export function Shell({ children, ...props }: HeaderProps & { children: ReactNode }) {
  return (
    <>
      <Header {...props} />
      {props.navigation ? (
        <div className={styles.layout} data-compact={props.preferences.collapsed}>
          <Sidebar preferences={props.preferences} navigation={props.navigation} />
          {children}
        </div>
      ) : (
        children
      )}
    </>
  )
}
