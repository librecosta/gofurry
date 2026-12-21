import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { ExternalLinks } from '../../external-links'
import { StartHeader } from '../../start/chrome'
import { StartLinkDialog } from '../../start/link-dialog'
import { useStartPreferences } from '../../start/preferences'
import { QuickAccessProvider } from '../../start/quick-access-data'
import { SearchBox } from '../../start/search-box'
import { StartBackground } from '../../start/start-background'
import { StartSegmentedControl } from '../../start/ui/choice'
import { WallpaperProvider, useWallpaper } from '../../start/wallpaper-state'
import { WidgetRailsProvider } from '../../start/widget-rails-state'
import page from '../../start/page.module.scss'
import tools from './assets/banner-tools.svg?raw'
import editorial from './assets/banner-editorial.svg?raw'
import { sample, usePreviewAvatar, useSampleURL, longName } from './account-samples'
import styles from './start-account.module.scss'

// Use the Gallery's original illustrations without the banner headlines.
function backgroundArt(svg: string) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/<text\b[^>]*>[^<]*<\/text>/g, ''))
}
const light = backgroundArt(tools)
const dark = backgroundArt(editorial)

const accounts = [
  { value: 'guest', label: 'Guest' }, { value: 'default', label: 'Amber Wolf' },
  { value: 'custom', label: 'Custom' }, { value: 'long', label: 'Long name' },
]
const backgrounds = [
  { value: 'theme', label: 'Default' }, { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' }, { value: 'scenic', label: 'Scenic' },
]

export function StartAccount() {
  const { locale } = useStartPreferences()
  return <ExternalLinks locale={locale} dialog={StartLinkDialog} preview>
    <WallpaperProvider preview><WidgetRailsProvider preview>
      <QuickAccessProvider previewData={{ version: 1, pinned: [], recent: [] }}><Preview /></QuickAccessProvider>
    </WidgetRailsProvider></WallpaperProvider>
  </ExternalLinks>
}

function Preview() {
  const { locale, setLocale, theme, setTheme } = useStartPreferences()
  const [mode, setMode] = useState('guest')
  const [background, setBackground] = useState('theme')
  const scenery = useSampleURL(background === 'scenic')
  const avatar = usePreviewAvatar(mode)
  const { resource, choose } = useWallpaper()
  const image = background === 'light' ? light : background === 'dark' ? dark : background === 'scenic' ? scenery : null
  const bright = !resource && (background === 'light' || background === 'scenic' || (background === 'theme' && theme === 'light'))
  return <main data-gallery-section="account" data-start-gallery className={styles.stage} data-bright={bright || undefined}>
    {image && !resource && <img className={styles.art} src={image} alt="" />}
    <StartBackground />
    <StartHeader account={{
      profile: mode === 'guest' ? null : { ...sample, avatar, display_name: mode === 'long' ? longName : sample.display_name },
      onSignIn: () => setMode('default'),
      onAccount: () => window.location.assign('/lab/ui/main?section=account&sample=' + mode + '&lang=' + locale),
    }} />
    <div className={page.page}><SearchBox /></div>
    <div className={styles.tools}>
      <Link to="/lab/ui/start" search={{}}><ArrowLeftIcon size={15} /> Gallery</Link>
      <StartSegmentedControl label="Account state" value={mode} onChange={setMode} choices={accounts} />
      <StartSegmentedControl label="Wallpaper" value={background} choices={backgrounds} onChange={value => {
        choose({ version: 1, mode: 'off', source: 'official' })
        setBackground(value)
      }} />
      <StartSegmentedControl label="Language" value={locale} onChange={setLocale} choices={[{ value: 'zh', label: '中文' }, { value: 'en', label: 'EN' }]} />
      <StartSegmentedControl label="Preview theme" value={theme} onChange={setTheme} choices={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
    </div>
  </main>
}
