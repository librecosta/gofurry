import { useId, useLayoutEffect, useRef, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import type { Locale } from '../../i18n/preferences'
import { IconButton } from '../actions/Actions'
import { ActionRow } from '../actions/ActionRow'
import { Tooltip } from '../floating/Tooltip'
import { ScrollArea } from './ScrollArea'
import styles from './Inspector.module.scss'

export const inspectorWidths = { min: 280, initial: 320, max: 480 } as const

export type InspectorProps = {
  id: string
  title: string
  children: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  triggerRef?: RefObject<HTMLElement | null>
  width?: number
  minWidth?: number
  maxWidth?: number
  defaultWidth?: number
  onWidthChange?: (width: number) => void
  locale?: Locale
  bodyRef?: RefObject<HTMLDivElement | null>
  info?: ReactNode
  actions?: ReactNode
  footer?: ReactNode
}

type HandleProps = {
  controls: string
  width: number
  min: number
  max: number
  reset: number
  onChange: (width: number) => void
  zh: boolean
}

function ResizeHandle({ controls, width, min, max, reset, onChange, zh }: HandleProps) {
  const drag = useRef<{ id: number; x: number; width: number; scale: number } | null>(null)
  const handle = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const node = handle.current!
    return () => {
      const active = drag.current
      drag.current = null
      if (active && node.hasPointerCapture(active.id)) node.releasePointerCapture(active.id)
    }
  }, [])

  function resize(value: number) {
    const next = Math.min(max, Math.max(min, Math.round(value)))
    if (next !== width) onChange(next)
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (start?.id === e.pointerId) resize(start.width + (start.x - e.clientX) / start.scale)
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    delete e.currentTarget.dataset.dragging
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  return (
    <div
      ref={handle}
      className={styles.handle}
      role="separator"
      tabIndex={0}
      aria-controls={controls}
      aria-orientation="vertical"
      aria-label={zh ? '调整属性面板宽度' : 'Resize inspector'}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={width + (zh ? ' 像素' : ' pixels')}
      aria-description={
        zh
          ? '使用左右方向键调整，按住 Shift 加速，按 Enter 恢复默认宽度。'
          : 'Use Left or Right to resize, Shift for larger steps and Enter to reset.'
      }
      onKeyDown={e => {
        if (e.altKey || e.ctrlKey || e.metaKey) return
        const step = e.shiftKey ? 32 : 8
        switch (e.key) {
          case 'ArrowLeft':
            resize(width + step)
            break
          case 'ArrowRight':
            resize(width - step)
            break
          case 'Home':
            resize(min)
            break
          case 'End':
            resize(max)
            break
          case 'Enter':
            onChange(reset)
            break
          default:
            return
        }
        e.preventDefault()
      }}
      onDoubleClick={() => onChange(reset)}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0 || drag.current) return
        e.preventDefault()
        const node = e.currentTarget
        node.setPointerCapture(e.pointerId)
        // Measure once so that a CSS zoomed container still follows the pointer.
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          width,
          scale: node.getBoundingClientRect().width / node.offsetWidth,
        }
        node.dataset.dragging = ''
      }}
      onPointerMove={move}
      onPointerUp={e => {
        move(e)
        end(e)
      }}
      onPointerCancel={end}
      onLostPointerCapture={end}
    />
  )
}

function Panel({
  id,
  title,
  children,
  onOpenChange,
  triggerRef,
  locale,
  bodyRef,
  info,
  actions,
  footer,
  minWidth = inspectorWidths.min,
  maxWidth = inspectorWidths.max,
  defaultWidth = inspectorWidths.initial,
  width = defaultWidth,
  onWidthChange,
}: InspectorProps) {
  const zh = locale === 'zh'
  const heading = useId()
  const panel = useRef<HTMLElement>(null)
  const actual = Math.max(minWidth, Math.min(width, maxWidth))
  const close = zh ? '关闭属性面板' : 'Close inspector'
  useLayoutEffect(() => {
    const node = panel.current!
    return () => {
      if (node.contains(document.activeElement)) triggerRef?.current?.focus({ preventScroll: true })
    }
  }, [triggerRef])
  return (
    <aside
      ref={panel}
      id={id}
      aria-labelledby={heading}
      className={styles.panel}
      data-surface="shell"
      style={{ inlineSize: actual }}
    >
      {onWidthChange && maxWidth > minWidth && (
        <ResizeHandle
          controls={id}
          width={actual}
          min={minWidth}
          max={maxWidth}
          reset={defaultWidth}
          onChange={onWidthChange}
          zh={zh}
        />
      )}
      <header className={styles.header}>
        <h2 id={heading}>{title}</h2>
        {info && <span className={styles.info}>{info}</span>}
        {actions}
        <Tooltip label={close}>
          <IconButton size="sm" aria-label={close} onClick={() => onOpenChange(false)}>
            <XIcon />
          </IconButton>
        </Tooltip>
      </header>
      <ScrollArea ref={bodyRef} className={styles.scroll} label={zh ? title + '内容' : title + ' content'}>
        <div className={styles.body}>{children}</div>
      </ScrollArea>
      {footer && (
        <footer className={styles.footer}>
          <ActionRow>{footer}</ActionRow>
        </footer>
      )}
    </aside>
  )
}

export function Inspector(props: InspectorProps) {
  return props.open ? <Panel {...props} /> : null
}
