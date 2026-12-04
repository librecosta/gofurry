import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import mainDocument from '../styles/document.module.scss'
import startDocument from '../start/styles/document.module.scss'
import { MainPreferencesProvider, readMainPreferences, usePreferences } from '../preferences'
import { readStartPreferences, StartPreferencesProvider, useStartPreferences } from '../start/preferences'
import type { StartColorTheme } from '../start/color-theme'
import type { StartMaterial } from '../start/start-materials'
import { QuickAccessProvider } from '../start/quick-access-data'
import { StartToastProvider } from '../start/ui/toast'
import { Tooltip } from '@base-ui/react/tooltip'
import { DocumentScrollGauge } from '../main/ui/document-scroll-gauge'
import { isCatalogPath, isStartGalleryPath, isStartPath, type Locale, type Region } from '../locale-path'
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
      const preferences = await readStartPreferences({ data: path })
      return { product: 'start' as const, preview, preferences: preview ? { ...preferences, locale: 'en' as const, quickAccess: false, showFurrySearch: true } : preferences }
    }
    return { product: 'main' as const, catalog: isCatalogPath(path), preferences: await readMainPreferences({ data: path }) }
  },
  head: ({ matches, match }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      ...(matches.some(match => isCatalogPath(match.pathname)) ? [] : [
        { title: 'GoFurry · Runtime skeleton' },
        { name: 'description', content: 'GoFurry engineering foundation.' },
      ]),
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
})

function Root() {
  const state = Route.useRouteContext()
  return state.product === 'start'
    ? <StartPreferencesProvider key={state.preview ? 'gallery' : 'start'} initial={state.preferences} preview={state.preview}>
      <StartDocument preview={state.preview} />
    </StartPreferencesProvider>
    : <MainPreferencesProvider key={state.catalog ? 'catalog' : 'main'} initial={state.preferences} catalog={state.catalog}>
      <MainDocument />
    </MainPreferencesProvider>
}

function StartDocument({ preview }: { preview: boolean }) {
  const { theme, themePreference, colorTheme, startMaterial, locale, region } = useStartPreferences()
  return <Document product="start" theme={theme} themePreference={themePreference} colorTheme={colorTheme} startMaterial={startMaterial} locale={locale} region={region}>
    <Tooltip.Provider delay={450} closeDelay={100}>
      <StartToastProvider>{preview ? <Outlet /> : <QuickAccessProvider><Outlet /></QuickAccessProvider>}</StartToastProvider>
    </Tooltip.Provider>
  </Document>
}

function MainDocument() {
  const { theme, themePreference, locale, region } = usePreferences()
  return <Document product="main" theme={theme} themePreference={themePreference} locale={locale} region={region}>
    <Outlet />
    <DocumentScrollGauge label={locale === 'zh' ? '页面滚动进度' : 'Page scroll progress'} />
  </Document>
}

function Document({ product, theme, themePreference, colorTheme, startMaterial, locale, region, children }: {
  product: 'start' | 'main'; theme: Theme; themePreference: ThemePreference; colorTheme?: StartColorTheme; startMaterial?: StartMaterial; locale: Locale; region: Region; children: ReactNode
}) {
  const styles = product === 'start' ? startDocument : mainDocument
  return (
    <html lang={locale} data-product={product} data-theme={theme} data-theme-preference={themePreference} data-start-color-theme={colorTheme} data-start-material={startMaterial} data-region={region} data-content-mode="SFW" className={styles.document}>
      <head><HeadContent /></head>
      <body className={styles.body}>
        {product === 'start' && <div aria-hidden="true" data-page-dots className={startDocument.dots} />}
        {children}<Scripts />
      </body>
    </html>
  )
}
