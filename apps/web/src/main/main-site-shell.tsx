import { useLocation, useMatches, useNavigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { defaultLocale, localizedPath, type Locale } from '../locale-path'
import { isGameCollectionsPath, usePreferences, type MainContentPreference } from '../preferences'
import { ChannelNavigation } from './channel-navigation'
import { GlobalFooter } from './global-footer'
import { GlobalHeader } from './global-header'
import { DocumentScrollGauge } from './ui/document-scroll-gauge'
import { NavigationProgressBar } from './ui/navigation-progress-bar'
import { PageContainer } from './ui/page-container'
import styles from './main-site-shell.module.scss'

export function MainSiteShell({ pathname, children }: { pathname: string; children: ReactNode }) {
  const preferences = usePreferences()
  const { locale, region } = preferences
  const path = localizedPath(pathname, defaultLocale(region), region)
  const section = path.split('/')[1]
  const channel = path === '/' ? 'home' : section === 'sites' || section === 'games' ? section : undefined
  const location = useLocation()
  const links = useMatches({ select: matches => matches.at(-1)?.links })
  const navigate = useNavigate()

  function changeLanguage(next: Locale) {
    if (locale === next) return
    const alternate = links?.find(link => link?.rel === 'alternate' && link.hrefLang === next)
    const to = alternate?.href ? new URL(alternate.href).pathname : localizedPath(pathname, next, region)
    const search: Record<string, unknown> = { ...location.search }
    delete search.after
    void navigate({ to, search, hash: location.hash })
  }

  function changeContent(next: MainContentPreference) {
    if (next === preferences.contentPreference) return
    preferences.setContentPreference(next)
    if (isGameCollectionsPath(pathname)) {
      const url = new URL(window.location.href)
      url.searchParams.delete('after')
      window.location.replace(url)
    }
  }

  return <div className={styles.shell}>
    <NavigationProgressBar />
    <GlobalHeader channel={channel} region={region} locale={locale} appearance={preferences.themePreference}
      contentPreference={preferences.contentPreference} onLocaleChange={changeLanguage}
      onAppearanceChange={preferences.setTheme} onContentPreferenceChange={changeContent} />
    <ChannelNavigation pathname={pathname} locale={locale} region={region} />
    <main className={styles.content} data-channel={channel}><PageContainer>{children}</PageContainer></main>
    <GlobalFooter locale={locale} region={region} />
    <DocumentScrollGauge label={locale === 'zh' ? '页面滚动进度' : 'Page scroll progress'}
      compactEdge={path === '/games/directory' || path === '/games/collections'} />
  </div>
}
