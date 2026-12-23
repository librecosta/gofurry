import { restoreFocus } from './desktop-input'
import { Component, lazy, Suspense, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { Popover } from '@base-ui/react/popover'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { useStartMotion } from './ui/motion'
import { useStartPreferences } from './preferences'
import { cx } from './styles/classes'
import controls from './ui/controls.module.scss'
import overlay from './ui/overlays.module.scss'
import { StartSpinner } from './ui/feedback'
import { useStartMessages } from './messages'
import { useWidgetMessages } from './widget-messages'
import type { Widget } from './widget-catalog'
import styles from './widget-bar.module.scss'

export function WidgetPanel({ item, tool, select, side }: {
  item: Widget; tool: number | null; select: (tool: number | null) => void; side: 'left' | 'right' | 'top'
}) {
  const m = useWidgetMessages()
  const { locale } = useStartPreferences()
  const current = tool === null ? undefined : item.tools?.[tool]
  const load = current?.load ?? item.load
  const [attempt, setAttempt] = useState(0)
  const Panel = useMemo(() => load && lazy<ComponentType>(load), [load, attempt])
  const popup = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const previous = useRef(tool)
  const [height, setHeight] = useState<number>()
  const timing = useStartMotion(0.22)
  const offset = timing.duration ? 7 : 0
  const closed = { opacity: 0, scale: timing.duration ? 0.96 : 1, y: side === 'top' ? offset : 0,
    x: side === 'top' ? 0 : side === 'right' ? -offset : offset }

  useLayoutEffect(() => {
    const node = body.current!
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    if (tool === previous.current) return
    const target = tool === null ? body.current?.querySelectorAll('button')[previous.current!] : back.current
    previous.current = tool
    target?.focus({ preventScroll: true })
    if (popup.current) popup.current.scrollTop = 0
  }, [tool])

  return <Popover.Popup ref={popup} className={cx(overlay.menu, styles.popup)} data-widget-panel={current?.id ?? item.id}
    initialFocus={type => type === 'keyboard' ? true : popup.current} finalFocus={type => restoreFocus(type === 'keyboard')}
    render={<motion.div initial={closed} animate={{ opacity: 1, scale: 1, x: 0, y: 0 }} exit={closed} transition={timing} />}>
    <div className={overlay.heading}>
      {current && <button type="button" ref={back} className={cx(controls.glass, overlay.close)} aria-label={m.back}
        onClick={() => select(null)}><ArrowLeftIcon size={17} /></button>}
      <Popover.Title className={styles.title}>{current ? m[current.id] : item.name[locale]}</Popover.Title>
      <Popover.Close className={cx(controls.glass, overlay.close)} aria-label={m.close}><XIcon size={17} /></Popover.Close>
    </div>
    <motion.div className={styles.body} initial={false} animate={{ height: height ?? 'auto' }} transition={timing}>
      <div ref={body}>
        <LoadBoundary key={(current?.id ?? item.id) + attempt} retry={() => setAttempt(value => value + 1)}>
          <Suspense fallback={<div role="status" className={styles.loading}><StartSpinner />{m.loading}</div>}>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={timing}>
              {Panel ? <Panel /> : item.tools?.map(({ id, Icon }, index) =>
                <button type="button" key={id} data-tool={id} onClick={() => select(index)} className={cx(overlay.menuItem, styles.tool)}>
                  <Icon size={21} aria-hidden="true" />{m[id]}<CaretRightIcon size={14} aria-hidden="true" />
                </button>)}
            </motion.div>
          </Suspense>
        </LoadBoundary>
      </div>
    </motion.div>
  </Popover.Popup>
}

class LoadBoundary extends Component<{ children: ReactNode; retry: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <LoadError retry={this.props.retry} /> : this.props.children }
}

function LoadError({ retry }: { retry: () => void }) {
  const m = useStartMessages()
  const { loadError, reload } = useWidgetMessages()
  return <div className={styles.loadError}>
    <p role="alert">{loadError}</p>
    <button type="button" className={cx(controls.glass, styles.reload)} onClick={retry}>{m.retry}</button>
    <button type="button" className={cx(controls.glass, styles.reload)} onClick={() => window.location.reload()}>{reload}</button>
  </div>
}
