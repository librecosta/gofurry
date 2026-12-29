import { useLayoutEffect, useRef, useState, type Ref } from 'react'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { IconButton } from '../actions/Actions'
import { Menu, MenuItem, MenuLinkItem } from '../floating/Menu'
import { follow, type Destination, type Navigate } from './links'
import styles from './Breadcrumb.module.scss'

export type BreadcrumbItem = Destination
export type BreadcrumbProps = {
  label: string
  items: readonly BreadcrumbItem[]
  current?: string
  /** The current resource already has a heading outside the path. */
  ancestorsOnly?: boolean
  overflowLabel?: string
  onNavigate?: Navigate
  className?: string
  ref?: Ref<HTMLElement>
}

// Hide one continuous range. Reserve a readable end of the path before
// spending the remaining space on the root and the nearest ancestors.
function collapse(width: number, sizes: number[], separator: number, more: number) {
  const last = sizes.length - 1
  if (last < 2) return { start: 0, end: 0 }
  const current = Math.min(sizes[last], Math.max(96, width / 2))
  const parents = sizes.slice(0, last).map(size => size + separator)
  if (current + parents.reduce((sum, size) => sum + size, 0) <= width) return { start: 0, end: 0 }

  let room = width - current - separator - more
  const start = parents[0] <= room ? 1 : 0
  if (start) room -= parents[0]
  let end = last
  while (end > start + 1 && parents[end - 1] <= room) {
    room -= parents[--end]
  }
  return { start, end }
}

function PathNode({
  item,
  current,
  onNavigate,
}: {
  item: Destination
  current: boolean
  onNavigate?: Navigate
}) {
  const content = (
    <>
      {item.icon && (
        <span className={styles.icon} aria-hidden="true">
          {item.icon}
        </span>
      )}
      <span className={styles.name}>{item.label}</span>
    </>
  )
  if (current)
    return (
      <span aria-current="page" className={styles.node}>
        {content}
      </span>
    )
  if (item.href)
    return (
      <a
        href={item.href}
        data-breadcrumb-id={item.id}
        download={item.download}
        target={item.target}
        className={styles.node}
        onClick={e => follow(e, item.id, onNavigate)}
      >
        {content}
      </a>
    )
  if (onNavigate)
    return (
      <button type="button" className={styles.node} onClick={() => onNavigate(item.id, '')}>
        {content}
      </button>
    )
  return <span className={styles.node}>{content}</span>
}

export function Breadcrumb({
  label,
  items,
  current,
  ancestorsOnly = false,
  overflowLabel = 'Show ancestors',
  onNavigate,
  className,
  ref,
}: BreadcrumbProps) {
  const index = current === undefined ? -1 : items.findIndex(item => item.id === current)
  const path = index < 0 ? items : items.slice(0, index + 1)
  const [range, setRange] = useState({ start: 0, end: 0 })
  const ruler = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const row = ruler.current!
    function measure() {
      const [separator, more, ...sizes] = Array.from(row.children, el => el.getBoundingClientRect().width)
      const next = collapse(row.getBoundingClientRect().width, sizes, separator, more)
      setRange(prev => (prev.start === next.start && prev.end === next.end ? prev : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    for (const node of row.children) observer.observe(node)
    return () => observer.disconnect()
  }, [path.length])

  const { start, end } = range
  const hidden = path.slice(start, end)
  return (
    <nav ref={ref} aria-label={label} className={[styles.path, className].filter(Boolean).join(' ')}>
      {/* Intrinsic labels only. No links, SVG IDs or focus targets in the ruler. */}
      <div className={styles.ruler} aria-hidden="true" inert ref={ruler}>
        <span className={styles.separator} />
        <span className={styles.more} />
        {path.map((item, i) => (
          <span
            className={styles.node}
            key={i}
            data-current={(!ancestorsOnly && i === path.length - 1) || undefined}
          >
            {item.icon && <span className={styles.icon} />}
            {item.label}
          </span>
        ))}
      </div>
      <ol>
        {path.map((item, i) => {
          if (i > start && i < end) return null
          const menu = i === start && hidden.length > 0
          return (
            <li key={menu ? 'overflow' : 'item-' + item.id}>
              {i > 0 && <CaretRightIcon className={styles.separator} aria-hidden="true" />}
              {menu ? (
                <Menu
                  label={overflowLabel}
                  trigger={
                    <IconButton size="sm" className={styles.more} aria-label={overflowLabel}>
                      <DotsThreeIcon />
                    </IconButton>
                  }
                >
                  {hidden.map(ancestor =>
                    ancestor.href ? (
                      <MenuLinkItem
                        key={ancestor.id}
                        href={ancestor.href}
                        target={ancestor.target}
                        download={ancestor.download}
                        label={ancestor.label}
                        onClick={e => follow(e, ancestor.id, onNavigate)}
                      />
                    ) : (
                      <MenuItem
                        key={ancestor.id}
                        label={ancestor.label}
                        disabled={!onNavigate}
                        onClick={() => onNavigate?.(ancestor.id, '')}
                      />
                    ),
                  )}
                </Menu>
              ) : (
                <PathNode
                  item={item}
                  current={!ancestorsOnly && i === path.length - 1}
                  onNavigate={onNavigate}
                />
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
