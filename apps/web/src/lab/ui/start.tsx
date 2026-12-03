import { useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Dialog } from '@base-ui/react/dialog'
import { Popover } from '@base-ui/react/popover'
import { Menu } from '@base-ui/react/menu'
import { RadioGroup } from '@base-ui/react/radio-group'
import { AnimatePresence, motion } from 'motion/react'
import { CalculatorIcon } from '@phosphor-icons/react/dist/ssr/Calculator'
import { GearSixIcon } from '@phosphor-icons/react/dist/ssr/GearSix'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { useStartMotion } from '../../start/ui/motion'
import { cx } from '../../styles/classes'
import { useStartPreferences } from '../../start/preferences'
import { AcrylicInput, StartIconButton } from '../../start/ui/controls'
import { StartRadio, StartSegmentedControl, StartSwitch } from '../../start/ui/choice'
import { StartNotice } from '../../start/ui/feedback'
import { StartPopoverPopup } from '../../start/ui/overlays'
import { useStartSurface } from '../../start/ui/start-material'
import controls from '../../start/ui/controls.module.scss'
import overlays from '../../start/ui/overlays.module.scss'
import styles from './start.module.scss'

const repo = 'https://github.com/librecosta/gofurry/blob/develop/apps/web/src/start/'
const navigation = [['foundation', 'Foundation'], ['controls', 'Controls'], ['choices', 'Choices'], ['overlays', 'Overlays'], ['feedback', 'Feedback'], ['catalog', 'Catalog']]
const materials = [
  { value: 'frosted', label: 'Frosted' },
  { value: 'liquid', label: 'Liquid' },
  { value: 'transparent', label: 'Transparent' },
] as const

export function StartGallery() {
  const { theme, setTheme, startMaterial, setStartMaterial } = useStartPreferences()
  return <div className={styles.layout}>
    <aside className={styles.sidebar}>
      <nav aria-label="Start components">{navigation.map(([id, label]) => <a key={id} href={'#' + id}>{label}</a>)}</nav>
      <Link to="/start">Open Start ↗</Link>
    </aside>
    <main className={styles.content}>
      <header className={styles.intro}>
        <h1>Start UI Gallery</h1>
        <p>Inspect the controls and materials used on the Start page.</p>
        <div className={styles.previewControls}>
          <StartSegmentedControl label="Preview theme" value={theme} onChange={setTheme}
            choices={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
          <StartSegmentedControl label="Preview material" value={startMaterial} onChange={setStartMaterial} choices={materials} wrap />
        </div>
      </header>
      <Section id="foundation" title="Foundation">
        <Example title="Theme tokens" source="styles/_tokens.scss" used="Start canvas, search and overlays" code="background: var(--page-background);">
          <div className={styles.swatches}>{[['Page', '--page-background'], ['Surface', '--overlay-surface'], ['Selected', '--overlay-selected-surface'], ['Text', '--overlay-text']].map(([label, token]) =>
            <span key={token}><i style={{ backgroundColor: 'var(' + token + ')' }} />{label}</span>)}</div>
        </Example>
        <Example title="Wallpaper materials" source="ui/start-material.tsx" used="Search, quick access and the tool rails"
          code="const surface = useStartSurface('tool')">
          <MaterialExample />
        </Example>
      </Section>
      <Section id="controls" title="Controls">
        <Example title="Icon button" source="ui/controls.tsx" used="Start account menu" code={'<StartIconButton tone="header" aria-label="Settings">…</StartIconButton>'}>
          <div className={styles.inline}>
            <StartIconButton tone="header" aria-label="Header action" className={styles.icon}><GearSixIcon size={20} /></StartIconButton>
            <StartIconButton aria-label="Add" className={styles.icon}><PlusIcon size={20} /></StartIconButton>
            <StartIconButton aria-label="Add unavailable" className={styles.icon} disabled><PlusIcon size={20} /></StartIconButton>
          </div>
        </Example>
        <Example title="Acrylic input" source="ui/controls.tsx" used="Wallpaper, city, widget and quick-access forms"
          code={'<AcrylicInput aria-label="Filter items" />'}>
          <div className={styles.stack}>
            <AcrylicInput className={styles.input} aria-label="Filter items" placeholder="Filter items" />
            <AcrylicInput className={styles.input} aria-label="Unavailable input" value="Unavailable" disabled />
          </div>
        </Example>
      </Section>
      <Section id="choices" title="Choices">
        <Example title="Segmented control" source="ui/choice.tsx" used="Appearance, material and content settings"
          code={'<StartSegmentedControl label="Appearance" value={mode} choices={choices} onChange={setMode} />'}>
          <ChoiceExample />
        </Example>
        <Example title="Radio and switch" source="ui/choice.tsx" used="Language and feature settings"
          code={'<StartSwitch checked={enabled} onCheckedChange={setEnabled} />'}>
          <ToggleExample />
        </Example>
      </Section>
      <Section id="overlays" title="Overlays">
        <Example title="Popover and menu" source="ui/overlays.tsx" used="Tool rails and the account menu"
          code="&lt;Popover.Positioner&gt;&lt;StartPopoverPopup&gt;…&lt;/StartPopoverPopup&gt;&lt;/Popover.Positioner&gt;">
          <div className={styles.inline}><PopoverExample /><MenuExample /></div>
        </Example>
        <Example title="Dialog surface" source="ui/overlays.module.scss" used="Settings, widget manager and quick access"
          code="&lt;Dialog.Popup className={overlays.popup}&gt;…&lt;/Dialog.Popup&gt;">
          <DialogExample />
        </Example>
      </Section>
      <Section id="feedback" title="Feedback">
        <Example title="Inline notice" source="ui/feedback.tsx" used="Local wallpaper permissions and scan status"
          code={'<StartNotice>{status}</StartNotice>'}>
          <NoticeExample />
        </Example>
      </Section>
      <section id="catalog" className={styles.section}>
        <h2>Component catalog</h2>
        <div className={styles.grid}>
          <div className={styles.card}>
            <h3>Available</h3>
            <ul>
              <li><a href="#foundation">Theme tokens and three material recipes</a></li>
              <li><a href="#controls">Icon button and acrylic input</a></li>
              <li><a href="#choices">Segmented control, radio and switch</a></li>
              <li><a href="#overlays">Popover, menu and dialog surfaces</a></li>
              <li><a href="#feedback">Inline status notice</a></li>
            </ul>
          </div>
          <div className={styles.card}>
            <h3>Planned</h3>
            <ul><li>Curated color themes</li><li>General-purpose action buttons</li><li>Shared checkbox and progress controls</li></ul>
          </div>
        </div>
      </section>
    </main>
  </div>
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section id={id} className={styles.section}><h2>{title}</h2><div className={styles.grid}>{children}</div></section>
}

function Example({ title, source, used, code, children }: { title: string; source: string; used: string; code: string; children: ReactNode }) {
  return <article className={styles.card}>
    <h3>{title}</h3>
    <p>{used}</p>
    <div className={styles.stage}>{children}</div>
    <div className={styles.meta}>
      <a href={repo + source} target="_blank" rel="noreferrer">Source ↗</a>
      <details><summary>Usage</summary><pre><code>{code}</code></pre></details>
    </div>
  </article>
}

function MaterialExample() {
  const { startMaterial } = useStartPreferences()
  const surface = useStartSurface('tool')
  return <div className={styles.material} data-gallery-material={startMaterial}>
    <StartIconButton {...surface.props} className={cx(styles.icon, surface.className)} aria-label="Material sample"><CalculatorIcon size={22} /></StartIconButton>
    <span>{materials.find(item => item.value === startMaterial)?.label}</span>
    {surface.binding}
  </div>
}

function ChoiceExample() {
  const [value, setValue] = useState('auto')
  return <StartSegmentedControl label="Sample setting" value={value} onChange={setValue}
    choices={[{ value: 'auto', label: 'Auto' }, { value: 'manual', label: 'Manual' }, { value: 'off', label: 'Off', disabled: true }]} />
}

function ToggleExample() {
  const [value, setValue] = useState('on'), [enabled, setEnabled] = useState(false)
  return <div className={styles.stack}>
    <RadioGroup value={value} aria-label="Preview quality" onValueChange={next => setValue(String(next))} className={styles.inline}>
      <StartRadio value="on" checked={value === 'on'}>Standard</StartRadio>
      <StartRadio value="off" checked={value === 'off'}>Compact</StartRadio>
      <StartRadio value="other" checked={false} disabled>Offline</StartRadio>
    </RadioGroup>
    <label className={styles.inline}>Show shortcuts <StartSwitch checked={enabled} onCheckedChange={setEnabled} /></label>
  </div>
}

function PopoverExample({ label = 'Open popover' }: { label?: string }) {
  const [open, setOpen] = useState(false)
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger className={cx(controls.glass, styles.action)}>{label}</Popover.Trigger>
    <AnimatePresence>{open && <Popover.Portal keepMounted>
      <Popover.Positioner sideOffset={8} className={styles.positioner}>
        <StartPopoverPopup className={styles.popover}>
          <Popover.Title>Compact floating panel</Popover.Title>
          <Popover.Close className={cx(controls.glass, styles.action)}>Done</Popover.Close>
        </StartPopoverPopup>
      </Popover.Positioner>
    </Popover.Portal>}</AnimatePresence>
  </Popover.Root>
}

function MenuExample() {
  return <Menu.Root><Menu.Trigger className={cx(controls.glass, styles.action)}>Open menu</Menu.Trigger>
    <Menu.Portal><Menu.Positioner sideOffset={8} className={styles.positioner}>
      <Menu.Popup className={overlays.menu}>
        <Menu.Item className={overlays.menuItem}>Preferences</Menu.Item>
        <Menu.Item className={overlays.menuItem} disabled>Sign in</Menu.Item>
      </Menu.Popup>
    </Menu.Positioner></Menu.Portal>
  </Menu.Root>
}

function DialogExample() {
  const [open, setOpen] = useState(false)
  const transition = useStartMotion()
  const animation = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition }
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger className={cx(controls.glass, styles.action)}>Open dialog</Dialog.Trigger>
    <AnimatePresence>{open && <Dialog.Portal keepMounted>
      <Dialog.Backdrop className={overlays.backdrop} render={<motion.div {...animation} />} />
      <Dialog.Popup className={overlays.popup} render={<motion.div {...animation} />}>
        <div className={overlays.heading}>
          <Dialog.Title className={overlays.title}>Preview settings</Dialog.Title>
          <Dialog.Close className={cx(controls.glass, overlays.close)} aria-label="Close dialog"><XIcon size={18} /></Dialog.Close>
        </div>
        <Dialog.Description>Open a second floating panel to check keyboard focus and theme inheritance.</Dialog.Description>
        <PopoverExample label="Open nested popover" />
      </Dialog.Popup>
    </Dialog.Portal>}</AnimatePresence>
  </Dialog.Root>
}

function NoticeExample() {
  const [reading, setReading] = useState(false)
  return <div className={styles.stack}>
    <button type="button" className={cx(controls.glass, styles.action)} onClick={() => setReading(value => !value)}>{reading ? 'Reset status' : 'Change status'}</button>
    <StartNotice>{reading ? 'Reading saved folder…' : 'Waiting for read-only folder access.'}</StartNotice>
  </div>
}
