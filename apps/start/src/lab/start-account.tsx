import { mainLink } from '../navigation'
import { useState } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ExternalLinks } from '@gofurry/browser/external-links'
import { StartHeader } from '../chrome'
import { StartLinkDialog } from '../link-dialog'
import { useStartPreferences } from '../preferences'
import { QuickAccessProvider } from '../quick-access-data'
import { SearchBox } from '../search-box'
import { StartBackground } from '../start-background'
import { StartSegmentedControl } from '../ui/choice'
import { WallpaperProvider, useWallpaper } from '../wallpaper-state'
import { WidgetRailsProvider } from '../widget-rails-state'
import page from '../page.module.scss'
import tools from './assets/banner-tools.svg?raw'
import editorial from './assets/banner-editorial.svg?raw'
import { sample, useSampleURL, longName } from './account-samples'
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
  const { locale, setLanguage, theme, setTheme } = useStartPreferences()
  const [mode, setMode] = useState('guest')
  const [background, setBackground] = useState('theme')
  const scenery = useSampleURL(background === 'scenic')
  const custom = useSampleURL(mode === 'custom')
  const avatar = custom ? { small: custom, medium: custom, large: custom } : null
  const { resource, choose } = useWallpaper()
  const image = background === 'light' ? light : background === 'dark' ? dark : background === 'scenic' ? scenery : null
  const bright = !resource && (background === 'light' || background === 'scenic' || (background === 'theme' && theme === 'light'))
  return <main data-gallery-section="account" data-start-gallery className={styles.stage} data-bright={bright || undefined}>
    {image && !resource && <img className={styles.art} src={image} alt="" />}
    <StartBackground />
    <StartHeader onLogout={() => setMode('guest')} account={{
      profile: mode === 'guest' ? null : { ...sample, avatar, display_name: mode === 'long' ? longName : sample.display_name },
      onSignIn: () => setMode('default'),
      onAccount: () => window.location.assign(mainLink('/lab/ui/main?section=account&sample=' + mode + '&lang=' + locale, 'en')),
    }} />
    <div className={page.page}><SearchBox /></div>
    <div className={styles.tools}>
      <a href="./"><ArrowLeftIcon size={15} /> Gallery</a>
      <StartSegmentedControl label="Account state" value={mode} onChange={setMode} choices={accounts} />
      <StartSegmentedControl label="Wallpaper" value={background} choices={backgrounds} onChange={value => {
        choose({ version: 1, mode: 'off', source: 'official' })
        setBackground(value)
      }} />
      <StartSegmentedControl label="Language" value={locale} onChange={value => setLanguage(value === 'zh' ? 'zh-Hans' : 'en')} choices={[{ value: 'zh', label: '中文' }, { value: 'en', label: 'EN' }]} />
      <StartSegmentedControl label="Preview theme" value={theme} onChange={setTheme} choices={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
    </div>
  </main>
}
