import '@gofurry/account/notifications.css'
import { cx } from '../styles/classes'
import { createContext, useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, useHydrated, useLocation } from '@tanstack/react-router'
import { BrowsersIcon } from '@phosphor-icons/react/dist/ssr/Browsers'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { GearIcon } from '@phosphor-icons/react/dist/ssr/Gear'
import { AnimatePresence } from 'motion/react'
import { useStoreRegion } from '../preferences'
import { storeRegion, marketOptions, type StoreRegion } from '../games/markets'
import { SelectField } from './ui/picker-fields'
import type { ThemePreference } from '../appearance'
import { localizedPath, type Locale } from '../locale-path'
import type { MainContentPreference } from '../preferences'
export type { MainContentPreference } from '../preferences'
import { HomeMegaMenu } from './home-mega-menu'
import { HeaderSearch } from './search/header-search'
import { AccountMenu } from '../account/menu'
import { accountText, entryLabel, type AccountEntry } from '../account/profile'
import overlays from './ui/overlays.module.scss'
import { Button, IconButton } from './ui/actions'
import { useLinkPreference } from '../external-links'
import { SegmentedControl, Switch } from './ui/choices'
import { Popover } from './ui/overlays'
import { PageContainer } from './ui/page-container'
import styles from './global-header.module.scss'

export type MainChannel = 'home' | 'sites' | 'games'
type HeaderPanel = 'search' | 'account' | 'preferences' | 'ecosystem'

const messages = {
  en: {
    home: 'Home', sites: 'Sites', games: 'Games', start: 'Start', navigation: 'Main navigation',
    ecosystem: 'GoFurry ecosystem', preferences: 'Preferences', appearance: 'Appearance', language: 'Language',
    content: 'Content preference',
    light: 'Light', dark: 'Dark', system: 'System',
  },
  zh: {
    home: '首页', sites: '网站', games: '游戏', start: '起始页', navigation: '主导航',
    ecosystem: 'GoFurry 生态导航', preferences: '偏好设置', appearance: '外观', language: '语言',
    content: '内容偏好',
    light: '浅色', dark: '深色', system: '跟随系统',
  },
} as const

const appearances = ['light', 'dark', 'system'] as const
const contentModes = [{ value: 'SFW', label: 'SFW' }, { value: 'NSFW', label: 'NSFW' }] as const
const languages = [
  { value: 'en', label: <span lang="en">English</span> },
  { value: 'zh', label: <span lang="zh-Hans">简体中文</span> },
] as const

export type HeaderPreferences = {
  locale: Locale
  appearance: ThemePreference
  contentPreference: MainContentPreference
  onLocaleChange: (locale: Locale) => void
  onStoreChange?: (value: StoreRegion) => void
  onAppearanceChange: (appearance: ThemePreference) => void
  onContentPreferenceChange: (preference: MainContentPreference) => void
  onConfirmNSFW?: (trigger: HTMLElement | null) => void
}

export function GlobalHeader({ channel, account, onLogout, signingOut, ...preferences }: HeaderPreferences & { channel?: MainChannel; account?: AccountEntry; onLogout?: () => void; signingOut?: boolean }) {
  const { locale } = preferences
  const copy = messages[locale]
  const lang = locale === 'zh' ? 'zh-Hans' : 'en'
  const homePath = localizedPath('/', locale)
  const hydrated = useHydrated()
  const location = useLocation({ select: value => value.href })
  const [panel, setPanel] = useState<HeaderPanel | null>(null)
  const ecosystemOpen = panel === 'ecosystem'
  const measurePanelSpace = ecosystemOpen || panel === 'search'
  const masthead = useRef<HTMLElement>(null)
  const home = useRef<HTMLDivElement>(null)
  const homeLink = useRef<HTMLAnchorElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const preferencesButton = useRef<HTMLButtonElement>(null)
  const hoverTimer = useRef<number>(undefined)
  const focusMenu = useRef(false)
  const menuId = useId()

  const changeSearch = useCallback((open: boolean) => {
    setPanel(previous => open ? 'search' : previous === 'search' ? null : previous)
  }, [])

  function clearHover() {
    window.clearTimeout(hoverTimer.current)
  }

  function openEcosystem(focus: boolean) {
    clearHover()
    if (focus && ecosystemOpen) menu.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()
    focusMenu.current = focus
    setPanel('ecosystem')
  }

  function leaveEcosystem() {
    clearHover()
    hoverTimer.current = window.setTimeout(() => {
      if (menu.current?.querySelector(':focus-visible')) return
      setPanel(previous => previous === 'ecosystem' ? null : previous)
    }, 140)
  }

  useEffect(() => { setPanel(null); clearHover() }, [channel, location, account?.profile?.uid])
  useEffect(() => clearHover, [])

  useEffect(() => {
    const header = masthead.current
    if (!measurePanelSpace || !header) return
    const viewport = window.visualViewport
    const measure = () => {
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight
      const available = bottom - header.getBoundingClientRect().bottom - 8
      header.style.setProperty('--masthead-panel-space', Math.max(0, available) + 'px')
    }
    measure()
    window.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    viewport?.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
      viewport?.removeEventListener('resize', measure)
    }
  }, [measurePanelSpace])

  useEffect(() => {
    if (!ecosystemOpen) return
    function dismiss(event: PointerEvent | FocusEvent) {
      const target = event.target as Node
      if (!home.current?.contains(target) && !menu.current?.contains(target)) setPanel(previous => previous === 'ecosystem' ? null : previous)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      setPanel(null)
      const trigger = window.matchMedia('(max-width: 767.98px)').matches ? toggle.current : homeLink.current
      trigger?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [ecosystemOpen])

  const settings = <HeaderPreferencesPanel {...preferences} closePreferences={() => {
    setPanel(null)
    return preferencesButton.current
  }} />
  return <header ref={masthead} className={styles.header} lang={lang}>
    <PageContainer className={cx(styles.row, account && !account.profile && styles.withSignIn)}>
      <Link className={styles.brand} to={homePath} activeOptions={{ exact: true }}>
        <img src="/brand/gofurry-horizontal.svg" alt="GoFurry" width={128} height={32} />
      </Link>
      <nav className={styles.navigation} aria-label={copy.navigation}>
        <div className={styles.navItem} ref={home} data-current={channel === 'home' || undefined}
          onPointerEnter={event => {
            if (event.pointerType !== 'mouse' || window.matchMedia('(max-width: 767.98px)').matches) return
            clearHover()
            if (!ecosystemOpen) {
              focusMenu.current = false
              hoverTimer.current = window.setTimeout(() => setPanel(previous => previous ?? 'ecosystem'), 150)
            }
          }}
          onPointerLeave={event => { if (event.pointerType === 'mouse') leaveEcosystem() }}
          onKeyDown={event => {
            if (event.key !== 'ArrowDown') return
            event.preventDefault()
            openEcosystem(true)
          }}>
          <Link to={homePath} ref={homeLink} aria-current={channel === 'home' ? 'page' : undefined}
            activeOptions={{ exact: true }} aria-keyshortcuts="ArrowDown" onClick={() => setPanel(null)}>{copy.home}</Link>
          <button type="button" ref={toggle} className={styles.ecosystemToggle} aria-label={copy.ecosystem}
            aria-expanded={ecosystemOpen} aria-controls={ecosystemOpen ? menuId : undefined}
            onClick={event => {
              if (ecosystemOpen) { clearHover(); setPanel(null) }
              else openEcosystem(event.detail === 0)
            }}><CaretDownIcon size={13} aria-hidden="true" /></button>
        </div>
        {(['sites', 'games'] as const).map(item => <Link key={item} className={styles.navItem}
          data-current={channel === item || undefined} to={localizedPath('/' + item, locale)}
          aria-current={channel === item ? 'page' : undefined} onClick={() => setPanel(null)}>{copy[item]}</Link>)}
      </nav>
      <div className={styles.actions}>
        <HeaderSearch locale={locale} open={panel === 'search'} onOpenChange={changeSearch} />
        <a className={styles.start} href={localizedPath('/start', locale)} aria-label={copy.start}>
          <BrowsersIcon size={18} aria-hidden="true" /><span className={styles.startLabel}>{copy.start}</span>
        </a>
        {account?.profile ? <AccountMenu key={account.session} session={account.session} onLogout={onLogout} signingOut={signingOut} locale={locale} profile={account.profile} trigger={preferencesButton}
          triggerClass={styles.avatar} popupClass={overlays.surface} sideOffset={headerPopoverOffset}
          open={panel === 'account' || panel === 'preferences'} onOpenChange={open => {
            clearHover()
            setPanel(current => open ? 'account' : current === 'account' || current === 'preferences' ? null : current)
          }} onAccount={account.onAccount} onPreferences={() => setPanel('preferences')}
          preferences={panel === 'preferences' ? settings : undefined} /> : <>
          <Popover title={copy.preferences} width={280} align="end" sideOffset={headerPopoverOffset} lang={lang}
            control={{ open: panel === 'preferences', onOpenChange: open => {
              clearHover()
              setPanel(previous => open ? 'preferences' : previous === 'preferences' ? null : previous)
            } }} trigger={
              <IconButton ref={preferencesButton} disabled={!hydrated} className={styles.preferencesButton} aria-label={copy.preferences} size="default"><GearIcon /></IconButton>
            }>
            {settings}
          </Popover>
          {account && (account.checking
            ? <span className={styles.checking} role="status" aria-label={accountText[locale].checking} />
            : <Button size="compact" className={styles.signIn} disabled={!hydrated} onClick={account.onSignIn}>{entryLabel(account, locale)}</Button>)}
        </>}
      </div>
    </PageContainer>
    <AnimatePresence>
      {ecosystemOpen && <HomeMegaMenu id={menuId} locale={locale} panelRef={menu} focusOnMount={focusMenu.current}
        onEnter={clearHover} onLeave={leaveEcosystem} onNavigate={() => setPanel(null)} />}
    </AnimatePresence>
  </header>
}

function headerPopoverOffset({ side }: { side: string }) {
  // Clear the rest of the 56px action row and the 40px navigation row on mobile.
  return side === 'bottom' && window.matchMedia('(max-width: 767.98px)').matches ? 6 + 8 + 40 : 6
}

export const BrowserPreferences = createContext<HeaderPreferences | null>(null)

export function HeaderPreferencesPanel({
  locale, appearance, contentPreference, onLocaleChange, onAppearanceChange, onContentPreferenceChange, onStoreChange,
  closePreferences, onConfirmNSFW, section,
}: HeaderPreferences & { closePreferences: () => HTMLElement | null; section?: 'display' | 'browsing' }) {
  const links = useLinkPreference(locale)
  const region = useStoreRegion()
  const copy = messages[locale]
  const marketLabel = section
    ? locale === 'zh' ? 'Steam 默认价格地区' : 'Default Steam market'
    : locale === 'zh' ? '商店区域' : 'Store region'
  const row = section ? styles.settingRow : styles.preference
  const fields = <>
    {section !== 'browsing' && <>
      <div className={row}>
        <span>{copy.language}</span>
        <SegmentedControl label={copy.language} choices={languages} value={locale} onChange={onLocaleChange} />
      </div>
      <div className={row}>
        <span>{copy.appearance}</span>
        <SegmentedControl label={copy.appearance} choices={appearances.map(value => ({ value, label: copy[value] }))}
          value={appearance} onChange={onAppearanceChange} />
      </div>
      <div className={row}>
        {section && <span>{marketLabel}</span>}
        <SelectField label={marketLabel} hideLabel={!!section} value={region}
          options={[{ value: 'auto', label: locale === 'zh' ? '自动（根据语言）' : 'Automatic (by language)' },
            ...marketOptions.map(({ value, currency, name }) => ({ value, label: name[locale] + ' · ' + currency }))]}
          onValueChange={value => {
            if (value && storeRegion(value) !== region) onStoreChange?.(storeRegion(value))
          }} />
      </div>
    </>}
    {section !== 'display' && <>
      <div className={row}>
        <span>{copy.content}</span>
        <SegmentedControl label={copy.content} choices={contentModes} value={contentPreference} onChange={next => {
          if (next === 'NSFW' && onConfirmNSFW && contentPreference === 'SFW') {
            onConfirmNSFW(closePreferences())
          } else onContentPreferenceChange(next)
        }} />
      </div>
      {links && <Switch label={links.label} checked={links.checked}
        onCheckedChange={enabled => links.change(enabled, enabled ? null : closePreferences())} />}
    </>}
  </>
  return section ? fields : <div className={styles.panel}>{fields}</div>
}
