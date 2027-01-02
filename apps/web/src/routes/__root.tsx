import { navigationPreferences, type NavigationContext } from '../main/navigation-cache'
import { RootFailure } from '../page-error'
import { CookieNotice } from '../cookie-notice'
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import mainDocument from '../styles/document.module.scss'
import { mainAppearanceScript, MainPreferencesProvider, readMainPreferences, redirectToPreferredLanguage, usePreferences, type MainContentPreference } from '../preferences'
import { ToastProvider } from '../main/ui/toast'
import { isPublicMainPath, type Locale } from '../locale-path'
import { MainNotFound, MainSiteShell } from '../main/main-site-shell'
import type { Theme, ThemePreference } from '../appearance'
import cssUrl from '../styles/global.scss?url'
import mainCss from '../styles/appearance.scss?url'
import interLatin from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'

export const Route = createRootRouteWithContext<{ navigation: NavigationContext }>()({
  beforeLoad: ({ location, context, matches, abortController }) => {
    const path = location.pathname
    // Only reuse shell preferences. Private loaders and content reads keep their own checks.
    const route = matches[matches.length - 1]
    if (route?.routeId.startsWith('/{-$language}/')) {
      const { language } = route.params as { language?: string }
      // Publications check for a live translation in their loader before redirecting.
      const publication = route.routeId === '/{-$language}/articles/$slug' || route.routeId === '/{-$language}/announcements/$slug'
      if (!publication && (language === undefined || language === 'en' || language === 'zh')) {
        redirectToPreferredLanguage(location)
      }
      const preferences = navigationPreferences(context.navigation.current?.(), path)
      if (preferences) return { path, preferences }
    }
    return readMainPreferences({ data: path.startsWith('/s/') ? '/s/' : path, signal: abortController.signal })
      .then(preferences => ({ path, preferences }))
  },
  head: ({ match, matches }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: matches.some(item => item.status === 'notFound' || item._notFound)
        ? (match.context.preferences?.locale === 'zh' ? '未找到页面 - GoFurry' : 'Page not found - GoFurry')
        : 'GoFurry' },
    ],
    links: [
      ...(match.context.preferences?.locale === 'en'
        ? [{ rel: 'preload', href: interLatin, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' as const }]
        : []),
      { rel: 'stylesheet', href: cssUrl },
      { rel: 'stylesheet', href: mainCss },
      { rel: 'icon', type: 'image/png', sizes: '96x96', href: '/brand/gofurry-favicon.png' },
    ],
  }),
  component: Root,
  errorComponent: import.meta.env.PROD ? RootFailure : undefined,
  notFoundComponent: MainNotFound,
})

function Root() {
  const state = Route.useRouteContext()
  return <MainPreferencesProvider initial={state.preferences} publicShell={isPublicMainPath(state.path)}>
    <MainDocument path={state.path} />
  </MainPreferencesProvider>
}

function MainDocument({ path }: { path: string }) {
  const { theme, themePreference, locale, contentPreference } = usePreferences()
  const publicShell = isPublicMainPath(path)
  return <Document theme={theme} themePreference={themePreference} locale={locale} publicShell={publicShell} guestLink={path.startsWith('/s/')}
    contentMode={publicShell ? contentPreference : undefined}>
    <ToastProvider closeLabel={locale === 'zh' ? '关闭通知' : undefined}>
      {publicShell && !path.startsWith('/s/') ? <MainSiteShell pathname={path}><Outlet /></MainSiteShell> : <Outlet />}
    </ToastProvider>
  </Document>
}

function Document({ theme, themePreference, locale, publicShell, guestLink, contentMode = 'SFW', children }: {
  theme: Theme; themePreference: ThemePreference;
  locale: Locale; publicShell?: boolean; guestLink?: boolean; contentMode?: MainContentPreference; children: ReactNode
}) {
  return (
    <html lang={locale} data-product="main" data-theme={theme} data-theme-preference={themePreference} data-content-mode={contentMode} className={mainDocument.document} suppressHydrationWarning={publicShell}>
      <head>{publicShell && <script dangerouslySetInnerHTML={{ __html: mainAppearanceScript }} />}<HeadContent /></head>
      <body className={mainDocument.body}>
        {children}
        {!guestLink && <CookieNotice locale={locale} product="main" />}
        <Scripts />
      </body>
    </html>
  )
}
