import { Tabs as Base } from '@base-ui/react/tabs'
import { useRef, type ReactElement, type ReactNode, type Ref } from 'react'
import { TabStrip, type StripProps } from './TabStrip'
import { follow, type Destination, type Navigate } from './links'
import styles from './Tabs.module.scss'

type Item = { label: string; icon?: ReactElement; count?: number; disabled?: boolean }
type Common = StripProps & { label: string; className?: string }

export type TabItem = Item & { value: string; panel: ReactNode }
export type TabsProps = Common & {
  items: readonly TabItem[]
  value?: string | null
  defaultValue?: string
  onValueChange?: (value: string | null) => void
  activateOnFocus?: boolean
  keepMounted?: boolean
  ref?: Ref<HTMLDivElement>
}

export type NavTabItem = Item & Destination & { href: string }
export type NavTabsProps = Common & {
  items: readonly NavTabItem[]
  current?: string
  onNavigate?: Navigate
  ref?: Ref<HTMLElement>
}

function Caption({ item }: { item: Item }) {
  return (
    <span className={styles.caption}>
      {item.icon && (
        <span className={styles.icon} aria-hidden="true">
          {item.icon}
        </span>
      )}
      {item.label}
      {item.count !== undefined && <span className={styles.count}>{item.count}</span>}
    </span>
  )
}

function Indicator() {
  return <span data-indicator="" hidden aria-hidden="true" className={styles.indicator} />
}

export function Tabs({
  label,
  items,
  className,
  value,
  defaultValue,
  onValueChange,
  activateOnFocus = true,
  keepMounted,
  ref,
  ...strip
}: TabsProps) {
  const initial = useRef(defaultValue ?? items.find(item => !item.disabled)?.value)
  return (
    <Base.Root
      ref={ref}
      className={[styles.root, className].filter(Boolean).join(' ')}
      value={value}
      defaultValue={initial.current}
      onValueChange={(next, details) => {
        if (details.reason !== 'initial') onValueChange?.(next)
      }}
    >
      <TabStrip {...strip}>
        <Base.List className={styles.track} aria-label={label} activateOnFocus={activateOnFocus}>
          {items.map(item => (
            <Base.Tab className={styles.item} key={item.value} value={item.value} disabled={item.disabled}>
              <Caption item={item} />
            </Base.Tab>
          ))}
          <Indicator />
        </Base.List>
      </TabStrip>
      {items.map(item => (
        <Base.Panel key={item.value} className={styles.panel} value={item.value} keepMounted={keepMounted}>
          {item.panel}
        </Base.Panel>
      ))}
    </Base.Root>
  )
}

export function NavTabs({ label, items, current, onNavigate, ref, className, ...strip }: NavTabsProps) {
  return (
    <nav ref={ref} aria-label={label} className={[styles.root, className].filter(Boolean).join(' ')}>
      <TabStrip {...strip}>
        <div className={styles.track}>
          {items.map(item => (
            <a
              key={item.id}
              className={styles.item}
              href={item.disabled ? undefined : item.href}
              target={item.target}
              download={item.download}
              aria-current={current === item.id ? 'page' : undefined}
              aria-disabled={item.disabled || undefined}
              onClick={item.disabled ? undefined : e => follow(e, item.id, onNavigate)}
            >
              <Caption item={item} />
            </a>
          ))}
          <Indicator />
        </div>
      </TabStrip>
    </nav>
  )
}
