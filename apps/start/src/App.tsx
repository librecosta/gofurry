import { CookieNotice } from '@gofurry/browser/cookie-notice'
import { ExternalLinks } from '@gofurry/browser/external-links'
import { StartLinkDialog } from './link-dialog'
import { SearchBox } from './search-box'
import { QuickAccessProvider } from './quick-access-data'
import { WallpaperProvider } from './wallpaper-state'
import { StartBackground } from './start-background'
import { WidgetRailsProvider } from './widget-rails-state'
import { SideRails } from './side-rails'
import { useRef, useState } from 'react'
import { useCurrentAccount } from '@gofurry/account'
import { write } from '@gofurry/account/client'
import { StartHeader } from './chrome'
import { useStartPreferences } from './preferences'
import { mainLink } from './navigation'
import { useStartToast } from './ui/toast'
import documentStyles from './styles/document.module.scss'
import styles from './page.module.scss'

export function App() {
  const { locale } = useStartPreferences()
  const account = useCurrentAccount(() => window.open(mainLink('/account', locale), '_blank', 'noopener,noreferrer'))
  const rememberSearch = useRef<() => void>(null)
  const busy = useRef(false)
  const [pending, setPending] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const notify = useStartToast()

  async function signIn() {
    if (account.entry.retry) {
      if (busy.current) return
      busy.current = true
      setRetrying(true)
      try {
        if (!await account.refresh()) {
          notify(locale === 'zh' ? '暂时无法连接账户服务，请稍后重试。' : 'Account service unavailable. Please try again.', 'error')
        }
      } finally {
        setRetrying(false)
        busy.current = false
      }
      return
    }
    if (!account.entry.recovery) rememberSearch.current?.()
    account.entry.onSignIn()
  }

  async function logout() {
    if (busy.current || !account.self?.authenticated) return
    busy.current = true
    setPending(true)
    try {
      await write<void>(account.self.session_tag, 'auth/logout', 'POST')
      account.commit({ authenticated: false })
    } catch {
      // Reconcile an uncertain write without replaying it.
      const current = await account.refresh()
      if (!current || current.authenticated) notify(locale === 'zh' ? '暂时无法确认退出状态' : 'Could not confirm sign-out', 'error')
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  return <ExternalLinks locale={locale} dialog={StartLinkDialog}>
    <div aria-hidden="true" data-page-dots className={documentStyles.dots} />
    <QuickAccessProvider><WallpaperProvider><WidgetRailsProvider>
      <div data-start-page className={styles.viewport}>
        <StartBackground />
        <StartHeader account={{ ...account.entry, checking: account.entry.checking || retrying, onSignIn: signIn }} onLogout={logout} signingOut={pending} />
        <main className={styles.page}><SearchBox rememberSearch={rememberSearch} /><SideRails /></main>
      </div>
    </WidgetRailsProvider></WallpaperProvider></QuickAccessProvider>
    <CookieNotice locale={locale} product="start" privacyHref={mainLink('/privacy', locale)} />
  </ExternalLinks>
}
