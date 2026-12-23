import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Dialog } from '@base-ui/react/dialog'
import { useCurrentAccount } from '@gofurry/account'
import { accountText, entryLabel, type AccountEntry, type AccountState } from '@gofurry/account/profile'
import { CookieNotice } from '@gofurry/browser/cookie-notice'
import { CompassIcon } from '@phosphor-icons/react/dist/csr/Compass'
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { ListIcon } from '@phosphor-icons/react/dist/csr/List'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { AccountMenu, Preferences } from './menus'
import { copy, usePreferences, type Locale } from './preferences'
import symbol from './symbol.svg'
import { Prints } from './prints'
import './workspace.scss'

function Products({ locale }: { locale: Locale }) {
  const text = copy[locale]
  return <nav aria-label={text.products} className="products">
    <a href={locale === 'zh' ? '/zh' : '/'}><HouseIcon />{text.main}</a>
    <a href="/start/"><CompassIcon />{text.start}</a>
  </nav>
}

function Library({ locale, close }: { locale: Locale; close?: () => void }) {
  const text = copy[locale]
  return <nav aria-label={text.navigation} className="library">
    <a href="/workspace/" aria-current="page" onClick={close}><ImagesSquareIcon weight="duotone" />{text.gallery}</a>
  </nav>
}

function Drawer({ locale, signed }: { locale: Locale; signed: boolean }) {
  const [open, setOpen] = useState(false)
  const text = copy[locale]
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger className="drawer-trigger" aria-label={text.navigation}><ListIcon /></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Backdrop className="backdrop" />
      <Dialog.Popup className="drawer">
        <div>
          <Dialog.Title>{text.navigation}</Dialog.Title>
          <Dialog.Close aria-label={text.close}><XIcon /></Dialog.Close>
        </div>
        {signed && <Library locale={locale} close={() => setOpen(false)} />}
        <Products locale={locale} />
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
}

function Gate({ state, entry, locale }: { state: Exclude<AccountState, { kind: 'signed' }>; entry: AccountEntry; locale: Locale }) {
  const text = copy[locale]
  const heading = state.kind === 'error' ? text[state.reason ?? 'error'] : text[state.kind]
  return <main className="gate">
    <div className="message">
      <Prints />
      <h1 aria-live="polite">{heading}</h1>
      {state.kind === 'guest' && <p>{text.guestHint}</p>}
      {state.kind === 'recover' && <p>{text.recoveryHint}</p>}
      {state.kind !== 'checking' && <button onClick={entry.onSignIn}>
        {state.kind === 'recover' ? accountText[locale].account : entryLabel(entry, locale)}
      </button>}
    </div>
  </main>
}

function App() {
  const preferences = usePreferences()
  const { locale } = preferences
  const text = copy[locale]
  const href = locale === 'zh' ? '/zh/account' : '/account'
  const account = useCurrentAccount(() => location.assign(href))
  const signed = account.state.kind === 'signed'
  return <>
    <header>
      <Drawer locale={locale} signed={signed} />
      <a className="brand" href="/workspace/" aria-label={text.brand}>
        <img alt="" src={symbol} /><strong>{text.product}</strong>{text.workspace}
      </a>
      <Products locale={locale} />
      <div className="tools">
        <Preferences {...preferences} />
        {signed && <AccountMenu key={account.self?.session_tag} account={account} locale={locale} href={href} />}
      </div>
    </header>
    {account.state.kind === 'signed' ? <div className="layout">
      <aside><Library locale={locale} /></aside>
      <main>
        <div className="heading"><h1>{text.gallery}</h1><span><LockSimpleIcon />{text.private}</span></div>
        <div className="message">
          <Prints />
          <h2>{text.empty}</h2>
          <p>{text.hint}</p>
        </div>
      </main>
    </div> : <Gate state={account.state} entry={account.entry} locale={locale} />}
    <CookieNotice locale={locale} product="workspace" />
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
