import { isPublicID } from '../catalog/public-path'
import { ReadingProvider } from './community/reading-cache'
import { write } from '../account/client'
import { browserEvents } from '@gofurry/account/events'
import { Button } from './ui/actions'
import { ErrorState } from './ui/feedback'
import { CurrentAccount, useCurrentAccount, sessionBoundary } from '../account/current'
import { useNavigationIntent } from './navigation-intent'
import { ExternalLinks } from '../external-links'
import { ExternalLinkDialog } from './ui/external-link-dialog'
import { useLocation, useMatches, useNavigate, useRouter } from '@tanstack/react-router'
import { ContentAccess, type UnlockRequest } from './content-context'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { mainContentEndpoint } from '../content-preference'
import { defaultLocale, localizedPath, type Locale } from '../locale-path'
import { usePreferences } from '../preferences'
import { ChannelNavigation } from './channel-navigation'
import { GlobalFooter } from './global-footer'
import { GlobalHeader, BrowserPreferences, type HeaderPreferences } from './global-header'
import { DocumentScrollGauge } from './ui/document-scroll-gauge'
import { NavigationProgressBar } from './ui/navigation-progress-bar'
import { PageContainer } from './ui/page-container'
import { useToast } from './ui/toast'
import styles from './main-site-shell.module.scss'

const ContentUnlockDialog = lazy(() => import('./content-confirmation'))

function refreshContent() {
  const url = new URL(window.location.href)
  url.searchParams.delete('after')
  url.searchParams.delete('cursor')
  if (/\/(?:games|sites)\/directory\/?$/.test(url.pathname)) url.searchParams.delete('rating')
  document.documentElement.style.visibility = 'hidden'
  window.location.replace(url)
}

export function MainSiteShell({ pathname, children }: { pathname: string; children: ReactNode }) {
  const router = useRouter()
  useNavigationIntent()
  const preferences = usePreferences()
  const { locale, contentPreference, contentExpiresAt, renewalExpiresAt } = preferences
  const renewing = Boolean(renewalExpiresAt)
  const path = localizedPath(pathname, defaultLocale())
  const legalPage = ['/terms', '/privacy', '/legal'].includes(path)
  const [, section, entity] = path.split('/')
  const workspace = section === 'messages' || section === 'account' || section === 'users'
  const compactPage = /^\/(?:search|contribute|submit|support|announcements(?:\/[^/]+)?|articles\/[^/]+)\/?$/.test(path)
  const centered = compactPage || legalPage || path === '/about' || path === '/contact' || path === '/' || section === 'sites' ||
    ['/games', '/games/directory', '/games/rankings', '/games/collections', '/games/calendar', '/games/yearbook'].includes(path) ||
    path.startsWith('/games/collections/') || path.startsWith('/games/yearbook/') || (section === 'games' && !!entity && isPublicID(entity))
  const channel = path === '/' ? 'home' : section === 'sites' || section === 'games' ? section : undefined
  const location = useLocation()
  const links = useMatches({ select: matches => matches[matches.length - 1]?.links })
  const navigate = useNavigate()
  const account = useCurrentAccount(() => { void navigate({ to: localizedPath('/account', locale) }) })
  const contentChannel = useRef<ReturnType<typeof browserEvents> | null>(null)
  const toast = useToast()
  const [signingOut, setSigningOut] = useState(false)
  async function logout() {
    if (!account.entry.session || signingOut) return
    setSigningOut(true)
    try {
      await write<void>(account.entry.session, 'auth/logout', 'POST')
      account.commit({ authenticated: false })
    } catch {
      const current = await account.refresh()
      if (!current || current.authenticated) {
        toast({ title: locale === 'zh' ? '退出登录失败，请重试。' : 'Could not sign out. Try again.', tone: 'danger' })
      }
    } finally {
      setSigningOut(false)
    }
  }
  const changingContent = useRef<AbortController | null>(null)
  const [unverified, block] = useState(false)

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    if (!query.has('login_error')) return
    toast({ title: locale === 'zh' ? '登录未完成，请重试。' : 'Sign-in failed. Please try again.', tone: 'danger' })
    query.delete('login_error')
    const search = query.toString() ? '?' + query : ''
    window.history.replaceState(window.history.state, '', window.location.pathname + search + window.location.hash)
  }, [])

  const trigger = useRef<HTMLElement>(null)
  const [unlock, setUnlock] = useState<{ destination?: URL; settings?: boolean }>()
  useEffect(() => setUnlock(undefined), [location.href])
  const requestUnlock: UnlockRequest = (button, destination) => {
    trigger.current = button
    setUnlock({ destination })
  }

  function changeLanguage(next: Locale) {
    if (locale === next) return
    const alternate = links?.find(link => link?.rel === 'alternate' && link.hrefLang === next)
    const to = alternate?.href ? new URL(alternate.href).pathname : localizedPath(pathname, next)
    const search: Record<string, unknown> = { ...location.search }
    // Directory keysets are bound to the original locale. Numeric pages are portable.
    if (/\/(?:games|sites)\/(?:directory|collections)/.test(path)) delete search.after
    void navigate({ to, search, hash: location.hash, state: true })
  }

  async function changeContent(body: { mode: 'SFW' | 'NSFW' } | {
    mode: 'NSFW'; ageConfirmed: true; termsAccepted: true; termsID: string
  }, destination?: URL) {
    if (changingContent.current) return
    // Reserve a tab during the user gesture. Do not visit the target until the server accepts the mode.
    const tab = destination ? window.open('about:blank', '_blank') : null
    if (tab) tab.opener = null
    const change = new AbortController()
    changingContent.current = change
    if (body.mode === 'SFW' && !renewing) document.documentElement.style.visibility = 'hidden'
    try {
      const response = await fetch(mainContentEndpoint, {
        method: 'POST', signal: change.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      if (change.signal.aborted) { tab?.close(); return }
      if (response.status === 400 && body.mode === 'NSFW' && !('termsID' in body)) {
        tab?.close()
        // The saved acceptance expired or was removed while this tab was open.
        refreshContent()
        return
      }
      if (!response.ok) throw new Error('Content preference update failed')
      contentChannel.current?.post()
      if (destination && !tab?.closed) {
        const visit = (tab?.document ?? document).createElement('a')
        visit.rel = 'noreferrer'
        visit.href = destination.href
        visit.click()
        if (!tab) return
      }
      refreshContent()
    } catch (error) {
      tab?.close()
      if (change.signal.aborted) return
      changingContent.current = null
      if (!unlock && !renewing) {
        document.documentElement.style.visibility = ''
        toast({ title: locale === 'zh' ? '无法切换内容模式，请重试。' : 'Could not switch content mode. Try again.', tone: 'danger' })
        return
      }
      throw error
    }
  }

  useEffect(() => {
    const channel = browserEvents('gf-main-content', onModeChange)
    contentChannel.current = channel
    let verification: AbortController | undefined
    let confirmedUntil = contentExpiresAt
    let refreshing = false
    let timer: number | undefined
    function schedule(expiresAt?: number) {
      window.clearTimeout(timer)
      if (!expiresAt) return
      // Stay below the signed 32-bit browser timeout limit and verify before any reload.
      const remaining = expiresAt - Date.now()
      const delay = remaining > 0 ? Math.min(2_000_000_000, remaining) : 60_000
      timer = window.setTimeout(syncContent, delay)
    }
    // Changing tabs does not invalidate the server-confirmed document. A mode
    // change in another tab or leaving the document (including BFCache) does.
    function invalidate() {
      router.clearCache({ filter: match => !!match.staticData.publicPageRetention })
      verification?.abort()
      confirmedUntil = undefined
      if (contentPreference === 'NSFW') document.documentElement.style.visibility = 'hidden'
    }
    function needsConfirmation() {
      return contentPreference === 'NSFW' && (!confirmedUntil || confirmedUntil <= Date.now())
    }
    async function syncContent() {
      if (refreshing || changingContent.current) return
      if (needsConfirmation()) invalidate()
      else verification?.abort()
      const request = new AbortController()
      verification = request
      try {
        const response = await fetch(mainContentEndpoint, { signal: request.signal })
        if (request.signal.aborted || changingContent.current) return
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) confirmedUntil = undefined
          throw new Error('Content preference unavailable')
        }
        const { mode, expiresAt, renewalExpiresAt: renewal } = await response.json()
        if (request.signal.aborted || changingContent.current) return
        if (mode !== contentPreference || Boolean(expiresAt) !== Boolean(contentExpiresAt) || Boolean(renewal) !== renewing) {
          refreshing = true
          refreshContent()
        } else {
          if (needsConfirmation()) document.documentElement.style.visibility = ''
          block(false)
          confirmedUntil = expiresAt
          schedule(expiresAt ?? renewal)
        }
      } catch {
        if (request.signal.aborted || changingContent.current) return
        if (needsConfirmation()) {
          block(true)
          document.documentElement.style.visibility = ''
        } else schedule(confirmedUntil ?? renewalExpiresAt)
      }
    }
    function onModeChange() {
      changingContent.current?.abort()
      changingContent.current = null
      setUnlock(undefined)
      invalidate()
      void syncContent()
    }
    function onVisible() {
      if (document.hidden) return
      if (typeof BroadcastChannel !== 'function' && !changingContent.current) invalidate()
      void syncContent()
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) onVisible()
    }
    schedule(contentExpiresAt ?? renewalExpiresAt)
    window.addEventListener(sessionBoundary, onModeChange)
    window.addEventListener('online', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('pagehide', invalidate)
    return () => {
      verification?.abort()
      window.clearTimeout(timer)
      channel.close()
      window.removeEventListener(sessionBoundary, onModeChange)
      window.removeEventListener('online', onVisible)
      contentChannel.current = null
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('pagehide', invalidate)
    }
  }, [contentExpiresAt, contentPreference, renewalExpiresAt, renewing, router])

  const controls: HeaderPreferences = {
    locale, appearance: preferences.themePreference, contentPreference,
    onLocaleChange: changeLanguage, onAppearanceChange: preferences.setTheme,
    onStoreChange: preferences.setStore,
    onContentPreferenceChange: next => { if (next !== contentPreference) void changeContent({ mode: next }) },
    onConfirmNSFW: contentExpiresAt ? undefined : button => {
      trigger.current = button
      setUnlock({ settings: true })
    },
  }
  if (contentPreference === 'NSFW' && (unverified || account.entry.retry)) {
    return <ErrorState title={locale === 'zh' ? '暂时无法验证访问状态' : 'Unable to verify access'}
      action={<Button onClick={() => { void account.refresh(); window.dispatchEvent(new Event(sessionBoundary)) }}>
        {locale === 'zh' ? '重试' : 'Retry'}
      </Button>} />
  }
  return <ExternalLinks locale={locale} dialog={ExternalLinkDialog} privateReferrer={contentPreference === 'NSFW'}>
    <div className={styles.shell} data-workspace={workspace || undefined}>
      <NavigationProgressBar />
      <GlobalHeader account={account.entry} onLogout={logout} signingOut={signingOut} channel={channel} {...controls} />
      <ChannelNavigation pathname={pathname} locale={locale} centered={centered} />
      <main className={styles.content} data-channel={channel} data-centered={centered || undefined}>
        <PageContainer className={compactPage ? styles.compactPage : undefined}>
          <ContentAccess value={requestUnlock}><CurrentAccount.Provider value={account}><ReadingProvider><BrowserPreferences value={controls}>{children}</BrowserPreferences></ReadingProvider></CurrentAccount.Provider></ContentAccess>
        </PageContainer>
      </main>
      {!workspace && <>
        <DocumentScrollGauge label={locale === 'zh' ? '页面滚动进度' : 'Page scroll progress'} centered={centered} />
        <GlobalFooter locale={locale} />
      </>}
    </div>
    {((renewing && !legalPage) || unlock) && <Suspense fallback={null}>
      <ContentUnlockDialog locale={locale} acceptedBefore={Boolean(contentExpiresAt)} renewal={renewing}
        destination={renewing ? undefined : unlock?.destination} settings={unlock?.settings} finalFocus={trigger}
        onClose={() => renewing ? changeContent({ mode: 'SFW' }) : setUnlock(undefined)}
        onAccept={acceptance => changeContent({ mode: 'NSFW', ...acceptance }, renewing ? undefined : unlock?.destination)} />
    </Suspense>}
  </ExternalLinks>
}
