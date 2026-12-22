import { restoreFocus } from './desktop-input'
import { useQuickAccess } from './quick-access-data'
import { SearchSettings, QuickSettings, ToolbarPlacement } from './layout-settings'
import { cx } from './styles/classes'
import { useImperativeHandle, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { useStartMotion } from './ui/motion'
import { Dialog } from '@base-ui/react/dialog'
import { ScrollArea } from '@base-ui/react/scroll-area'
import { Tabs } from '@base-ui/react/tabs'
import { StartRadio, StartSegmentedControl, StartSwitch } from './ui/choice'
import { ColorThemePicker } from './ui/color-theme-picker'
import { useQuickMessages } from './quick-access-messages'
import { RadioGroup } from '@base-ui/react/radio-group'
import { GearSixIcon } from '@phosphor-icons/react/dist/csr/GearSix'
import { GithubLogoIcon } from '@phosphor-icons/react/dist/csr/GithubLogo'
import { MonitorIcon } from '@phosphor-icons/react/dist/csr/Monitor'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { XLogoIcon } from '@phosphor-icons/react/dist/csr/XLogo'
import { ChatsCircleIcon } from '@phosphor-icons/react/dist/csr/ChatsCircle'
import { EnvelopeSimpleIcon } from '@phosphor-icons/react/dist/csr/EnvelopeSimple'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/csr/PaperPlaneTilt'
import { goFurryRepository, goFurryTelegram, libreCostaX } from '@gofurry/browser/community'
import styles from './settings.module.scss'
import { useStartPreferences, type Language, type ThemePreference } from './preferences'
import { CopyButton } from './ui/copy-button'
import overlay from './ui/overlays.module.scss'
import controls from './ui/controls.module.scss'
import { useStartMessages } from './messages'
import { useThemeReveal } from './theme-reveal'
import { WallpaperLibrary } from './wallpaper-library'
import { useWallpaper } from './wallpaper-state'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { useWidgetMessages } from './widget-messages'
import { WidgetManager } from './widget-manager'
import { MaterialControls } from './material-controls'
import { startMaterials } from './start-materials'

export function StartSettings({ open, setOpen, anchor }: {
  open: boolean; setOpen: (open: boolean) => void; anchor?: RefObject<HTMLButtonElement | null>
}) {
  const {
    locale, themePreference, language, setLanguage, showHomepageEntry, setShowHomepageEntry,
    showLogo, setLayout, avatarSize, avatarShape, showWeather, setShowWeather, accountButton, setAccountButton, startMaterial, setStartMaterial, colorTheme, setColorTheme,
  } = useStartPreferences()
  const m = useStartMessages()
  const q = useQuickMessages()
  const { widgets } = useWidgetMessages()
  const themes = useRef<HTMLDivElement>(null)
  const reveal = useThemeReveal()
  const [library, setLibrary] = useState(false)
  const pendingLibrary = useRef(false), gear = useRef<HTMLButtonElement>(null)
  const trigger = anchor ?? gear
  const closeButton = useRef<HTMLButtonElement>(null)
  const { preference } = useWallpaper()
  const [tab, setTab] = useState('basic')
  const pendingQuick = useRef(false)
  const { settings, openLauncher } = useQuickAccess()
  useImperativeHandle(settings, () => (target = 'quick') => {
    if (target === 'wallpaper') { setOpen(false); setLibrary(true); return }
    setTab(target)
    setOpen(true)
  })
  const layoutId = useId()
  const transition = useStartMotion()
  const selectionTransition = useStartMotion(0.4)
  return <><Dialog.Root open={open} onOpenChange={(value) => { if (value) setTab('basic'); setOpen(value) }}>
    {!anchor && <Dialog.Trigger ref={gear} aria-label={m.settings} data-start-settings className={cx(controls.header, styles.trigger)}><GearSixIcon size={21} aria-hidden="true" /></Dialog.Trigger>}
    <AnimatePresence onExitComplete={() => {
      if (anchor) setTab('basic')
      if (pendingQuick.current) {
        pendingQuick.current = false
        openLauncher({ source: 'settings', editing: true, trigger: trigger.current })
      }
      if (pendingLibrary.current) { pendingLibrary.current = false; setLibrary(true) }
    }}>{open && <Dialog.Portal keepMounted>
      <Dialog.Backdrop className={overlay.backdrop} render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />} />
      <Dialog.Popup data-start-preferences className={cx(overlay.popup, styles.dialog)} initialFocus={closeButton} finalFocus={() => restoreFocus(trigger.current)} render={<motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={transition} />}><SettingsScroll>
        <div className={overlay.heading}>
          <Dialog.Title className={overlay.title}>{m.settings}</Dialog.Title>
          <Dialog.Close ref={closeButton} aria-label={m.close} className={cx(controls.glass, overlay.close)}><XIcon size={18} aria-hidden="true" /></Dialog.Close>
        </div>
        <LayoutGroup id={layoutId}><Tabs.Root value={tab} onValueChange={(value) => setTab(String(value))}>
          <Tabs.List aria-label={m.settings} activateOnFocus className={styles.tabs}>
            {Object.entries({ basic: m.basic, materials: m.materials, search: q.search, quick: q.quick, widgets, feedback: m.feedback.tab }).map(([value, label]) =>
              <Tabs.Tab key={value} value={value} className={styles.tab}>{label}
                {tab === value && <motion.span layoutId="tab" data-settings-tab-indicator className={styles.tabIndicator} transition={selectionTransition} />}
              </Tabs.Tab>)}
          </Tabs.List>
          <SettingsPanels>
            <Tabs.Panel value="basic" keepMounted className={styles.panel}>
              <fieldset className={styles.field}><legend className={styles.label}>{m.languageSetting}</legend>
                <RadioGroup aria-label={m.languageSetting} value={language} onValueChange={(value: Language) => setLanguage(value)} className={styles.languages}>
                  <StartRadio value="browser" checked={language === 'browser'}>{m.browser}</StartRadio>
                  <StartRadio value="zh-Hans" checked={language === 'zh-Hans'}>简体中文</StartRadio>
                  <StartRadio value="en" checked={language === 'en'}>English</StartRadio>
                </RadioGroup>
              </fieldset>
              <fieldset className={styles.field}><legend className={styles.label}>{m.appearance}</legend>
                <StartSegmentedControl groupRef={themes} label={m.appearance} value={themePreference} indicator="appearance" onChange={(value: ThemePreference) => {
                  const anchor = themes.current?.querySelector<HTMLElement>('[data-theme-choice="' + value + '"]')
                  if (anchor) reveal(anchor, value)
                }} choices={[
                  { value: 'system', label: <><MonitorIcon size={16} aria-hidden="true" />{m.system}</> },
                  { value: 'light', label: <><SunIcon size={16} aria-hidden="true" />{m.light}</> },
                  { value: 'dark', label: <><MoonIcon size={16} aria-hidden="true" />{m.dark}</> },
                ]} />
              </fieldset>
              <label className={styles.quickSetting}>{m.showLogo}<StartSwitch checked={showLogo} onCheckedChange={showLogo => setLayout({ showLogo })} /></label>
              <label className={styles.quickSetting}>{m.showHomepageEntry}<StartSwitch checked={showHomepageEntry} onCheckedChange={setShowHomepageEntry} /></label>
              <label className={styles.quickSetting}>{m.showWeather}<StartSwitch checked={showWeather} onCheckedChange={setShowWeather} /></label>
              <ToolbarPlacement />
              <fieldset className={styles.field}><legend className={styles.label}>{m.accountButton}</legend>
                <StartSegmentedControl label={m.accountButton} value={accountButton} onChange={setAccountButton}
                  choices={[{ value: 'avatar', label: m.avatar }, { value: 'settings', label: m.settingsIcon }]} />
              </fieldset>
              {accountButton === 'avatar' && <>
                <fieldset className={styles.field}><legend className={styles.label}>{m.avatarShape}</legend>
                  <StartSegmentedControl label={m.avatarShape} value={avatarShape} onChange={avatarShape => setLayout({ avatarShape })}
                    choices={[{ value: 'soft-square', label: m.square }, { value: 'circle', label: m.circle }]} />
                </fieldset>
                <fieldset className={styles.field}><legend className={styles.label}>{m.avatarSize}</legend>
                  <StartSegmentedControl label={m.avatarSize} value={avatarSize} onChange={avatarSize => setLayout({ avatarSize })}
                    choices={[{ value: 'standard', label: q.standard }, { value: 'large', label: q.large }]} />
                </fieldset>
              </>}
              <button type="button" data-open-wallpapers className={styles.wallpaperSetting} onClick={() => { pendingLibrary.current = true; setOpen(false) }}><span>{locale === 'zh' ? '背景' : 'Background'}</span><span>{locale === 'zh' ? ({ random: '随机', fixed: '固定', off: '关闭' }[preference?.mode ?? 'random']) : preference?.mode ?? 'random'} <CaretRightIcon size={14} /></span></button>
            </Tabs.Panel>
            <Tabs.Panel value="materials" keepMounted className={styles.panel}>
              <fieldset className={styles.field}><legend className={styles.label}>{m.colorTheme}</legend>
                <ColorThemePicker label={m.colorTheme} value={colorTheme} onChange={setColorTheme} />
              </fieldset>
              <fieldset className={styles.field}><legend className={styles.label}>{m.material.label}</legend>
                <StartSegmentedControl label={m.material.label} value={startMaterial} onChange={setStartMaterial} wrap
                  choices={startMaterials.map(value => ({ value, label: m.material[value] }))} />
                <MaterialControls />
              </fieldset>
            </Tabs.Panel>
            <Tabs.Panel value="search" className={styles.panel}><SearchSettings /></Tabs.Panel>
            <Tabs.Panel value="quick" className={styles.panel}><QuickSettings manage={() => { pendingQuick.current = true; setOpen(false) }} /></Tabs.Panel>
            <Tabs.Panel value="widgets" className={styles.panel}><WidgetManager /></Tabs.Panel>
            <Tabs.Panel value="feedback" className={styles.panel}><SettingsFeedback /></Tabs.Panel>
          </SettingsPanels>
        </Tabs.Root></LayoutGroup>
        <footer className={styles.footer}><GithubLogoIcon size={17} aria-hidden="true" className={styles.githubIcon} /><p className={styles.caption}>{m.githubLead}<a href={goFurryRepository} target="_blank" rel="noopener noreferrer" aria-label={m.github} className={styles.github}>GitHub</a>{m.githubStop}</p></footer>
      </SettingsScroll></Dialog.Popup>
    </Dialog.Portal>}</AnimatePresence>
  </Dialog.Root><WallpaperLibrary open={library} close={() => setLibrary(false)} finalFocus={trigger} /></>
}

function SettingsScroll({ children }: { children: ReactNode }) {
  return <ScrollArea.Root className={styles.scroll}>
    <ScrollArea.Viewport data-settings-viewport className={styles.viewport}>
      <ScrollArea.Content className={styles.content} style={{ minWidth: 0 }}>{children}</ScrollArea.Content>
    </ScrollArea.Viewport>
    <ScrollArea.Scrollbar data-settings-scrollbar className={styles.scrollbar}>
      <ScrollArea.Thumb className={styles.thumb} />
    </ScrollArea.Scrollbar>
  </ScrollArea.Root>
}

function SettingsPanels({ children }: { children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number>()
  const transition = useStartMotion(0.28)

  useLayoutEffect(() => {
    const panels = content.current!
    const measure = () => setHeight(panels.getBoundingClientRect().height)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(panels)
    return () => observer.disconnect()
  }, [])

  return <motion.div className={styles.panelViewport} initial={false} animate={{ height: height ?? 'auto' }} transition={transition}>
    <div ref={content} className={styles.panels}>{children}</div>
  </motion.div>
}

const qqGroup = '1074661551'
const email = 'contact@librecosta.com'

function SettingsFeedback() {
  const { feedback: m } = useStartMessages()
  return <div className={styles.feedback}>
    <CopyButton className={styles.contact} value={qqGroup} label={`${m.copyGroup} ${qqGroup}`}>
      {(icon, status) => <>
        <ChatsCircleIcon size={18} aria-hidden="true" />
        <span className={styles.contactDetails}>{m.qq}<span>{qqGroup}</span></span>
        <span className={styles.contactAction} aria-hidden="true">{status || icon}</span>
      </>}
    </CopyButton>
      <a className={cx(controls.glass, styles.contact)} href={goFurryTelegram} target="_blank" rel="noopener noreferrer">
        <PaperPlaneTiltIcon size={18} aria-hidden="true" />
        <span className={styles.contactDetails}>{m.telegram}<span>{goFurryTelegram.slice('https://'.length)}</span></span>
      </a>
      <a className={cx(controls.glass, styles.contact)} href={libreCostaX} target="_blank" rel="noopener noreferrer">
        <XLogoIcon size={18} aria-hidden="true" />
        <span className={styles.contactDetails}>X<span>@LibreCostaHQ</span></span>
      </a>
    <CopyButton className={styles.contact} value={email} label={`${m.copyEmail} ${email}`}>
      {(icon, status) => <>
        <EnvelopeSimpleIcon size={18} aria-hidden="true" />
        <span className={styles.contactDetails}>{m.email}<span>{email}</span></span>
        <span className={styles.contactAction} aria-hidden="true">{status || icon}</span>
      </>}
    </CopyButton>
  </div>
}
