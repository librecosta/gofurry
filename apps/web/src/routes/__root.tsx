import { RootFailure } from '../page-error'
import { CookieNotice } from '../cookie-notice'
import { createRootRoute, HeadContent, Link, Outlet, Scripts } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import mainDocument from '../styles/document.module.scss'
import startDocument from '../start/styles/document.module.scss'
import { mainAppearanceScript, MainPreferencesProvider, readMainPreferences, usePreferences, type MainContentPreference } from '../preferences'
import { readStartPreferences, StartPreferencesProvider, useStartPreferences } from '../start/preferences'
import type { StartColorTheme } from '../start/color-theme'
import type { StartMaterial } from '../start/start-materials'
import { QuickAccessProvider } from '../start/quick-access-data'
import { StartToastProvider } from '../start/ui/toast'
import { Tooltip } from '@base-ui/react/tooltip'
import { DocumentScrollGauge } from '../main/ui/document-scroll-gauge'
import { ToastProvider } from '../main/ui/toast'
import { isPublicMainPath, isStartGalleryPath, isStartPath, localizedPath, type Locale } from '../locale-path'
import { MainSiteShell } from '../main/main-site-shell'
import type { Theme, ThemePreference } from '../appearance'
import cssUrl from '../styles/global.scss?url'
import mainCss from '../styles/appearance.scss?url'
import startCss from '../start/styles/appearance.scss?url'
import interLatin from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'

export const Route = createRootRoute({
  beforeLoad: async ({ location }) => {
    const path = location.pathname
    const preview = import.meta.env.DEV && isStartGalleryPath(path)
    if (isStartPath(path) || preview) {
      const { origin, ...preferences } = await readStartPreferences({ data: path })
      return { product: 'start' as const, origin, preview, preferences: preview ? { ...preferences, locale: 'en' as const, quickAccess: false, showFurrySearch: true } : preferences }
    }
    return { product: 'main' as const, path, preferences: await readMainPreferences({ data: path }) }
  },
  head: ({ match, matches }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: matches.some(item => item.status === 'notFound' || item._notFound)
        ? (match.context.preferences.locale === 'zh' ? '未找到页面 - GoFurry' : 'Page not found - GoFurry')
        : 'GoFurry' },
    ],
    links: [
      ...(match.context.product === 'main' && match.context.preferences.locale === 'en'
        ? [{ rel: 'preload', href: interLatin, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' as const }]
        : []),
      { rel: 'stylesheet', href: cssUrl },
      { rel: 'stylesheet', href: match.context.product === 'start' ? startCss : mainCss },
      { rel: 'icon', type: 'image/png', sizes: '96x96', href: '/brand/gofurry-favicon.png' },
    ],
  }),
  component: Root,
  errorComponent: import.meta.env.PROD ? RootFailure : undefined,
  notFoundComponent: MainNotFound,
})

function Root() {
  const state = Route.useRouteContext()
  return state.product === 'start'
    ? <StartPreferencesProvider key={state.preview ? 'gallery' : 'start'} initial={state.preferences} preview={state.preview}>
      <StartDocument preview={state.preview} />
    </StartPreferencesProvider>
    : <MainPreferencesProvider initial={state.preferences} publicShell={isPublicMainPath(state.path)}>
      <MainDocument path={state.path} />
    </MainPreferencesProvider>
}

function StartDocument({ preview }: { preview: boolean }) {
  const { theme, themePreference, colorTheme, startMaterial, locale } = useStartPreferences()
  return <Document product="start" theme={theme} themePreference={themePreference} colorTheme={colorTheme} startMaterial={startMaterial} locale={locale}>
    <Tooltip.Provider delay={450} closeDelay={100}>
      <StartToastProvider>{preview ? <Outlet /> : <QuickAccessProvider><Outlet /></QuickAccessProvider>}</StartToastProvider>
    </Tooltip.Provider>
  </Document>
}

function MainDocument({ path }: { path: string }) {
  const { theme, themePreference, locale, contentPreference } = usePreferences()
  const publicShell = isPublicMainPath(path)
  return <Document product="main" theme={theme} themePreference={themePreference} locale={locale} publicShell={publicShell}
    contentMode={publicShell ? contentPreference : undefined}>
    <ToastProvider closeLabel={locale === 'zh' ? '关闭通知' : undefined}>
      {publicShell ? <MainSiteShell pathname={path}><Outlet /></MainSiteShell> : <Outlet />}
      {import.meta.env.DEV && /^\/lab\/ui\/main\/?$/.test(path) && <DocumentScrollGauge label="Page scroll progress" />}
    </ToastProvider>
  </Document>
}

function MainNotFound() {
  const { preferences: { locale } } = Route.useRouteContext()
  return <section>
    <h1>404</h1>
    <p>{locale === 'zh' ? '找不到此页面。' : 'This page was not found.'}</p>
    <Link to={localizedPath('/', locale)}>{locale === 'zh' ? '返回首页' : 'Return home'}</Link>
  </section>
}

function Document({ product, theme, themePreference, colorTheme, startMaterial, locale, publicShell, contentMode = 'SFW', children }: {
  product: 'start' | 'main'; theme: Theme; themePreference: ThemePreference; colorTheme?: StartColorTheme; startMaterial?: StartMaterial;
  locale: Locale; publicShell?: boolean; contentMode?: MainContentPreference; children: ReactNode
}) {
  const styles = product === 'start' ? startDocument : mainDocument
  return (
    <html lang={locale} data-product={product} data-theme={theme} data-theme-preference={themePreference} data-start-color-theme={colorTheme} data-start-material={startMaterial} data-content-mode={contentMode} className={styles.document} suppressHydrationWarning={publicShell}>
      <head>{publicShell && <script dangerouslySetInnerHTML={{ __html: mainAppearanceScript }} />}<HeadContent /></head>
      <body className={styles.body}>
        {product === 'start' && <div aria-hidden="true" data-page-dots className={startDocument.dots} />}
        {children}
        <CookieNotice locale={locale} product={product} />
        <Scripts />
      </body>
    </html>
  )
}
