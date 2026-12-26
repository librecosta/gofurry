import { lazy, Suspense, type ReactNode } from 'react'
import { useCurrentAccount } from '@gofurry/account'
import { accountText, entryLabel, type AccountEntry, type AccountState } from '@gofurry/account/profile'
import { CookieNotice } from '@gofurry/browser/cookie-notice'
import { copy, usePreferences, type Locale } from '../i18n/preferences'
import { Button } from '../ui/components/Button'
import { Prints } from '../ui/prints'
import { Overview, Directory } from '../features/overview/Overview'
import { SignedAccount } from './shell/menus'
import { Shell, type Navigation } from './shell/Shell'
import { useRoute } from './routes/navigation'

const GallerySession = lazy(() => import('../features/gallery/GallerySession'))

function Gate({
  state,
  entry,
  locale,
}: {
  state: Exclude<AccountState, { kind: 'signed' }>
  entry: AccountEntry
  locale: Locale
}) {
  const text = copy[locale]
  const heading = state.kind === 'error' ? text[state.reason ?? 'error'] : text[state.kind]
  return (
    <main className="gate">
      <div className="message">
        <Prints />
        <h1 aria-live="polite">{heading}</h1>
        {state.kind === 'guest' && <p>{text.guestHint}</p>}
        {state.kind === 'recover' && <p>{text.recoveryHint}</p>}
        {state.kind !== 'checking' && (
          <Button variant="primary" onClick={entry.onSignIn}>
            {state.kind === 'recover' ? accountText[locale].account : entryLabel(entry, locale)}
          </Button>
        )}
      </div>
    </main>
  )
}

export function App() {
  const preferences = usePreferences()
  const { locale } = preferences
  const href = locale === 'zh' ? '/zh/account' : '/account'
  const account = useCurrentAccount(() => location.assign(href))
  return (
    <Session
      key={account.self?.authenticated ? account.self.session_tag : undefined}
      account={account}
      href={href}
      preferences={preferences}
    />
  )
}

function Session({
  account,
  preferences,
  href,
}: {
  account: ReturnType<typeof useCurrentAccount>
  preferences: ReturnType<typeof usePreferences>
  href: string
}) {
  const { locale } = preferences
  const { gallery, visited } = useRoute()
  const menu = <SignedAccount account={account} preferences={preferences} href={href} />
  const page = (navigation: Navigation, content: ReactNode, showTree = false) => (
    <Shell
      preferences={showTree ? { ...preferences, collapsed: false } : preferences}
      account={menu}
      navigation={navigation}
    >
      {content}
    </Shell>
  )

  return (
    <>
      {account.state.kind !== 'signed' ? (
        <Shell preferences={preferences} loading={account.state.kind === 'checking'}>
          <Gate state={account.state} entry={account.entry} locale={locale} />
        </Shell>
      ) : (
        <>
          {!gallery &&
            page(
              ({ close, compact }) => <Directory locale={locale} close={close} compact={compact} />,
              <Overview locale={locale} />,
            )}
          {visited && account.self?.authenticated && (
            <Suspense
              fallback={
                gallery ? (
                  <Shell preferences={preferences} account={menu} loading>
                    <main aria-busy="true" />
                  </Shell>
                ) : null
              }
            >
              <GallerySession
                tag={account.self.session_tag}
                refresh={account.refresh}
                locale={locale}
                active={gallery}
                page={page}
              />
            </Suspense>
          )}
        </>
      )}
      <CookieNotice locale={locale} product="workspace" />
    </>
  )
}
