import { useRef } from 'react'
import { useCurrentAccount } from '../account/current'
import { localizedPath } from '../locale-path'
import { ExternalLinks } from '../external-links'
import { StartLinkDialog } from './link-dialog'
import { useStartPreferences } from './preferences'
import styles from './page.module.scss'
import { Outlet } from '@tanstack/react-router'
import { StartBackground } from './start-background'
import { StartHeader } from './chrome'
import { SearchBox } from './search-box'
import { WallpaperProvider } from './wallpaper-state'
import { WidgetRailsProvider } from './widget-rails-state'
import { SideRails } from './side-rails'

export function StartPage() {
  const { locale } = useStartPreferences()
  const rememberSearch = useRef<() => void>(null)
  const { entry } = useCurrentAccount(() => {
    window.open(localizedPath('/account', locale), '_blank', 'noopener,noreferrer')
  })
  return <ExternalLinks locale={locale} dialog={StartLinkDialog}>
    <WallpaperProvider><WidgetRailsProvider><div data-start-page className={styles.viewport}>
      <StartBackground />
      <StartHeader account={{ ...entry, onSignIn: () => {
        if (!entry.retry && !entry.recovery) rememberSearch.current?.()
        entry.onSignIn()
      } }} />
      <main className={styles.page}><SearchBox rememberSearch={rememberSearch} /><SideRails /></main>
      <Outlet />
    </div></WidgetRailsProvider></WallpaperProvider>
  </ExternalLinks>
}
