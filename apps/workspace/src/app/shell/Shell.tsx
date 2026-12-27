import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { CompassIcon } from '@phosphor-icons/react/dist/csr/Compass'
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House'
import { ListIcon } from '@phosphor-icons/react/dist/csr/List'
import { IconButton } from '../../ui/actions/Actions'
import { Drawer } from '../../ui/floating/Drawer'
import { NavGroup, NavItem, NavSeparator, SidebarNavigation } from '../../ui/navigation/SidebarNavigation'
import { Preferences } from './menus'
import { copy, type usePreferences, type Locale } from '../../i18n/preferences'
import symbol from '../../assets/symbol.svg'
import { follow, overviewPath } from '../routes/navigation'
import styles from './Shell.module.scss'

export type Navigation = (options: { compact: boolean; close?: () => void; expand?: () => void }) => ReactNode
type Settings = ReturnType<typeof usePreferences>
type HeaderProps = { preferences: Settings; account?: ReactNode; navigation?: Navigation }

function Products({ locale }: { locale: Locale }) {
  const text = copy[locale]
  return (
    <nav aria-label={text.products} className={styles.products}>
      <a href={locale === 'zh' ? '/zh' : '/'}>
        <HouseIcon aria-hidden="true" />
        {text.main}
      </a>
      <a href="/start/">
        <CompassIcon aria-hidden="true" />
        {text.start}
      </a>
    </nav>
  )
}

const mobile = matchMedia('(max-width: 840px)')
function subscribe(listener: () => void) {
  mobile.addEventListener('change', listener)
  return () => mobile.removeEventListener('change', listener)
}
function useMobile() {
  return useSyncExternalStore(subscribe, () => mobile.matches)
}

function NavigationDrawer({ locale, navigation }: { locale: Locale; navigation?: Navigation }) {
  const [open, setOpen] = useState(false)
  const text = copy[locale]
  return (
    <Drawer
      side="left"
      width={300}
      title={text.navigation}
      closeLabel={text.close}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <IconButton aria-label={text.navigation}>
          <ListIcon />
        </IconButton>
      }
    >
      <div data-workspace-drawer="">
        <SidebarNavigation className={styles.mobile} label={text.navigation}>
          {navigation?.({ compact: false, close: () => setOpen(false) })}
          {navigation && <NavSeparator />}
          <NavGroup>
            <NavItem label={text.main} icon={HouseIcon} href={locale === 'zh' ? '/zh' : '/'} />
            <NavItem label={text.start} icon={CompassIcon} href="/start/" />
          </NavGroup>
        </SidebarNavigation>
      </div>
    </Drawer>
  )
}

export function Header({ preferences, account, navigation }: HeaderProps) {
  const isMobile = useMobile()
  const { locale, collapsed } = preferences
  const text = copy[locale]
  return (
    <header
      data-workspace-design=""
      data-surface="shell"
      data-compact={!!account && collapsed}
      className={styles.header}
    >
      {isMobile && <NavigationDrawer locale={locale} navigation={navigation} />}
      <a className={styles.brand} href={overviewPath} onClick={follow} aria-label={text.brand}>
        <img alt="" src={symbol} />
        <strong>{text.workspace}</strong>
      </a>
      {!isMobile && <Products locale={locale} />}
      <div className={styles.tools}>{account ?? <Preferences {...preferences} />}</div>
    </header>
  )
}

export function Sidebar({ preferences, navigation }: { preferences: Settings; navigation: Navigation }) {
  const { locale, collapsed, changeSidebar } = preferences
  const text = copy[locale]
  if (useMobile()) return null
  return (
    <aside data-workspace-design="" data-surface="shell" className={styles.sidebar} data-compact={collapsed}>
      <SidebarNavigation
        label={text.navigation}
        collapsed={collapsed}
        toggleLabels={text}
        className={styles.column}
        onCollapsedChange={changeSidebar}
      >
        {navigation({ compact: collapsed, expand: () => changeSidebar(false) })}
      </SidebarNavigation>
    </aside>
  )
}

export function Shell({ children, ...props }: HeaderProps & { children: ReactNode }) {
  return (
    <>
      <Header {...props} />
      {props.navigation ? (
        <div className={styles.layout}>
          <Sidebar preferences={props.preferences} navigation={props.navigation} />
          {children}
        </div>
      ) : (
        children
      )}
    </>
  )
}
