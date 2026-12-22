import { mainLink } from '../navigation'
import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { StartHeader } from '../chrome'
import { useStartPreferences } from '../preferences'
import { QuickAccessProvider } from '../quick-access-data'
import { Desktop } from '../desktop'
import { Workspace } from '../workspace'
import { StartBackground } from '../start-background'
import { StartSegmentedControl } from '../ui/choice'
import { WallpaperProvider, useWallpaper } from '../wallpaper-state'
import { WidgetBar } from '../widget-bar'
import { WidgetProvider, useWidgets } from '../widget-state'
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

export function StartAccount({ minimal }: { minimal: boolean }) {
  return <WallpaperProvider preview><WidgetProvider preview>
    <QuickAccessProvider previewData={[]}><Preview minimal={minimal} /></QuickAccessProvider>
  </WidgetProvider></WallpaperProvider>
}

function Preview({ minimal }: { minimal: boolean }) {
  const wake = useRef<() => void>(null)
  const {
    locale, setLanguage, theme, setTheme, accountButton, setAccountButton,
    searchMode, setLayout, setShowWeather, setShowHomepageEntry, setQuickAccess,
  } = useStartPreferences()
  const { configure } = useWidgets()
  useLayoutEffect(() => {
    if (!minimal) return
    const params = new URLSearchParams(location.search)
    setLayout({
      showLogo: false, searchWidth: 360, searchHeight: 48, searchShape: 'pill', searchPosition: 'bottom',
      searchLayout: 'search-clock', searchMode: params.has('wake') ? 'typing' : 'visible', engineDisplay: 'dropdown',
      toolbarPosition: 'bottom-right', avatarShape: 'circle', avatarSize: 'large',
      clockFormat: params.has('12h') ? '12h' : '24h',
    })
    setAccountButton('avatar')
    setShowWeather(false)
    setShowHomepageEntry(false)
    setQuickAccess(false)
    setLanguage(params.get('lang') === 'en' ? 'en' : 'zh-Hans')
    configure({ layout: 'hidden' })
  }, [])
  const [fetchedAt] = useState(() => new Date().toISOString())
  const [mode, setMode] = useState(minimal ? 'default' : 'guest')
  const [background, setBackground] = useState(minimal ? 'scenic' : 'theme')
  const scenery = useSampleURL(background === 'scenic')
  const custom = useSampleURL(mode === 'custom')
  const avatar = custom ? { small: custom, medium: custom, large: custom } : null
  const { resource, choose } = useWallpaper()
  const image = background === 'light' ? light : background === 'dark' ? dark : background === 'scenic' ? scenery : null
  const bright = !resource && (background === 'light' || background === 'scenic' || (background === 'theme' && theme === 'light'))
  return <div data-start-page data-gallery-section={minimal ? 'minimal' : 'account'} data-start-gallery className={styles.stage} data-bright={bright || undefined}>
    {image && !resource && <img className={styles.art} src={image} alt="" />}
    <StartBackground />
    <Desktop wake={wake}>
      <StartHeader onSearch={searchMode === 'typing' ? () => wake.current?.() : undefined} weatherSample={{ state: 'ready', locationSource: 'ip', cityId: null, city: { en: 'Chengdu', zh: '成都' },
        weather: { temperature_c: 2.2, condition_code: '101', condition_text: locale === 'zh' ? '多云' : 'Cloudy', fetched_at: fetchedAt } }} onLogout={() => setMode('guest')} account={{
        profile: mode === 'guest' ? null : { ...sample, avatar, display_name: mode === 'long' ? longName : sample.display_name },
        onSignIn: () => setMode('default'),
        onAccount: () => window.location.assign(mainLink('/lab/ui/main?section=account&sample=' + mode + '&lang=' + locale, 'en')),
      }} />
      <Workspace wake={wake} />
      {minimal && <WidgetBar />}
    </Desktop>
    {!minimal && <div className={styles.tools}>
      <a href="./"><ArrowLeftIcon size={15} /> Gallery</a>
      <StartSegmentedControl label="Account state" value={mode} onChange={setMode} choices={accounts} />
      <StartSegmentedControl label="Account button" value={accountButton} onChange={setAccountButton}
        choices={[{ value: 'avatar', label: 'Avatar' }, { value: 'settings', label: 'Settings icon' }]} />
      <StartSegmentedControl label="Wallpaper" value={background} choices={backgrounds} onChange={value => {
        choose({ version: 1, mode: 'off', source: 'official' })
        setBackground(value)
      }} />
      <StartSegmentedControl label="Language" value={locale} onChange={value => setLanguage(value === 'zh' ? 'zh-Hans' : 'en')} choices={[{ value: 'zh', label: '中文' }, { value: 'en', label: 'EN' }]} />
      <StartSegmentedControl label="Preview theme" value={theme} onChange={setTheme} choices={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
    </div>}
  </div>
}
