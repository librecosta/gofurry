import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useCurrentAccount } from '@gofurry/account'
import { accountText, entryLabel, type AccountEntry, type AccountState } from '@gofurry/account/profile'
import { CookieNotice } from '@gofurry/browser/cookie-notice'
import { copy, usePreferences, type Locale } from '../i18n/preferences'
import { Prints } from '../ui/prints'
import { Overview, Directory } from '../features/overview/Overview'
import { AccountMenu } from './shell/menus'
import { Shell, type Navigation } from './shell/Shell'
import { useRoute } from './routes/navigation'

const GallerySession = lazy(() => import('../features/gallery/GallerySession'))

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

export function App() {
  const preferences = usePreferences()
  const { locale } = preferences
  const href = locale === 'zh' ? '/zh/account' : '/account'
  const account = useCurrentAccount(() => location.assign(href))
  return <Session key={account.self?.authenticated ? account.self.session_tag : undefined}
    account={account} href={href} preferences={preferences} />
}

function Session({ account, preferences, href }: {
  account: ReturnType<typeof useCurrentAccount>
  preferences: ReturnType<typeof usePreferences>
  href: string
}) {
  const { locale } = preferences
  const gallery = useRoute()
  const [visited, setVisited] = useState(gallery)
  if (gallery && !visited) setVisited(true)
  const menu = <AccountMenu account={account} locale={locale} href={href} />
  const page = (navigation: Navigation, content: ReactNode) =>
    <Shell preferences={preferences} account={menu} navigation={navigation}>{content}</Shell>

  return <>
    {account.state.kind !== 'signed' ?
      <Shell preferences={preferences}><Gate state={account.state} entry={account.entry} locale={locale} /></Shell>
      : <>
        {!gallery && page(close => <Directory locale={locale} close={close} />, <Overview locale={locale} />)}
        {visited && account.self?.authenticated &&
          <Suspense fallback={null}>
            <GallerySession key={account.self.session_tag} tag={account.self.session_tag}
              refresh={account.refresh} locale={locale} active={gallery} page={page} />
          </Suspense>}
      </>}
    <CookieNotice locale={locale} product="workspace" />
  </>
}
