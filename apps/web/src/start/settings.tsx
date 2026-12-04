import { cx } from '../styles/classes'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { useStartMotion } from './ui/motion'
import { Dialog } from '@base-ui/react/dialog'
import { Tabs } from '@base-ui/react/tabs'
import { StartRadio, StartSegmentedControl, StartSwitch } from './ui/choice'
import { ColorThemePicker } from './ui/color-theme-picker'
import { useQuickMessages } from './quick-access-messages'
import { RadioGroup } from '@base-ui/react/radio-group'
import { GearSixIcon } from '@phosphor-icons/react/dist/ssr/GearSix'
import { GithubLogoIcon } from '@phosphor-icons/react/dist/ssr/GithubLogo'
import { MonitorIcon } from '@phosphor-icons/react/dist/ssr/Monitor'
import { SunIcon } from '@phosphor-icons/react/dist/ssr/Sun'
import { MoonIcon } from '@phosphor-icons/react/dist/ssr/Moon'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { ChatsCircleIcon } from '@phosphor-icons/react/dist/ssr/ChatsCircle'
import { CopyIcon } from '@phosphor-icons/react/dist/ssr/Copy'
import { EnvelopeSimpleIcon } from '@phosphor-icons/react/dist/ssr/EnvelopeSimple'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/ssr/PaperPlaneTilt'
import styles from './settings.module.scss'
import { useStartPreferences, type ContentPreference, type Locale, type ThemePreference } from './preferences'
import chrome from './chrome.module.scss'
import overlay from './ui/overlays.module.scss'
import controls from './ui/controls.module.scss'
import { useStartMessages } from './messages'
import { useThemeReveal } from './theme-reveal'
import { WallpaperLibrary } from './wallpaper-library'
import { useWallpaper } from './wallpaper-state'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { useRailMessages } from './rail-messages'
import { useWidgetRails } from './widget-rails-state'

const materials = ['frosted', 'liquid', 'transparent'] as const

export function StartSettings({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const { region, locale, themePreference, contentPreference, setLocale, setContentPreference, quickAccess, setQuickAccess, showFurrySearch, setShowFurrySearch, showHomepageEntry, setShowHomepageEntry, startMaterial, setStartMaterial, colorTheme, setColorTheme } = useStartPreferences()
  const m = useStartMessages()
  const q = useQuickMessages()
  const rail = useRailMessages()
  const { leftEnabled, rightEnabled, setEnabled } = useWidgetRails()
  const themes = useRef<HTMLDivElement>(null)
  const reveal = useThemeReveal()
  const [library, setLibrary] = useState(false)
  const pendingLibrary = useRef(false), trigger = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const { preference } = useWallpaper()
  const [tab, setTab] = useState('basic')
  const layoutId = useId()
  const transition = useStartMotion()
  const selectionTransition = useStartMotion(0.4)
  return <><Dialog.Root open={open} onOpenChange={(value) => { if (value) setTab('basic'); setOpen(value) }}>
    <Dialog.Trigger ref={trigger} aria-label={m.settings} data-start-settings className={cx(controls.header, styles.trigger)}><GearSixIcon size={21} aria-hidden="true" /></Dialog.Trigger>
    <AnimatePresence onExitComplete={() => { if (pendingLibrary.current) { pendingLibrary.current = false; setLibrary(true) } }}>{open && <Dialog.Portal keepMounted>
      <Dialog.Backdrop className={overlay.backdrop} render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />} />
      <Dialog.Popup data-start-preferences className={overlay.popup} initialFocus={closeButton} finalFocus={trigger} render={<motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={transition} />}>
        <div className={overlay.heading}>
          <Dialog.Title className={overlay.title}>{m.settings}</Dialog.Title>
          <Dialog.Close ref={closeButton} aria-label={m.close} className={cx(controls.glass, overlay.close)}><XIcon size={18} aria-hidden="true" /></Dialog.Close>
        </div>
        <LayoutGroup id={layoutId}><Tabs.Root value={tab} onValueChange={(value) => setTab(String(value))}>
          <Tabs.List aria-label={m.settings} activateOnFocus className={styles.tabs}>
            <Tabs.Tab value="basic" className={styles.tab}>{m.basic}{tab === 'basic' && <motion.span layoutId="tab" data-settings-tab-indicator className={styles.tabIndicator} transition={selectionTransition} />}</Tabs.Tab>
            <Tabs.Tab value="advanced" className={styles.tab}>{m.advanced}{tab === 'advanced' && <motion.span layoutId="tab" data-settings-tab-indicator className={styles.tabIndicator} transition={selectionTransition} />}</Tabs.Tab>
            <Tabs.Tab value="feedback" className={styles.tab}>{m.feedback.tab}{tab === 'feedback' && <motion.span layoutId="tab" data-settings-tab-indicator className={styles.tabIndicator} transition={selectionTransition} />}</Tabs.Tab>
          </Tabs.List>
          <SettingsPanels>
            <Tabs.Panel value="basic" keepMounted className={styles.panel}>
              <fieldset className={styles.field}><legend className={styles.label}>{m.languageSetting}</legend>
                <RadioGroup aria-label={m.languageSetting} value={locale} onValueChange={(value: Locale) => setLocale(value)} className={styles.languages}>
                  <StartRadio value="zh" checked={locale === 'zh'}>简体中文</StartRadio>
                  <StartRadio value="en" checked={locale === 'en'}>English</StartRadio>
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
              <fieldset className={styles.field}><legend className={styles.label}>{m.colorTheme}</legend>
                <ColorThemePicker label={m.colorTheme} value={colorTheme} onChange={setColorTheme} />
              </fieldset>
              <label className={styles.quickSetting}>{q.toggle}<StartSwitch checked={quickAccess} onCheckedChange={setQuickAccess} /></label>
              <label className={styles.quickSetting}>{m.showFurrySearch}<StartSwitch checked={showFurrySearch} onCheckedChange={setShowFurrySearch} /></label>
              <button type="button" data-open-wallpapers className={styles.wallpaperSetting} onClick={() => { pendingLibrary.current = true; setOpen(false) }}><span>{locale === 'zh' ? '背景' : 'Background'}</span><span>{locale === 'zh' ? ({ random: '随机', fixed: '固定', off: '关闭' }[preference?.mode ?? 'random']) : preference?.mode ?? 'random'} <CaretRightIcon size={14} /></span></button>
              {region === 'INTL' && <fieldset className={styles.field}><legend className={styles.label}>{m.contentPreference}</legend>
                <StartSegmentedControl label={m.contentPreference} value={contentPreference} indicator="content" onChange={(value: ContentPreference) => setContentPreference(value)}
                  choices={[{ value: 'SFW', label: 'SFW' }, { value: 'NSFW', label: 'NSFW' }]} />
              </fieldset>}
            </Tabs.Panel>
            <Tabs.Panel value="advanced" keepMounted className={styles.panel}>
              <fieldset className={styles.field}><legend className={styles.label}>{m.material.label}</legend>
                <StartSegmentedControl label={m.material.label} value={startMaterial} onChange={setStartMaterial} wrap
                  choices={materials.map(value => ({ value, label: m.material[value] }))} />
              </fieldset>
              <label className={styles.quickSetting}>{m.showHomepageEntry}<StartSwitch checked={showHomepageEntry} onCheckedChange={setShowHomepageEntry} /></label>
              {([['leftEnabled', rail.showOfficial, leftEnabled], ['rightEnabled', rail.showWidgets, rightEnabled]] as const).map(([key, label, checked]) =>
                <label key={key} className={styles.quickSetting}>{label}<StartSwitch checked={checked} onCheckedChange={value => setEnabled(key, value)} /></label>
              )}
            </Tabs.Panel>
            <Tabs.Panel value="feedback" className={styles.panel}><SettingsFeedback /></Tabs.Panel>
          </SettingsPanels>
        </Tabs.Root></LayoutGroup>
        <footer className={styles.footer}><GithubLogoIcon size={17} aria-hidden="true" className={styles.githubIcon} /><p className={styles.caption}>{m.githubLead}<a href="https://github.com/gofurry" target="_blank" rel="noopener noreferrer" aria-label={m.github} className={styles.github}>GitHub</a>{m.githubStop}</p></footer>
      </Dialog.Popup>
    </Dialog.Portal>}</AnimatePresence>
  </Dialog.Root><WallpaperLibrary open={library} close={() => setLibrary(false)} finalFocus={trigger} /></>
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
const telegram = 't.me/GoFurryOfficial'

function SettingsFeedback() {
  const { region } = useStartPreferences()
  const { feedback: m } = useStartMessages()
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>()
  const status = copyStatus ? m[copyStatus] : ''
  const contact = cx(controls.glass, styles.contact)

  async function copyGroup() {
    try {
      await navigator.clipboard.writeText(qqGroup)
      setCopyStatus('copied')
    } catch {
      setCopyStatus('failed')
    }
  }

  return <div className={styles.feedback}>
    <button type="button" className={contact} aria-label={`${m.copyGroup} ${qqGroup}`} onClick={() => void copyGroup()}>
      <ChatsCircleIcon size={18} aria-hidden="true" />
      <span className={styles.contactDetails}>{m.qq}<span>{qqGroup}</span></span>
      <span className={styles.contactAction} aria-hidden="true">{status || <CopyIcon size={16} />}</span>
    </button>
    <span role="status" className={chrome.srOnly}>{status}</span>
    {region === 'INTL' && <a className={contact} href={`https://${telegram}`} target="_blank" rel="noopener noreferrer" data-quick-ignore>
      <PaperPlaneTiltIcon size={18} aria-hidden="true" />
      <span className={styles.contactDetails}>{m.telegram}<span>{telegram}</span></span>
    </a>}
    <a className={contact} href={`mailto:${email}`}>
      <EnvelopeSimpleIcon size={18} aria-hidden="true" />
      <span className={styles.contactDetails}>{m.email}<span>{email}</span></span>
    </a>
  </div>
}
