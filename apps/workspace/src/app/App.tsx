import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useCurrentAccount } from '@gofurry/account'
import { accountText, entryLabel, type AccountEntry, type AccountState } from '@gofurry/account/profile'
import { CookieNotice } from '@gofurry/browser/cookie-notice'
import { copy, usePreferences, type Locale } from '../i18n/preferences'
import { Button } from '../ui/actions/Actions'
import { LoadingState } from '../ui/feedback/Loading'
import { EmptyState, ErrorState } from '../ui/feedback/States'
import { ScrollArea } from '../ui/components/ScrollArea'
import styles from './App.module.scss'
import { Prints } from '../ui/prints'
import { Overview, Directory } from '../features/overview/Overview'
import { useAccountMenu } from './shell/menus'
import { Shell, type Navigation } from './shell/Shell'
import { useRoute } from './routes/navigation'

import { SettingsPage, Categories, SettingsLink } from '../features/settings/Settings'
import { GalleryPreferences, useDeviceGallery } from '../i18n/galleryPreferences'

const Trash = lazy(() => import('../features/resources/Trash'))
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
  const action = (
    <Button variant="primary" onClick={entry.onSignIn}>
      {state.kind === 'recover' ? accountText[locale].account : entryLabel(entry, locale)}
    </Button>
  )
  return (
    <main
      className={styles.gate}
      data-workspace-design=""
      data-surface="canvas"
      aria-busy={state.kind === 'checking'}
    >
      <ScrollArea label={heading} className={styles.scroll}>
        {state.kind === 'checking' ? (
          <LoadingState centered label={heading} />
        ) : state.kind === 'error' ? (
          <ErrorState heading="h1" live="polite" title={heading} actions={action} />
        ) : (
          <EmptyState
            variant="illustrated"
            illustration={<Prints />}
            heading="h1"
            live="polite"
            title={heading}
            description={
              state.kind === 'guest'
                ? text.guestHint
                : state.kind === 'recover'
                  ? text.recoveryHint
                  : undefined
            }
            actions={action}
          />
        )}
      </ScrollArea>
    </main>
  )
}

export function App() {
  const preferences = usePreferences()
  const device = useDeviceGallery()
  const { locale } = preferences
  const href = locale === 'zh' ? '/zh/account' : '/account'
  const account = useCurrentAccount(() => location.assign(href))
  return (
    <GalleryPreferences.Provider value={device}>
      <Session
        key={account.self?.authenticated ? account.self.session_tag : undefined}
        account={account}
        href={href}
        preferences={preferences}
      />
    </GalleryPreferences.Provider>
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
  const { page: route, section, visited } = useRoute()
  const gallery = route === 'gallery'
  const [storageRevision, onStorageChange] = useState('')
  const menu = useAccountMenu({ account, preferences, href })
  const page = (navigation: Navigation, content: ReactNode, showTree = false, footer?: ReactNode) => (
    <Shell
      preferences={showTree ? { ...preferences, collapsed: false } : preferences}
      account={menu}
      navigation={navigation}
      navigationFooter={footer}
    >
      {content}
    </Shell>
  )

  return (
    <>
      {account.state.kind !== 'signed' ? (
        <Shell preferences={preferences}>
          <Gate state={account.state} entry={account.entry} locale={locale} />
        </Shell>
      ) : (
        <>
          {section &&
            account.self?.authenticated &&
            page(
              ({ close }) => <Categories locale={locale} section={section} close={close} />,
              <SettingsPage
                key={section}
                section={section}
                preferences={preferences}
                tag={account.self.session_tag}
                refresh={account.refresh}
                revision={storageRevision + '-' + account.self.membership?.effective_tier}
              />,
            )}
          {(route === 'overview' || route === 'trash') &&
            account.self?.authenticated &&
            page(
              ({ close }) => (
                <>
                  <Directory locale={locale} close={close} />
                  {close && <SettingsLink locale={locale} close={close} />}
                </>
              ),
              route === 'trash' ? (
                <Suspense
                  fallback={
                    <LoadingState centered label={locale === 'zh' ? '正在加载回收站' : 'Loading trash'} />
                  }
                >
                  <Trash tag={account.self.session_tag} locale={locale} />
                </Suspense>
              ) : (
                <Overview locale={locale} scrollBehavior={preferences.scrollBehavior} />
              ),
              false,
              <SettingsLink locale={locale} />,
            )}
          {visited && account.self?.authenticated && (
            <Suspense
              fallback={
                gallery ? (
                  <Shell preferences={preferences} account={menu}>
                    <main
                      className={styles.pending}
                      data-workspace-design=""
                      data-surface="canvas"
                      aria-busy="true"
                    >
                      <LoadingState centered label={copy[locale].privateGallery} />
                    </main>
                  </Shell>
                ) : null
              }
            >
              <GallerySession
                uid={account.self.uid}
                tag={account.self.session_tag}
                refresh={account.refresh}
                locale={locale}
                active={gallery}
                onStorageChange={onStorageChange}
                scrollBehavior={preferences.scrollBehavior}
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
