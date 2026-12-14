import { ExternalLinks } from '../external-links'
import { ExternalLinkDialog } from './ui/external-link-dialog'
import { useLocation, useMatches, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, type ReactNode } from 'react'
import { mainContentCookie, mainContentEndpoint } from '../content-preference'
import { defaultLocale, localizedPath, type Locale } from '../locale-path'
import { usePreferences } from '../preferences'
import { ChannelNavigation } from './channel-navigation'
import { GlobalFooter } from './global-footer'
import { GlobalHeader } from './global-header'
import { DocumentScrollGauge } from './ui/document-scroll-gauge'
import { NavigationProgressBar } from './ui/navigation-progress-bar'
import { PageContainer } from './ui/page-container'
import { useToast } from './ui/toast'
import styles from './main-site-shell.module.scss'

function refreshContent() {
  const url = new URL(window.location.href)
  url.searchParams.delete('after')
  url.searchParams.delete('cursor')
  document.documentElement.style.visibility = 'hidden'
  window.location.replace(url)
}

export function MainSiteShell({ pathname, children }: { pathname: string; children: ReactNode }) {
  const preferences = usePreferences()
  const { locale, contentPreference, contentPreview, contentExpiresAt } = preferences
  const path = localizedPath(pathname, defaultLocale())
  const section = path.split('/')[1]
  const channel = path === '/' ? 'home' : section === 'sites' || section === 'games' ? section : undefined
  const location = useLocation()
  const links = useMatches({ select: matches => matches.at(-1)?.links })
  const navigate = useNavigate()
  const contentChannel = useRef<BroadcastChannel | null>(null)
  const toast = useToast()
  const changingContent = useRef(false)

  function changeLanguage(next: Locale) {
    if (locale === next) return
    const alternate = links?.find(link => link?.rel === 'alternate' && link.hrefLang === next)
    const to = alternate?.href ? new URL(alternate.href).pathname : localizedPath(pathname, next)
    const search: Record<string, unknown> = { ...location.search }
    delete search.after
    void navigate({ to, search, hash: location.hash })
  }

  async function changeContent(body: { mode: 'SFW' } | {
    mode: 'NSFW'; ageConfirmed: true; termsAccepted: true; termsID: string
  }) {
    if (changingContent.current) return
    changingContent.current = true
    if (body.mode === 'SFW') document.documentElement.style.visibility = 'hidden'
    try {
      const response = await fetch(mainContentEndpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      if (!response.ok) throw new Error('Content preference update failed')
      contentChannel.current?.postMessage(null)
      refreshContent()
    } catch (error) {
      changingContent.current = false
      if (body.mode === 'SFW') {
        document.documentElement.style.visibility = ''
        toast({ title: locale === 'zh' ? '无法切换内容模式，请重试。' : 'Could not switch content mode. Try again.', tone: 'danger' })
        return
      }
      throw error
    }
  }

  useEffect(() => {
    if (!contentPreview) return
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(mainContentCookie) : null
    contentChannel.current = channel
    let verification: AbortController | undefined
    let refreshing = false
    function hide() {
      if (contentPreference === 'NSFW') document.documentElement.style.visibility = 'hidden'
    }
    async function syncContent() {
      if (refreshing || changingContent.current) return
      verification?.abort()
      const request = new AbortController()
      verification = request
      hide()
      try {
        const response = await fetch(mainContentEndpoint, { signal: request.signal })
        if (!response.ok) throw new Error('Content preference unavailable')
        const { mode } = await response.json()
        if (request.signal.aborted || changingContent.current) return
        if (mode !== contentPreference) {
          refreshing = true
          refreshContent()
        } else if (document.visibilityState !== 'hidden') {
          document.documentElement.style.visibility = ''
        }
      } catch {
        if (!request.signal.aborted && contentPreference === 'NSFW' && !changingContent.current) refreshContent()
      }
    }
    function onVisible() {
      if (document.visibilityState === 'hidden') {
        hide()
        return
      }
      const saved = document.cookie.split(/;\s*/).includes(mainContentCookie + '=NSFW')
      if (contentPreference === 'NSFW' || saved) void syncContent()
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) onVisible()
    }
    const timer = contentExpiresAt === undefined ? undefined : window.setTimeout(() => {
      if (!changingContent.current) refreshContent()
    }, Math.max(0, contentExpiresAt - Date.now()))
    channel?.addEventListener('message', syncContent)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('pagehide', hide)
    return () => {
      verification?.abort()
      window.clearTimeout(timer)
      channel?.close()
      contentChannel.current = null
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('pagehide', hide)
    }
  }, [contentPreview, contentExpiresAt, contentPreference])

  return <ExternalLinks locale={locale} dialog={ExternalLinkDialog} privateReferrer={contentPreference === 'NSFW'}>
    <div className={styles.shell}>
      <NavigationProgressBar />
      <GlobalHeader channel={channel} locale={locale} appearance={preferences.themePreference}
        contentPreference={contentPreference} contentPreview={Boolean(contentPreview)} onLocaleChange={changeLanguage}
        onAppearanceChange={preferences.setTheme}
        onContentPreferenceChange={next => { if (next === 'SFW' && contentPreference === 'NSFW') void changeContent({ mode: 'SFW' }) }}
        onConfirmNSFW={acceptance => changeContent({ mode: 'NSFW', ...acceptance })} />
      <ChannelNavigation pathname={pathname} locale={locale} />
      <main className={styles.content} data-channel={channel}><PageContainer>{children}</PageContainer></main>
      <GlobalFooter locale={locale} />
      <DocumentScrollGauge label={locale === 'zh' ? '页面滚动进度' : 'Page scroll progress'}
        compactEdge={path === '/games/directory' || path === '/games/collections'} />
    </div>
  </ExternalLinks>
}
