import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
  type Ref,
  type TransitionEvent,
} from 'react'
import type { Icon } from '@phosphor-icons/react'
import { SidebarSimpleIcon } from '@phosphor-icons/react/dist/csr/SidebarSimple'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { IconButton } from '../actions/Actions'
import { Divider } from '../components/Layout'
import { ScrollArea } from '../components/ScrollArea'
import { Tooltip, TooltipProvider } from '../floating/Tooltip'
import styles from './SidebarNavigation.module.scss'

const Collapsed = createContext(false)
type Link = Pick<ComponentPropsWithRef<'a'>, 'ref' | 'target' | 'download' | 'onClick'> & {
  href: string
  current?: boolean
}
type Action = Pick<ComponentPropsWithRef<'button'>, 'ref' | 'onClick' | 'aria-controls' | 'aria-expanded'> & {
  href?: never
  active?: boolean
}

export type NavItemProps = {
  label: string
  icon: Icon
  count?: number
  disabled?: boolean
} & (Link | Action)

export function NavItem({ label, icon: Icon, count, disabled, ...item }: NavItemProps) {
  const collapsed = useContext(Collapsed)
  const countId = useId()
  const caption = useRef<HTMLSpanElement>(null)
  const [clipped, setClipped] = useState(false)
  useLayoutEffect(() => {
    const node = caption.current
    if (!node || disabled) return
    const measure = () => setClipped(node.scrollWidth > node.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [label, collapsed, disabled])

  const active = item.href !== undefined ? item.current : item.active
  const content = (
    <>
      <Icon aria-hidden="true" weight={active ? 'duotone' : 'regular'} />
      {!collapsed && (
        <span className={styles.caption} ref={caption}>
          {label}
        </span>
      )}
      {!collapsed && count !== undefined && (
        <span className={styles.count} id={countId}>
          {count}
        </span>
      )}
    </>
  )
  const shared = {
    className: styles.item,
    'aria-label': label,
    'aria-describedby': !collapsed && count !== undefined ? countId : undefined,
    'data-active': active || undefined,
  }
  return (
    <Tooltip label={label} side="right" disabled={disabled || (!collapsed && !clipped)}>
      {item.href !== undefined ? (
        <a
          {...shared}
          ref={item.ref}
          href={disabled ? undefined : item.href}
          target={item.target}
          download={item.download}
          role={disabled ? 'link' : undefined}
          aria-disabled={disabled || undefined}
          aria-current={item.current ? 'page' : undefined}
          onClick={disabled ? undefined : item.onClick}
        >
          {content}
        </a>
      ) : (
        <button
          {...shared}
          type="button"
          disabled={disabled}
          ref={item.ref}
          aria-expanded={item['aria-expanded']}
          aria-controls={item['aria-controls']}
          onClick={item.onClick}
        >
          {content}
        </button>
      )}
    </Tooltip>
  )
}

export function NavGroup({ title, children }: { title?: string; children: ReactNode }) {
  const collapsed = useContext(Collapsed)
  const id = useId()
  return (
    <div
      className={styles.group}
      role={title ? 'group' : undefined}
      aria-labelledby={title && !collapsed ? id : undefined}
      aria-label={collapsed ? title : undefined}
    >
      {title && !collapsed && (
        <div className={styles.heading} id={id}>
          {title}
        </div>
      )}
      {children}
    </div>
  )
}

export function NavSeparator() {
  return (
    <div className={styles.separator}>
      <Divider subtle decorative />
    </div>
  )
}

export type NavSectionHeaderProps = {
  title: string
  action?: ReactNode
  disclosure?: { expanded: boolean; controls: string; onChange: (expanded: boolean) => void }
}

export function NavSectionHeader({ title, action, disclosure }: NavSectionHeaderProps) {
  if (useContext(Collapsed)) return null
  return (
    <div className={styles.heading}>
      {disclosure && (
        <IconButton
          size="xs"
          aria-label={title}
          aria-expanded={disclosure.expanded}
          aria-controls={disclosure.controls}
          onClick={() => disclosure.onChange(!disclosure.expanded)}
        >
          {disclosure.expanded ? <CaretDownIcon /> : <CaretRightIcon />}
        </IconButton>
      )}
      <span className={styles.caption}>{title}</span>
      {action}
    </div>
  )
}

type ToggleLabels = { expand: string; collapse: string }
export type SidebarToggleProps = {
  collapsed: boolean
  onCollapsedChange: (collapsed: boolean) => void
  controls: string
  labels?: ToggleLabels
  ref?: Ref<HTMLButtonElement>
}

export function SidebarToggle({ collapsed, onCollapsedChange, labels, controls, ref }: SidebarToggleProps) {
  const label = collapsed ? (labels?.expand ?? 'Expand sidebar') : (labels?.collapse ?? 'Collapse sidebar')
  return (
    <Tooltip label={label} side="right">
      <IconButton
        size="lg"
        ref={ref}
        aria-label={label}
        aria-expanded={!collapsed}
        aria-controls={controls}
        onClick={() => onCollapsedChange(!collapsed)}
      >
        <SidebarSimpleIcon weight={collapsed ? 'regular' : 'duotone'} />
      </IconButton>
    </Tooltip>
  )
}

export type SidebarNavigationProps = {
  label: string
  children: ReactNode
  collapsed?: boolean
  onCollapsedChange?: (collapsed: boolean) => void
  toggleLabels?: ToggleLabels
  className?: string
}

// Clip a full text column during expansion so labels never squeeze past the icons.
function trackWidth(event: TransitionEvent<HTMLDivElement>) {
  if (event.target !== event.currentTarget) return
  event.currentTarget.toggleAttribute('data-resizing', event.type === 'transitionrun')
}

export function SidebarNavigation({
  label,
  children,
  collapsed = false,
  onCollapsedChange,
  toggleLabels,
  className,
}: SidebarNavigationProps) {
  const id = useId()
  const viewport = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const offset = useRef(0)
  const focused = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    const view = viewport.current!
    view.scrollTop = collapsed ? 0 : offset.current
    // Keep a surviving keyboard target in view on an external layout change.
    const target =
      focused.current === document.activeElement && view.contains(focused.current)
        ? focused.current
        : collapsed
          ? view.querySelector<HTMLElement>('[data-active]')
          : null
    if (target) {
      const bounds = view.getBoundingClientRect()
      const item = target.getBoundingClientRect()
      if (item.top < bounds.top) view.scrollTop += item.top - bounds.top
      else if (item.bottom > bounds.bottom) view.scrollTop += item.bottom - bounds.bottom
    }
    // A caller may replace an entire section with a single rail action.
    if (focused.current && !focused.current.isConnected && document.activeElement === document.body) {
      toggle.current?.focus({ preventScroll: true })
    }
    if (collapsed) return
    function remember() {
      offset.current = view.scrollTop
    }
    view.addEventListener('scroll', remember)
    return () => view.removeEventListener('scroll', remember)
  }, [collapsed])

  return (
    <Collapsed.Provider value={collapsed}>
      <TooltipProvider>
        <div
          data-collapsed={collapsed}
          onTransitionRun={trackWidth}
          onTransitionCancel={trackWidth}
          onTransitionEnd={trackWidth}
          data-surface={onCollapsedChange ? 'shell' : undefined}
          className={[styles.sidebar, className].filter(Boolean).join(' ')}
          onFocusCapture={event => {
            focused.current = event.target
          }}
          onBlurCapture={event => {
            if (event.relatedTarget) focused.current = null
          }}
        >
          <ScrollArea as="nav" className={styles.scroll} label={label} ref={viewport}>
            <div className={styles.body} id={id}>
              {children}
            </div>
          </ScrollArea>
          {onCollapsedChange && (
            <div className={styles.footer}>
              <SidebarToggle
                ref={toggle}
                controls={id}
                labels={toggleLabels}
                collapsed={collapsed}
                onCollapsedChange={onCollapsedChange}
              />
            </div>
          )}
        </div>
      </TooltipProvider>
    </Collapsed.Provider>
  )
}
