import {
  useId,
  useImperativeHandle,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type PointerEvent,
} from 'react'
import type { Icon } from '@phosphor-icons/react'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { IconButton } from '../actions/Actions'
import { ScrollArea } from '../components/ScrollArea'
import { ContextMenu, Menu } from '../floating/Menu'
import { Tooltip, TooltipProvider } from '../floating/Tooltip'
import { useClippedLabel } from './useClippedLabel'
import { useTreeDrag, type TreeDrag } from './useTreeDrag'
import styles from './Tree.module.scss'

export type TreeNode = {
  id: string
  label: string
  href?: string
  count?: string
  icon?: Icon
  openIcon?: Icon
  disabled?: boolean
  /** Keep the node navigable. A string explains why activation is unavailable. */
  unselectable?: boolean | string
  children?: readonly TreeNode[]
}

type Actions = { label: string; children: ReactNode }

export type TreeHandle = { focus: (id?: string) => void }

export type TreeProps = {
  ref?: Ref<TreeHandle>
  selection?: boolean
  /** Use an enclosing scrollport, for example inside SidebarNavigation. */
  embedded?: boolean
  inlineEdit?: { id: string; content: ReactNode }
  onItemPointerDown?: (event: PointerEvent<HTMLDivElement>, id: string) => void
  inlineChild?: { parent: string; content: ReactNode }
  label: string
  items: readonly TreeNode[]
  current?: string
  onActivate: (id: string) => void
  expanded: ReadonlySet<string>
  onExpandedChange: (ids: Set<string>) => void
  onRename?: (id: string) => void
  actions?: (item: TreeNode) => Actions | undefined
  drag?: TreeDrag
  className?: string
}

type Entry = { item: TreeNode; parent?: Entry; level: number; children?: Entry[] }

function visibleItems(items: TreeProps['items'], expanded: TreeProps['expanded']) {
  const visible = new Map<string, Entry>()
  function visit(nodes: readonly TreeNode[], parent?: Entry): Entry[] {
    return nodes.map(item => {
      const entry: Entry = { item, parent, level: (parent?.level ?? 0) + 1 }
      if (!item.disabled) visible.set(item.id, entry)
      if (item.children?.length && expanded.has(item.id) && !item.disabled) {
        entry.children = visit(item.children, entry)
      }
      return entry
    })
  }
  const roots = visit(items)
  return { roots, visible }
}

export function Tree(props: TreeProps) {
  const { label, items, expanded, onExpandedChange, current, onActivate, onRename, className } = props
  const viewport = useRef<HTMLDivElement>(null)
  const rows = useRef(new Map<string, HTMLDivElement>())
  const focused = useRef<HTMLElement | null>(null)
  const [cursor, setCursor] = useState<Entry>()
  const { roots, visible } = useMemo(() => visibleItems(items, expanded), [items, expanded])
  // A controlled collapse can hide the focused item, even from a different view.
  let anchor = cursor
  while (anchor && !visible.has(anchor.item.id)) anchor = anchor.parent
  const resolved = anchor && visible.get(anchor.item.id)
  const stop =
    anchor?.item.id ?? (current !== undefined && visible.has(current) ? current : visible.keys().next().value)

  function reveal(id?: string, moveFocus = false) {
    if (id === undefined) return
    const row = rows.current.get(id)
    if (!row) return
    if (moveFocus) row.focus({ preventScroll: true })
    if (props.embedded) {
      row.scrollIntoView({ block: 'nearest' })
      return
    }
    const view = viewport.current!
    const bounds = view.getBoundingClientRect()
    const box = row.getBoundingClientRect()
    if (box.top < bounds.top) view.scrollTop += box.top - bounds.top
    else if (box.bottom > bounds.bottom) view.scrollTop += box.bottom - bounds.bottom
  }

  function focus(id?: string) {
    reveal(id, true)
  }
  useImperativeHandle(props.ref, () => ({ focus: id => focus(id ?? stop) }), [stop])
  const selected = props.selection && current !== undefined && visible.has(current) ? current : undefined
  useLayoutEffect(() => {
    reveal(selected)
  }, [selected])

  useLayoutEffect(() => {
    if (cursor !== resolved) setCursor(resolved)
    if (focused.current && !focused.current.isConnected) {
      focused.current = null
      if (document.activeElement === document.body) focus(stop)
    }
  })

  function toggle(id: string) {
    const next = new Set(expanded)
    if (!next.delete(id)) next.add(id)
    onExpandedChange(next)
  }
  const startDrag = useTreeDrag(viewport, props.drag, toggle)

  function navigate(event: KeyboardEvent<HTMLDivElement>, entry: Entry) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const { item, children, parent } = entry
    const ids = Array.from(visible.keys())
    const index = ids.indexOf(item.id)
    switch (event.key) {
      case 'ArrowDown':
        focus(ids[index + 1])
        break
      case 'ArrowUp':
        focus(ids[index - 1])
        break
      case 'Home':
        focus(ids[0])
        break
      case 'End':
        focus(ids[ids.length - 1])
        break
      case 'ArrowRight':
        if (children) focus(children.find(child => !child.item.disabled)?.item.id)
        else if (item.children?.length) toggle(item.id)
        break
      case 'ArrowLeft':
        if (children) toggle(item.id)
        else focus(parent?.item.id)
        break
      case 'Enter':
      case ' ':
        if (!event.repeat && !item.unselectable) onActivate(item.id)
        break
      case 'F2':
        if (!onRename) return
        if (!event.repeat) onRename(item.id)
        break
      default:
        return
    }
    event.preventDefault()
  }

  // Keep tree semantics and all keyboard targets available. Instantiate
  // expensive floating controls only near the scrollport in large trees.
  const defer = visible.size > 64 && typeof IntersectionObserver !== 'undefined'
  const [near, setNear] = useState(new Set<string>())
  useLayoutEffect(() => {
    if (!defer) return
    const observer = new IntersectionObserver(
      entries => {
        setNear(before => {
          const next = new Set(before)
          for (const e of entries) {
            const id = (e.target as HTMLElement).dataset.treeId!
            if (e.isIntersecting) next.add(id)
            else next.delete(id)
          }
          return next
        })
      },
      { rootMargin: '200px' },
    )
    for (const row of rows.current.values()) if (row.parentElement) observer.observe(row.parentElement)
    return () => observer.disconnect()
  }, [defer, visible])
  function renderItems(entries: Entry[], offset = 0): ReactNode {
    return entries.map((entry, index) => {
      const { item, children, level } = entry
      const id = item.id
      const inline = !item.disabled && props.inlineChild?.parent === id ? props.inlineChild : undefined
      return (
        <TreeItem
          key={id}
          item={item}
          editor={props.inlineEdit?.id === id ? props.inlineEdit.content : undefined}
          level={level}
          position={index + 1 + offset}
          total={entries.length + offset}
          current={current === id}
          selection={props.selection}
          tabbable={stop === id}
          deferred={defer && !!props.actions && !item.disabled}
          actions={
            item.disabled || (defer && stop !== id && !near.has(id)) ? undefined : props.actions?.(item)
          }
          ref={row => {
            if (!row) return
            rows.current.set(id, row)
            return () => {
              rows.current.delete(id)
            }
          }}
          onFocus={target => {
            focused.current = target
            setCursor(entry)
          }}
          onKeyDown={event => navigate(event, entry)}
          onActivate={() => onActivate(id)}
          onToggle={() => toggle(id)}
          onPointerDown={event => (props.onItemPointerDown ?? startDrag)(event, id)}
        >
          {inline || children ? (
            <>
              {inline && (
                <div
                  role="treeitem"
                  aria-level={level + 1}
                  aria-posinset={1}
                  aria-setsize={(children?.length ?? 0) + 1}
                  className={styles.inline}
                  style={{ '--depth': level } as CSSProperties}
                >
                  {inline.content}
                </div>
              )}
              {children && renderItems(children, inline ? 1 : 0)}
            </>
          ) : null}
        </TreeItem>
      )
    })
  }

  const content = (
    <div
      className={styles.items}
      role="none"
      onBlurCapture={event => {
        // A menu command can reparent its trigger before Base UI returns focus.
        if (event.relatedTarget && !event.relatedTarget.closest('[role=menu]')) focused.current = null
      }}
    >
      {renderItems(roots)}
    </div>
  )
  return (
    <TooltipProvider>
      {props.embedded ? (
        <div ref={viewport} role="tree" aria-label={label} className={className}>
          {content}
        </div>
      ) : (
        <ScrollArea
          as="tree"
          ref={viewport}
          label={label}
          className={[styles.tree, className].filter(Boolean).join(' ')}
        >
          {content}
        </ScrollArea>
      )}
    </TooltipProvider>
  )
}

export type TreeItemProps = {
  item: TreeNode
  editor?: ReactNode
  level: number
  position: number
  total: number
  current: boolean
  selection?: boolean
  tabbable: boolean
  deferred?: boolean
  actions?: Actions
  ref?: Ref<HTMLDivElement>
  onFocus: (target: HTMLElement) => void
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
  onActivate: () => void
  onToggle: () => void
  onPointerDown?: (event: PointerEvent<HTMLDivElement>) => void
  children?: ReactNode
}

export function TreeItem({
  item,
  editor,
  level,
  position,
  total,
  current,
  selection,
  tabbable,
  deferred,
  actions: commands,
  ref,
  onFocus,
  onKeyDown,
  onActivate,
  onToggle,
  onPointerDown,
  children,
}: TreeItemProps) {
  const group = useId()
  const action = useId()
  const actions = item.disabled ? undefined : commands
  const { label, id, disabled, unselectable } = item
  const reason = typeof unselectable === 'string' && !disabled ? unselectable : undefined
  const [caption, clipped] = useClippedLabel(label, disabled || !!editor)
  const open = !!children
  const branch = open || !!item.children?.length
  const Icon = open && item.openIcon ? item.openIcon : item.icon
  const Caret = open ? CaretDownIcon : CaretRightIcon
  const captionText = (
    <span ref={caption} className={styles.caption}>
      {item.href && !disabled && !unselectable ? (
        <a
          href={item.href}
          draggable={false}
          tabIndex={-1}
          aria-current={current ? 'page' : undefined}
          onClick={event => {
            if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) event.stopPropagation()
            else event.preventDefault()
          }}
        >
          {label}
        </a>
      ) : (
        label
      )}
    </span>
  )
  const content = (
    <div
      role="treeitem"
      className={styles.item}
      ref={ref}
      aria-label={label}
      aria-current={(!selection && current) || undefined}
      aria-selected={unselectable ? undefined : current}
      aria-description={reason ?? item.count}
      data-unselectable={!disabled && unselectable ? '' : undefined}
      aria-level={level}
      aria-posinset={position}
      aria-setsize={total}
      aria-disabled={disabled || undefined}
      aria-expanded={branch ? open : undefined}
      // Sibling controls stay outside the click target but belong to this node in the accessibility tree.
      aria-owns={[actions && action, open && group].filter(Boolean).join(' ') || undefined}
      tabIndex={tabbable ? 0 : -1}
      onKeyDown={disabled ? undefined : onKeyDown}
      onClick={event => {
        if (disabled || event.detail > 1) return
        if ((event.target as Element).closest('[data-disclosure]')) onToggle()
        else if (!unselectable) onActivate()
      }}
      onDoubleClick={event => {
        if (branch && !disabled && !(event.target as Element).closest('[data-disclosure]')) onToggle()
      }}
      onPointerDown={event => {
        if (disabled) {
          event.preventDefault()
          return
        }
        if (!(event.target as Element).closest('[data-disclosure]')) onPointerDown?.(event)
      }}
    >
      <span className={styles.caret} data-disclosure={branch || undefined} aria-hidden="true">
        {branch && <Caret />}
      </span>
      {Icon && <Icon className={styles.icon} aria-hidden="true" />}
      {reason ? (
        captionText
      ) : (
        <Tooltip label={label} side="right" disabled={!clipped}>
          {captionText}
        </Tooltip>
      )}
      {item.count && (
        <span className={styles.count} aria-hidden="true">
          {item.count}
        </span>
      )}
      {selection && (
        <span className={styles.check} aria-hidden="true">
          {current && <CheckIcon weight="bold" />}
        </span>
      )}
    </div>
  )

  return (
    <div role="none" className={styles.branch} style={{ '--depth': level - 1 } as CSSProperties}>
      <div
        role="none"
        className={styles.row}
        data-tree-id={id}
        onFocus={event => {
          if (event.currentTarget.contains(event.target)) onFocus(event.target)
        }}
      >
        {editor ? (
          <div role="treeitem" aria-label={label} aria-level={level} className={styles.editor}>
            {editor}
          </div>
        ) : actions ? (
          <>
            <ContextMenu label={actions.label} trigger={content}>
              {actions.children}
            </ContextMenu>
            <Menu
              align="end"
              label={actions.label}
              trigger={
                <IconButton
                  size="xs"
                  className={styles.action}
                  id={action}
                  aria-label={actions.label}
                  tabIndex={tabbable ? 0 : -1}
                >
                  <DotsThreeIcon />
                </IconButton>
              }
            >
              {actions.children}
            </Menu>
          </>
        ) : deferred ? (
          <>
            <ContextMenu label={label} trigger={content}>
              {null}
            </ContextMenu>
          </>
        ) : reason ? (
          <Tooltip label={clipped ? label + ' · ' + reason : reason} side="right">
            {content}
          </Tooltip>
        ) : (
          content
        )}
      </div>
      {open && (
        <div role="group" id={group}>
          {children}
        </div>
      )}
    </div>
  )
}
