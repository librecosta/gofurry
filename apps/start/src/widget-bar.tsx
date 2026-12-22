import { useQuickAccess } from './quick-access-data'
import { DesktopMenuOpen } from './desktop-input'
import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, motion, type MotionStyle } from 'motion/react'
import { Popover } from '@base-ui/react/popover'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { useStartPreferences } from './preferences'
import { cx } from './styles/classes'
import { useStartMotion } from './ui/motion'
import { useStartSurface } from './ui/start-material'
import { restingLength, useDockSize, useDockWave } from './dock-wave'
import { useWidgetDisclosure } from './widget-disclosure'
import { getWidget, type Widget } from './widget-catalog'
import { useWidgetMessages } from './widget-messages'
import { useWidgets } from './widget-state'
import { WidgetPanel } from './widget-panel'
import styles from './widget-bar.module.scss'

export function WidgetBar({ items }: { items?: readonly Widget[] }) {
  const { widgets, layout, floatingPosition, sidebarPosition, autoHide } = useWidgets()
  const entries = items ?? widgets.map(getWidget)
  if (layout === 'hidden' || !entries.length) return null
  const left = layout === 'sidebar' ? sidebarPosition === 'left' : floatingPosition === 'bottom-left'
  const side = layout === 'dock' ? 'top' : left ? 'right' : 'left'
  const smart = layout !== 'floating' && autoHide
  return <Bar key={[layout, side, smart, ...entries.map(item => item.id)].join('/')} items={entries} side={side} smart={smart} />
}

type Side = 'left' | 'right' | 'top'

function Bar({ items, side, smart }: { items: readonly Widget[]; side: Side; smart: boolean }) {
  const m = useWidgetMessages()
  const { layout, magnification, appearance } = useWidgets()
  const { theme, colorTheme } = useStartPreferences()
  const scope = { 'data-widget-theme': appearance === 'follow' ? theme : appearance, 'data-start-color-theme': colorTheme }
  const floating = layout === 'floating'
  const [panel, setActive] = useState<string | null>(null)
  const { launcher, openLauncher } = useQuickAccess()
  const active = launcher?.source === 'widget' ? 'quick-access' : panel
  const { root, toggle, expanded, setExpanded, interaction } = useWidgetDisclosure(smart, floating, !!active)
  const desktopMenu = useContext(DesktopMenuOpen)
  useEffect(() => {
    if (!desktopMenu) return
    setActive(null)
    if (smart || floating) setExpanded(false)
  }, [desktopMenu, smart, floating, setExpanded])
  const glass = useStartSurface('widget')
  const timing = useStartMotion(0.22)
  const magnify = magnification && timing.duration > 0
  const duration = timing.duration * 1000
  const wave = useDockWave(items.length, layout, expanded && magnify && !active, root,
    expanded && (smart || floating) ? duration : 0)

  function change(id: string, open: boolean, details: Popover.Root.ChangeEventDetails) {
    if ((floating || smart) && details.reason === 'outside-press' && !root.current?.contains(details.event.target as Node)) {
      setExpanded(false)
    }
    setActive(current => open ? id : current === id ? null : current)
  }

  return <div ref={root} {...scope} data-start-widgets={layout} data-still={!magnify || undefined}
    data-edge={side === 'top' ? 'bottom' : side === 'right' ? 'left' : 'right'}
    data-smart={smart || undefined} data-folded={!expanded || undefined}
    style={{ '--reveal-duration': duration + 'ms', '--stack-height': restingLength(items.length) + 'px' } as CSSProperties}
    className={styles.stage} role="group" aria-label={m.widgets}>
    <div className={styles.tray} {...interaction}>
      <div {...glass.props} aria-hidden="true" data-widget-plate className={cx(styles.plate, glass.className)} />
      {smart && <button type="button" className={styles.handle} ref={toggle}
        tabIndex={expanded ? -1 : 0} aria-label={m.expand} aria-expanded={expanded}
        onClick={() => setExpanded(true)} />}
      {floating && <button type="button" className={styles.toggle} ref={toggle} aria-label={expanded ? m.collapse : m.expand}
        aria-expanded={expanded} onClick={() => { setActive(null); setExpanded(!expanded) }}>
        <motion.span initial={false} animate={{ rotate: expanded && timing.duration ? 90 : 0 }} transition={timing}>
          {expanded ? <XIcon size={22} /> : <SquaresFourIcon size={24} />}
        </motion.span>
      </button>}
      <div className={styles.track} {...wave.events} inert={!expanded} aria-hidden={!expanded || undefined}>
        {items.map((item, index) => <WidgetButton key={item.id} item={item} index={index} count={items.length}
          scope={scope} side={side} active={active} launch={trigger => { setActive(null); openLauncher({ source: 'widget', trigger }) }} change={change} frame={wave.frame} expanded={expanded} />)}
      </div>
      {glass.binding}
    </div>
  </div>
}

function WidgetButton({ launch, item, index, count, side, active, change, frame, expanded, scope }: {
  item: Widget; index: number; count: number; side: Side; active: string | null; expanded: boolean
  launch: (trigger: HTMLButtonElement) => void
  frame: ReturnType<typeof useDockWave>['frame']
  scope: { 'data-widget-theme': string; 'data-start-color-theme': string }
  change: (id: string, open: boolean, details: Popover.Root.ChangeEventDetails) => void
}) {
  const { locale } = useStartPreferences()
  const { Icon, id, name } = item
  const open = id === active
  const [tool, setTool] = useState<number | null>(null)
  const size = useDockSize(frame, index)
  const anchor = useRef<HTMLSpanElement>(null)
  const delay = Math.min(24, 90 / count) * (expanded ? count - index - 1 : index)
  const slotStyle = { width: size, height: size, '--delay': delay + 'ms' } as MotionStyle
  const glyph = <>
    <span className={styles.glyph}><Icon aria-hidden="true" /></span>
    {!active && <span className={styles.tip} role="tooltip">{name[locale]}</span>}
  </>
  if ('launcher' in item) return <motion.div className={styles.slot} style={slotStyle}>
    <button type="button" data-widget-trigger={id} className={styles.trigger} aria-label={name[locale]} tabIndex={expanded ? 0 : -1}
      aria-haspopup="dialog" aria-expanded={open} onClick={event => launch(event.currentTarget)}>{glyph}</button>
  </motion.div>
  return <Popover.Root open={open} onOpenChange={(value, details) => {
    if (details.reason === 'escape-key' && tool !== null) {
      details.cancel()
      setTool(null)
      return
    }
    if (value) setTool(null)
    change(id, value, details)
  }}>
    {/* Keep the panel on the resting slot while the real hit target springs back. */}
    <span ref={anchor} aria-hidden="true" className={styles.anchor} style={{ '--index': index } as CSSProperties} />
    <motion.div className={styles.slot} style={slotStyle}>
      <Popover.Trigger data-widget-trigger={id} className={styles.trigger} aria-label={name[locale]} tabIndex={expanded ? 0 : -1}>
        {glyph}
      </Popover.Trigger>
    </motion.div>
    {(!active || open) && <AnimatePresence>{open && <Popover.Portal keepMounted {...scope}>
      <Popover.Positioner anchor={anchor} side={side} align="center" sideOffset={side === 'top' ? 24 : 20} collisionPadding={12}
        collisionAvoidance={{ side: 'none', align: 'shift', fallbackAxisSide: 'none' }} positionMethod="fixed" className={styles.positioner}>
        <WidgetPanel item={item} tool={tool} select={setTool} side={side} />
      </Popover.Positioner>
    </Popover.Portal>}</AnimatePresence>}
  </Popover.Root>
}
