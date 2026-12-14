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
  return <ExternalLinks locale={locale} dialog={StartLinkDialog}>
    <WallpaperProvider><WidgetRailsProvider><div data-start-page className={styles.viewport}>
      <StartBackground />
      <StartHeader />
      <main className={styles.page}><SearchBox /><SideRails /></main>
      <Outlet />
    </div></WidgetRailsProvider></WallpaperProvider>
  </ExternalLinks>
}
