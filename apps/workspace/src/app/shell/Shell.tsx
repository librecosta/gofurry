import { useState, type ReactNode } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { CompassIcon } from '@phosphor-icons/react/dist/csr/Compass'
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House'
import { ListIcon } from '@phosphor-icons/react/dist/csr/List'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { IconButton } from '../../ui/components/Button'
import { Preferences } from './menus'
import { copy, type usePreferences, type Locale } from '../../i18n/preferences'
import symbol from '../../assets/symbol.svg'
import { follow, overviewPath } from '../routes/navigation'
import styles from './Shell.module.scss'

export type Navigation = (close?: () => void) => ReactNode

type HeaderProps = {
  preferences: ReturnType<typeof usePreferences>
  account?: ReactNode
  navigation?: Navigation
}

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
          {navigation?.(() => setOpen(false))}
          <Products locale={locale} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function Header({ preferences, account, navigation }: HeaderProps) {
  const { locale } = preferences
  const text = copy[locale]
  return (
    <header data-workspace-header="" className={styles.header}>
      <Drawer locale={locale} navigation={navigation} />
      <a className={styles.brand} href={overviewPath} onClick={follow} aria-label={text.brand}>
        <img alt="" src={symbol} />
        <strong>{text.product}</strong>
        {text.workspace}
      </a>
      <Products locale={locale} />
      <div className={styles.tools}>
        <Preferences {...preferences} />
        {account}
      </div>
    </header>
  )
}

export function Sidebar({ children }: { children: ReactNode }) {
  return <aside className={styles.sidebar}>{children}</aside>
}

export function Shell({ children, ...props }: HeaderProps & { children: ReactNode }) {
  return (
    <>
      <Header {...props} />
      {props.navigation ? (
        <div className={styles.layout}>
          <Sidebar>{props.navigation()}</Sidebar>
          {children}
        </div>
      ) : (
        children
      )}
    </>
  )
}
