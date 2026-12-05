import { useState } from 'react'
import { BrowsersIcon } from '@phosphor-icons/react/dist/ssr/Browsers'
import { GearIcon } from '@phosphor-icons/react/dist/ssr/Gear'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import type { ThemePreference } from '../appearance'
import { criteriaQuery as gameQuery, gamePath } from '../games/data'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { directoryHref, emptyCriteria, normalizeKeyword } from '../navigation/data'
import { Button, IconButton } from './ui/actions'
import { SegmentedControl } from './ui/choices'
import { SearchField } from './ui/fields'
import { Popover } from './ui/overlays'
import { PageContainer } from './ui/page-container'
import styles from './global-header.module.scss'

const channels = ['home', 'sites', 'games'] as const
export type MainChannel = (typeof channels)[number]
type SearchScope = Exclude<MainChannel, 'home'>

const messages = {
  en: {
    home: 'Home', sites: 'Sites', games: 'Games', start: 'Start', navigation: 'Main navigation',
    search: 'Search', scope: 'Search scope', keywords: 'Keywords', clear: 'Clear search',
    preferences: 'Preferences', appearance: 'Appearance', language: 'Language',
    light: 'Light', dark: 'Dark', system: 'System',
  },
  zh: {
    home: '首页', sites: '网站', games: '游戏', start: '起始页', navigation: '主导航',
    search: '搜索', scope: '搜索范围', keywords: '关键词', clear: '清除搜索',
    preferences: '偏好设置', appearance: '外观', language: '语言',
    light: '浅色', dark: '深色', system: '跟随系统',
  },
} as const

const searchScopes = ['sites', 'games'] as const
const appearances = ['light', 'dark', 'system'] as const
const languages = [
  { value: 'en', label: <span lang="en">English</span> },
  { value: 'zh', label: <span lang="zh-Hans">简体中文</span> },
] as const

type HeaderPreferences = {
  locale: Locale
  appearance: ThemePreference
  onLocaleChange: (locale: Locale) => void
  onAppearanceChange: (appearance: ThemePreference) => void
}

export function GlobalHeader({ channel, region, ...preferences }: HeaderPreferences & { channel: MainChannel; region: Region }) {
  const { locale } = preferences
  const copy = messages[locale]
  const lang = locale === 'zh' ? 'zh-Hans' : 'en'

  return <header className={styles.header} lang={lang}>
    <PageContainer className={styles.row}>
      <a className={styles.brand} href="/">
        <img src="/brand/gofurry-horizontal.svg" alt="GoFurry" width={128} height={32} />
      </a>
      <nav className={styles.navigation} aria-label={copy.navigation}>
        {channels.map(item => <a key={item}
          href={item === 'home' ? '/' : localizedPath('/' + item, locale, region)}
          aria-current={channel === item ? 'page' : undefined}>{copy[item]}</a>)}
      </nav>
      <div className={styles.actions}>
        <Popover title={copy.search} width={360} align="end" sideOffset={headerPopoverOffset} lang={lang} trigger={
          <Button variant="secondary" className={styles.searchButton} aria-label={copy.search} icon={<MagnifyingGlassIcon />}>
            <span className={styles.searchLabel}>{copy.search}</span>
          </Button>
        }>
          <HeaderSearch locale={locale} region={region} defaultScope={channel === 'games' ? 'games' : 'sites'} />
        </Popover>
        <a className={styles.start} href={localizedPath('/start', locale, region)} aria-label={copy.start}>
          <BrowsersIcon size={18} aria-hidden="true" /><span className={styles.startLabel}>{copy.start}</span>
        </a>
        <Popover title={copy.preferences} width={280} align="end" sideOffset={headerPopoverOffset} lang={lang} trigger={
          <IconButton className={styles.preferencesButton} aria-label={copy.preferences} size="default"><GearIcon /></IconButton>
        }>
          <HeaderPreferencesPanel {...preferences} />
        </Popover>
      </div>
    </PageContainer>
  </header>
}

function headerPopoverOffset({ side }: { side: string }) {
  // Clear the rest of the 56px action row and the 40px navigation row on mobile.
  return side === 'bottom' && window.matchMedia('(width < 768px)').matches ? 6 + 8 + 40 : 6
}

function HeaderSearch({ locale, region, defaultScope }: { locale: Locale; region: Region; defaultScope: SearchScope }) {
  const [scope, setScope] = useState<SearchScope>(defaultScope)
  const [search, setSearch] = useState('')
  const copy = messages[locale]
  const sites = scope === 'sites'
  const destination = sites ? directoryHref(locale, region) : gamePath('directory', locale, region)
  const q = sites ? normalizeKeyword(search) : search.trim()

  return <form className={styles.panel} role="search" action={destination} onSubmit={event => {
    event.preventDefault()
    if (!q) return
    window.location.assign(sites ? directoryHref(locale, region, { ...emptyCriteria, q }) : destination + gameQuery({ q }))
  }}>
    <SearchField name="q" label={copy.keywords} value={search} onValueChange={setSearch}
      clearLabel={copy.clear} maxLength={100} autoComplete="off" />
    <div className={styles.searchActions}>
      <SegmentedControl label={copy.scope} choices={searchScopes.map(value => ({ value, label: copy[value] }))}
        value={scope} onChange={setScope} />
      <Button size="compact" type="submit" disabled={!q}>{copy.search}</Button>
    </div>
  </form>
}

function HeaderPreferencesPanel({ locale, appearance, onLocaleChange, onAppearanceChange }: HeaderPreferences) {
  const copy = messages[locale]
  return <div className={styles.panel}>
    <div className={styles.preference}>
      <span>{copy.appearance}</span>
      <SegmentedControl label={copy.appearance} choices={appearances.map(value => ({ value, label: copy[value] }))}
        value={appearance} onChange={onAppearanceChange} />
    </div>
    <div className={styles.preference}>
      <span>{copy.language}</span>
      <SegmentedControl label={copy.language} choices={languages} value={locale} onChange={onLocaleChange} />
    </div>
  </div>
}
