import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Dialog } from '@base-ui/react/dialog'
import { useCurrentAccount } from '@gofurry/account'
import { accountText, entryLabel, type AccountEntry, type AccountState } from '@gofurry/account/profile'
import { CookieNotice } from '@gofurry/browser/cookie-notice'
import { CompassIcon } from '@phosphor-icons/react/dist/csr/Compass'
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House'
import { ListIcon } from '@phosphor-icons/react/dist/csr/List'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { AccountMenu, Preferences } from './menus'
import { copy, usePreferences, type Locale } from './preferences'
import symbol from './symbol.svg'
import { Prints } from './prints'
import './workspace.scss'
import { useGallery, type GalleryState } from './folders'
import { Gallery, Library } from './gallery'

function Products({ locale }: { locale: Locale }) {
  const text = copy[locale]
  return <nav aria-label={text.products} className="products">
    <a href={locale === 'zh' ? '/zh' : '/'}><HouseIcon />{text.main}</a>
    <a href="/start/"><CompassIcon />{text.start}</a>
  </nav>
}

function Drawer({ locale, gallery }: { locale: Locale; gallery?: GalleryState }) {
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
        {gallery && <Library gallery={gallery} locale={locale} close={() => setOpen(false)} />}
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
  const href = locale === 'zh' ? '/zh/account' : '/account'
  const account = useCurrentAccount(() => location.assign(href))
  return <Shell key={account.self?.authenticated ? account.self.session_tag : undefined} preferences={preferences} account={account} href={href} />
}

function Shell({ preferences, account, href }: {
  preferences: ReturnType<typeof usePreferences>
  account: ReturnType<typeof useCurrentAccount>
  href: string
}) {
  const { locale } = preferences
  const text = copy[locale]
  const signed = account.state.kind === 'signed'
  const gallery = useGallery(account.self?.authenticated ? account.self.session_tag : undefined, account.refresh)
  return <>
    <header>
      <Drawer locale={locale} gallery={signed ? gallery : undefined} />
      <a className="brand" href="/workspace/" aria-label={text.brand}>
        <img alt="" src={symbol} /><strong>{text.product}</strong>{text.workspace}
      </a>
      <Products locale={locale} />
      <div className="tools">
        <Preferences {...preferences} />
        {signed && <AccountMenu account={account} locale={locale} href={href} />}
      </div>
    </header>
    {account.state.kind === 'signed' ? <Gallery gallery={gallery} locale={locale} /> : <Gate state={account.state} entry={account.entry} locale={locale} />}
    <CookieNotice locale={locale} product="workspace" />
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
