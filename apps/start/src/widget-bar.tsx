import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Popover } from '@base-ui/react/popover'
import { Tooltip } from '@base-ui/react/tooltip'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { useStartPreferences } from './preferences'
import { cx } from './styles/classes'
import { useStartMotion } from './ui/motion'
import { StartTooltip } from './ui/overlays'
import { useStartSurface } from './ui/start-material'
import { useDockIcon, useDockWave } from './dock-wave'
import { getWidget, type Widget } from './widget-catalog'
import { useWidgetMessages } from './widget-messages'
import { useWidgets } from './widget-state'
import { WidgetPanel } from './widget-panel'
import styles from './widget-bar.module.scss'

export function WidgetBar({ items }: { items?: readonly Widget[] }) {
  const { widgets, layout, floatingPosition, sidebarPosition } = useWidgets()
  const entries = items ?? widgets.map(getWidget)
  if (layout === 'hidden' || !entries.length) return null
  const left = layout === 'sidebar' ? sidebarPosition === 'left' : floatingPosition === 'bottom-left'
  const side = layout === 'dock' ? 'top' : left ? 'right' : 'left'
  return <Bar key={layout + side + entries.map(item => item.id).join('/')} items={entries} side={side} />
}

type Side = 'left' | 'right' | 'top'

function Bar({ items, side }: { items: readonly Widget[]; side: Side }) {
  const m = useWidgetMessages()
  const { layout, autoHide, magnification } = useWidgets()
  const { quickAccess } = useStartPreferences()
  const floating = layout === 'floating'
  const [active, setActive] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const glass = useStartSurface('widget')
  const timing = useStartMotion(0.2)
  const magnify = layout === 'dock' && magnification && timing.duration > 0
  const wave = useDockWave(items.length, magnify && !active, root)

  useEffect(() => {
    if (!expanded || active) return
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setExpanded(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      // The restored trigger can have a keyboard tooltip that also handles Escape.
      event.preventDefault()
      setExpanded(false)
      toggle.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape, true)
    }
  }, [expanded, active])

  function change(id: string, open: boolean, details: Popover.Root.ChangeEventDetails) {
    if (expanded && details.reason === 'outside-press' && !root.current?.contains(details.event.target as Node)) setExpanded(false)
    setActive(current => open ? id : current === id ? null : current)
  }

  return <div ref={root} data-start-widgets={layout} data-still={!magnify || undefined}
    data-quick={quickAccess || undefined} data-edge={side === 'top' ? 'bottom' : side === 'right' ? 'left' : 'right'}
    style={{ '--stack-height': items.length * 54 + 10 + 'px' } as React.CSSProperties}
    className={styles.stage} role="group" aria-label={m.widgets}>
    <div data-auto-hide={!floating && autoHide || undefined} data-open={!!active || undefined} className={styles.position}
      onFocusCapture={event => event.currentTarget.toggleAttribute('data-key-focus', event.target.matches(':focus-visible'))}
      onBlurCapture={event => event.currentTarget.removeAttribute('data-key-focus')}>
      {floating && <button type="button" className={styles.toggle} ref={toggle} aria-label={expanded ? m.collapse : m.expand}
        aria-expanded={expanded} onClick={() => { setActive(null); setExpanded(!expanded) }}>
        <span {...glass.props} aria-hidden="true" className={cx(styles.plate, glass.className)} />
        <motion.span initial={false} animate={{ rotate: expanded && timing.duration ? 90 : 0 }} transition={timing}>
          {expanded ? <XIcon size={23} /> : <SquaresFourIcon size={25} />}
        </motion.span>
      </button>}
      <Tooltip.Provider delay={290} closeDelay={0}>
        <AnimatePresence initial={false}>{(!floating || expanded) && <div className={styles.tray} key="tray">
          {!floating && <motion.div {...glass.props} aria-hidden="true" className={cx(styles.plate, glass.className)} style={{ scaleX: wave.scaleX }} />}
          <div {...wave.events} className={styles.track}>
            {items.map((item, index) => {
              const button = <WidgetButton item={item} index={index} side={side} active={active}
                change={change} magnify={magnify} frame={wave.frame} />
              if (!floating) return <div key={item.id} className={styles.slot}>{button}</div>
              const delay = timing.duration ? Math.min(0.03, 0.18 / items.length) : 0
              const folded = { opacity: 0, y: timing.duration ? 26 : 0, scale: timing.duration ? 0.68 : 1 }
              return <motion.div key={item.id} className={styles.slot} initial={folded}
                animate={{ opacity: 1, y: 0, scale: 1, transition: { ...timing, delay: delay * (items.length - index - 1) } }}
                exit={{ ...folded, pointerEvents: 'none', transition: { ...timing, delay: delay * index } }}>{button}</motion.div>
            })}
          </div>
        </div>}</AnimatePresence>
      </Tooltip.Provider>
      {glass.binding}
    </div>
  </div>
}

function WidgetButton({ item, index, side, active, change, frame, magnify }: {
  item: Widget; index: number; side: Side; active: string | null; magnify: boolean
  frame: ReturnType<typeof useDockWave>['frame']
  change: (id: string, open: boolean, details: Popover.Root.ChangeEventDetails) => void
}) {
  const { locale } = useStartPreferences()
  const { layout } = useWidgets()
  const { Icon, id, name } = item
  const open = id === active
  const [tool, setTool] = useState<number | null>(null)
  const glass = useStartSurface('widget', layout === 'floating')
  const icon = useDockIcon(frame, index)
  return <Popover.Root open={open} onOpenChange={(value, details) => {
    if (details.reason === 'escape-key' && tool !== null) {
      details.cancel()
      setTool(null)
      return
    }
    if (value) setTool(null)
    change(id, value, details)
  }}>
    <StartTooltip side={side} disabled={!!active} sideOffset={magnify ? 16 : 9} trigger={
      <Popover.Trigger data-widget-trigger={id} className={styles.trigger} aria-label={name[locale]}>
        {layout === 'floating' && <span {...glass.props} aria-hidden="true" className={cx(styles.plate, glass.className)} />}
        <motion.span className={styles.glyph} style={icon}><Icon size={28} aria-hidden="true" /></motion.span>
      </Popover.Trigger>
    }>{name[locale]}</StartTooltip>
    {glass.binding}
    {(!active || open) && <AnimatePresence>{open && <Popover.Portal keepMounted>
      <Popover.Positioner side={side} align="center" sideOffset={side === 'top' ? 18 : 12} collisionPadding={12}
        collisionAvoidance={{ side: 'none', align: 'shift', fallbackAxisSide: 'none' }} positionMethod="fixed" className={styles.positioner}>
        <WidgetPanel item={item} tool={tool} select={setTool} side={side} />
      </Popover.Positioner>
    </Popover.Portal>}</AnimatePresence>}
  </Popover.Root>
}
