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
import { startMaterials } from '../../start/start-materials'
import { AcrylicInput, StartButton, StartIconButton } from '../../start/ui/controls'
import { ColorThemePicker } from '../../start/ui/color-theme-picker'
import { StartRadio, StartSegmentedControl, StartSwitch } from '../../start/ui/choice'
import { StartNotice } from '../../start/ui/feedback'
import { StartMenuItem, StartMenuPopup, StartPopoverPopup } from '../../start/ui/overlays'
import { useStartSurface } from '../../start/ui/start-material'
import controls from '../../start/ui/controls.module.scss'
import overlays from '../../start/ui/overlays.module.scss'
import styles from './start.module.scss'
import { ColorTokensSample } from './start-color-tokens'
import { ButtonSample, ChipsSample, FieldsSample, LoadingSample, NativeSample, PaginationSample, QuickAccessSample, RangeSample, SearchSample, TabsSample, WallpaperSample, WidgetSample } from './start-samples'
import { ComboboxSample, ContextMenuSample, CopySample, SortableSample, ToastSample, TooltipSample } from './start-interaction-samples'

const repo = 'https://github.com/librecosta/gofurry/blob/develop/apps/web/src/start/'
const navigation = [['foundation', 'Foundation'], ['controls', 'Controls'], ['choices', 'Choices'], ['overlays', 'Overlays'], ['feedback', 'Feedback'], ['navigation', 'Navigation'], ['compositions', 'Compositions'], ['catalog', 'Catalog']]
const materialLabels = { frosted: 'Frosted', liquid: 'Liquid', transparent: 'Transparent', solid: 'Solid' }
const materials = startMaterials.map(value => ({ value, label: materialLabels[value] }))

export function StartGallery() {
  const { theme, setTheme, startMaterial, setStartMaterial, colorTheme, setColorTheme } = useStartPreferences()
  return <div className={styles.layout} data-start-gallery>
    <aside className={styles.sidebar}>
      <nav aria-label="Start components">{navigation.map(([id, label]) => <a key={id} href={'#' + id}>{label}</a>)}</nav>
      <Link reloadDocument to="/start">Open Start ↗</Link>
    </aside>
    <main className={styles.content}>
      <header className={styles.intro}>
        <h1>Start UI Gallery</h1>
        <p>Inspect the controls and materials used on the Start page.</p>
        <div className={styles.previewControls}>
          <fieldset><legend>Appearance</legend>
            <StartSegmentedControl label="Preview theme" value={theme} onChange={setTheme}
              choices={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
          </fieldset>
          <fieldset className={styles.materialControl}><legend>Material</legend>
            <StartSegmentedControl label="Preview material" value={startMaterial} onChange={setStartMaterial} choices={materials} wrap />
          </fieldset>
          <fieldset className={styles.colorControl}><legend>Color Theme</legend>
            <ColorThemePicker label="Preview color theme" value={colorTheme} onChange={setColorTheme} />
          </fieldset>
        </div>
      </header>
      <Section id="foundation" heading="Foundation">
        <Example heading="Wallpaper materials" source={[['Surface binding', 'ui/start-material.tsx'], ['Solid colors', 'styles/_solid-material.scss']]}
          used="Search, quick access, tool rails and floating panels"
          code="const surface = useStartSurface('tool')" wide>
          <MaterialExample />
        </Example>
        <Example heading="Color tokens" source={[['Original', 'styles/_tokens.scss'], ['Palettes', 'styles/_color-themes.scss'], ['Picker', 'ui/color-theme-picker.tsx']]}
          used="Live Start colors for the current appearance and palette." code="background-color: var(--page-background);" wide>
          <ColorTokensSample />
        </Example>
      </Section>
      <Section id="controls" heading="Controls">
        <Example heading="Button and icon button" source="ui/controls.tsx" used="Random tools and the Start account menu" code={'<StartButton onClick={apply}>Apply</StartButton>\n<StartIconButton tone="header" aria-label="Settings">…</StartIconButton>'}>
          <div className={styles.fields}>
            <ButtonSample />
            <IconExample />
          </div>
        </Example>
        <Example heading="Text field" source="ui/controls.tsx" used="Wallpaper, city, widget and quick-access forms"
          code={'<AcrylicInput aria-label="Filter items" />'}>
          <div className={styles.stack}>
            <AcrylicInput className={styles.input} aria-label="Filter items" placeholder="Filter items" />
            <AcrylicInput className={styles.input} aria-label="Invalid shortcut name" aria-invalid="true" aria-describedby="sample-name-error" defaultValue="Taken name" />
            <span id="sample-name-error" className={styles.fieldError}>This shortcut name is already in use.</span>
            <AcrylicInput className={styles.input} aria-label="Unavailable input" value="Unavailable" disabled />
          </div>
        </Example>
        <Example heading="Textarea, select and number stepper" source={[['Textarea', 'ui/controls.tsx'], ['Select', 'ui/select.tsx'], ['Number stepper', 'ui/number-stepper.tsx']]}
          used="Candidate picker and unit conversion use the first two. The bounded stepper is available here."
          code={'<StartTextarea rows={2} />\n<StartSelect label="Unit" items={units} value={unit} onChange={setUnit} />\n<StartNumberStepper label="Quantity" decrease="Decrease" increase="Increase" min={1} max={5} value={quantity} onChange={setQuantity} />'}>
          <FieldsSample />
        </Example>
        <Example heading="Native controls and scrollbar" source={[['Scrollbar', 'styles/_scrollbar.scss'], ['Document color scheme', 'styles/appearance.scss']]}
          used="Wallpaper library scroll regions and browser color scheme" code={'@include scrollbar.thin;\n<select>…</select>'}>
          <NativeSample />
        </Example>
      </Section>
      <Section id="choices" heading="Choices">
        <Example heading="Combobox" source="ui/combobox.tsx" used="Weather city search. Type to see loading, suggestions and empty results."
          code={'<StartCombobox label="Find a city" listLabel="Matching cities" query={query} onQueryChange={setQuery} options={options} onSelect={select} loading={pending} status={message} />'}>
          <ComboboxSample />
        </Example>
        <Example heading="Segmented control" source="ui/choice.tsx" used="Appearance, material and content settings"
          code={'<StartSegmentedControl label="Appearance" value={mode} choices={choices} onChange={setMode} />'}>
          <ChoiceExample />
        </Example>
        <Example heading="Radio and switch" source="ui/choice.tsx" used="Language and feature settings"
          code={'<StartSwitch checked={enabled} onCheckedChange={setEnabled} />'}>
          <ToggleExample />
        </Example>
        <Example heading="Checkbox and slider" source={[['Checkbox', 'ui/choice.tsx'], ['Slider', 'ui/range.tsx']]} used="Character sets and password length in Random Tools"
          code={'<StartCheckbox checked={enabled} onCheckedChange={setEnabled} />\n<StartSlider label="Level" min={0} max={100} value={level} onChange={setLevel} />'}>
          <RangeSample />
        </Example>
      </Section>
      <Section id="overlays" heading="Overlays">
        <Example heading="Context menu and keyboard shortcut" source={[['Menu', 'ui/overlays.tsx'], ['Keys', 'ui/keyboard-shortcut.tsx']]}
          used="Shortcut tiles and wallpaper cards. The menu includes ordinary, disabled and destructive actions."
          code={'<StartContextMenu label="Shortcut actions" trigger={<StartButton>Pin</StartButton>}>\n  <StartMenuItem onClick={pin}>Pin</StartMenuItem>\n  <StartMenuSeparator />\n  <StartMenuItem tone="danger" onClick={remove}>Remove</StartMenuItem>\n</StartContextMenu>\n<KeyboardShortcut keys={["Shift", "F10"]} />'}>
          <ContextMenuSample />
        </Example>
        <Example heading="Tooltip" source="ui/overlays.tsx" used="Tool and widget rails, plus wallpaper pin controls. Try hover or keyboard focus."
          code={'<StartTooltip trigger={<StartButton>Wallpaper pin</StartButton>}>\n  Keep this wallpaper in the pinned filter.\n</StartTooltip>'}>
          <TooltipSample />
        </Example>
        <Example heading="Popover and menu" source="ui/overlays.tsx" used="Tool rails and the account menu"
          code="&lt;Popover.Positioner&gt;&lt;StartPopoverPopup&gt;…&lt;/StartPopoverPopup&gt;&lt;/Popover.Positioner&gt;">
          <div className={styles.inline}><PopoverExample /><MenuExample /></div>
        </Example>
        <Example heading="Dialog surface" source="ui/overlays.module.scss" used="Settings, widget manager and quick access"
          code="&lt;Dialog.Popup className={overlays.popup}&gt;…&lt;/Dialog.Popup&gt;">
          <DialogExample />
        </Example>
      </Section>
      <Section id="feedback" heading="Feedback">
        <Example heading="Toast" source="ui/toast.tsx" used="Quick access actions. Notifications expire without moving focus."
          code={'const toast = useStartToast()\ntoast("Shortcut pinned", "success")'}>
          <ToastSample />
        </Example>
        <Example heading="Copy button" source="ui/copy-button.tsx" used="Calculator, Random Tools, Unit Converter and Settings feedback."
          code={'<CopyButton value={result} label="Copy result" />'}>
          <CopySample />
        </Example>
        <Example heading="Inline notice" source="ui/feedback.tsx" used="Local wallpaper permissions and scan status"
          code={'<StartNotice>{status}</StartNotice>'}>
          <NoticeExample />
        </Example>
        <Example heading="Progress, spinner, skeleton and empty state" source="ui/feedback.tsx"
          used="Widget loading and wallpaper results. The determinate progress example runs here."
          code={'<StartProgress aria-label="Items loaded" value={2} max={5} />\n<StartSpinner />\n<StartSkeleton />\n<StartEmptyState>No saved items</StartEmptyState>'}>
          <LoadingSample />
        </Example>
      </Section>
      <Section id="navigation" heading="Navigation">
        <Example heading="Tabs" source="ui/tabs.tsx" used="Random Tools modes" code={'<StartTabsList label="Views" value={view} items={views} />'}>
          <TabsSample />
        </Example>
        <Example heading="Pagination" source="ui/pagination.tsx" used="Featured wallpapers, local wallpapers and the widget library"
          code={'<StartPagination variant="numbered" page={page} pages={total} onChange={setPage} />\n<StartPagination variant="compact" page={page} pages={total} onChange={setPage} />'}>
          <PaginationSample />
        </Example>
        <Example heading="Category chips" source="ui/category-chip.tsx" used="Start search categories"
          code={'<StartCategoryChip selected={active} onClick={choose}>Images</StartCategoryChip>'}>
          <ChipsSample />
        </Example>
      </Section>
      <Section id="compositions" heading="Compositions">
        <Example heading="Sortable list" source={[['Controls', 'ui/sortable-list.tsx'], ['Order', 'ui/sort-order.ts']]}
          used="Pinned shortcuts and added widgets. Move an item with its handle or buttons."
          code={'<SortableHandle drag={drag} move={move} label="Reorder widget" />\n<SortableMoves first={first} last={last} up="Move up" down="Move down" move={move} />'}>
          <SortableSample />
        </Example>
        <Example heading="Search box" source="search-box.tsx" used="Start workspace" code="<SearchBox />" wide>
          <SearchSample />
        </Example>
        <Example heading="Quick access" source="quick-access.tsx" used="Search area and shortcut manager" code="<QuickAccess />">
          <QuickAccessSample />
        </Example>
        <Example heading="Wallpaper card" source="wallpaper-card.tsx" used="Featured and local wallpaper lists"
          code={'<WallpaperCard name={name} media={image} selected={selected} pinned={pinned} previewLabel={previewLabel} pinLabel={pinLabel} onSelect={preview} onPin={pin} />'}>
          <WallpaperSample />
        </Example>
        <Example heading="Widget panel" source="side-rails.tsx" used="Start tool and widget rails"
          code={'<RailPanel id="calculator" label="Calculator" icon={icon} side="right" active={active} change={change}><Calculator /></RailPanel>'}>
          <WidgetSample />
        </Example>
      </Section>
      <section id="catalog" className={styles.section}>
        <h2>Component catalog</h2>
        <div className={styles.grid}>
          <div className={styles.card}>
            <h3>Available</h3>
            <ul>
              <li><a href="#foundation">Twelve palettes and four materials</a></li>
              <li><a href="#controls">Buttons, fields and native controls</a></li>
              <li><a href="#choices">Combobox, segmented control, radio, switch, checkbox and slider</a></li>
              <li><a href="#overlays">Context menu, keyboard shortcut, tooltip, popover, menu and dialog</a></li>
              <li><a href="#feedback">Toast, copy button, notice, progress, spinner, skeleton and empty state</a></li>
              <li><a href="#navigation">Tabs, pagination and category chips</a></li>
              <li><a href="#compositions">Sortable list, search, quick access, wallpaper cards and widget panels</a></li>
            </ul>
          </div>
          <div className={styles.card}>
            <h3>Planned</h3>
            <ul>
              <li><strong>Shortcut editor</strong> for configurable browser extension commands.</li>
              <li><strong>Submenu</strong> for contextual actions that need a second level.</li>
            </ul>
          </div>
        </div>
      </section>
    </main>
  </div>
}

function Section({ id, heading, children }: { id: string; heading: string; children: ReactNode }) {
  return <section id={id} className={styles.section}><h2>{heading}</h2><div className={styles.grid}>{children}</div></section>
}

function Example({ heading, source, used, code, children, wide }: {
  heading: string; source: string | [label: string, path: string][]; used: string; code: string; children: ReactNode; wide?: boolean
}) {
  const links = typeof source === 'string' ? [['Source', source]] : source
  return <article className={cx(styles.card, wide && styles.wide)}>
    <h3>{heading}</h3>
    <p>{used}</p>
    <div className={styles.stage}>{children}</div>
    <div className={styles.meta}>
      <span className={styles.sourceLinks}>{links.map(([label, path]) => <a key={path} href={repo + path} target="_blank" rel="noreferrer">{label} ↗</a>)}</span>
      <details><summary>Usage</summary><pre><code>{code}</code></pre></details>
    </div>
  </article>
}

function MaterialExample() {
  const { startMaterial } = useStartPreferences()
  const surface = useStartSurface('tool')
  const [pressed, setPressed] = useState(false)
  return <div className={styles.material} data-gallery-material={startMaterial}>
    <StartButton {...surface.props} className={cx(styles.materialAction, surface.className)} aria-label="Material sample"
      aria-pressed={pressed} onClick={() => setPressed(!pressed)}><CalculatorIcon size={22} />{materialLabels[startMaterial]}</StartButton>
    {surface.binding}
  </div>
}

function IconExample() {
  const [added, setAdded] = useState(false)
  return <div className={styles.inline}>
    <span className={styles.headerIcon}><StartIconButton tone="header" aria-label="Header action" className={styles.icon} aria-pressed={added} onClick={() => setAdded(!added)}><GearSixIcon size={20} /></StartIconButton></span>
    <StartIconButton aria-label={added ? 'Remove' : 'Add'} className={styles.icon} aria-pressed={added} onClick={() => setAdded(!added)}>{added ? <XIcon size={20} /> : <PlusIcon size={20} />}</StartIconButton>
    <StartIconButton aria-label="Add unavailable" className={styles.icon} disabled><PlusIcon size={20} /></StartIconButton>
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
    <Popover.Trigger render={<StartButton className={styles.action} />}>{label}</Popover.Trigger>
    <AnimatePresence>{open && <Popover.Portal keepMounted>
      <Popover.Positioner sideOffset={8} className={styles.positioner}>
        <StartPopoverPopup className={styles.popover}>
          <Popover.Title>Compact floating panel</Popover.Title>
          <Popover.Close render={<StartButton className={styles.action} />}>Done</Popover.Close>
        </StartPopoverPopup>
      </Popover.Positioner>
    </Popover.Portal>}</AnimatePresence>
  </Popover.Root>
}

function MenuExample() {
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState('')
  return <div className={styles.inline}><Menu.Root open={open} onOpenChange={setOpen} modal={false}>
    <Menu.Trigger render={<StartButton className={styles.action} />}>Open menu</Menu.Trigger>
    <AnimatePresence>{open && <Menu.Portal keepMounted><Menu.Positioner sideOffset={8} className={styles.positioner}>
      <StartMenuPopup>
        <StartMenuItem onClick={() => setChoice('Preferences selected')}>Preferences</StartMenuItem>
        <StartMenuItem disabled>Sign in</StartMenuItem>
      </StartMenuPopup>
    </Menu.Positioner></Menu.Portal>}</AnimatePresence>
  </Menu.Root>{choice && <StartNotice>{choice}</StartNotice>}</div>
}

function DialogExample() {
  const [open, setOpen] = useState(false)
  const transition = useStartMotion()
  const animation = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition }
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger render={<StartButton className={styles.action} />}>Open dialog</Dialog.Trigger>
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
