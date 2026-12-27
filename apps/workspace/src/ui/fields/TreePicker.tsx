import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Tree, type TreeHandle, type TreeNode, type TreeProps } from '../navigation/Tree'
import { SearchField } from './SearchField'
import styles from './TreePicker.module.scss'

export type TreePickerProps = {
  label: string
  items: readonly TreeNode[]
  value: string | null
  onValueChange: (value: string) => void
  defaultExpanded?: readonly string[]
  disabled?: boolean
  searchLabel?: string
  clearLabel?: string
  emptyLabel: string
  inlineChild?: TreeProps['inlineChild']
  className?: string
}

export function treePath(items: readonly TreeNode[], id: string | null): TreeNode[] {
  if (id === null) return []
  for (const item of items) {
    if (item.id === id) return [item]
    if (!item.children?.length) continue
    const path = treePath(item.children, id)
    if (path.length) return [item, ...path]
  }
  return []
}

function filterTree(items: readonly TreeNode[], query: string, branches: Set<string>): TreeNode[] {
  const result: TreeNode[] = []
  for (const item of items) {
    const children = filterTree(item.children ?? [], query, branches)
    if (children.length) branches.add(item.id)
    if (children.length || item.label.toLowerCase().includes(query)) result.push({ ...item, children })
  }
  return result
}

export function TreePicker({
  label,
  items,
  value,
  onValueChange,
  defaultExpanded,
  disabled,
  searchLabel,
  clearLabel,
  emptyLabel,
  inlineChild,
  className,
}: TreePickerProps) {
  const tree = useRef<TreeHandle>(null)
  const [query, setQuery] = useState('')
  const [expanded, expand] = useState(() => new Set(defaultExpanded))
  const [searchExpansion, setSearchExpansion] = useState<Set<string>>()
  const editing = inlineChild?.parent
  const term = editing === undefined ? query.trim().toLowerCase() : ''
  const results = useMemo(() => {
    const branches = new Set<string>()
    return { items: term ? filterTree(items, term, branches) : items, branches }
  }, [items, term])

  // Open a new value's path once. Filtering owns a separate expansion set.
  const previous = useRef<{ value: string | null; editing?: string }>(null)
  useLayoutEffect(() => {
    const last = previous.current
    if (last && last.value === value && last.editing === editing) return
    previous.current = { value, editing }
    if (editing !== undefined) setQuery('')
    const path = treePath(items, editing ?? value)
    if (editing === undefined) path.pop()
    if (!term && path.some(node => !expanded.has(node.id))) {
      expand(new Set([...expanded, ...path.map(node => node.id)]))
    }
    if (last?.editing !== undefined && editing === undefined) tree.current?.focus(value ?? last.editing)
  }, [items, editing, value, term, expanded])

  function toggle(ids: Set<string>) {
    if (term) setSearchExpansion(ids)
    else if (editing === undefined || treePath(items, editing).every(node => ids.has(node.id))) expand(ids)
  }

  return (
    <div
      className={[styles.picker, className].filter(Boolean).join(' ')}
      data-disabled={disabled || undefined}
    >
      {searchLabel && (
        <SearchField
          label={searchLabel}
          hideLabel
          placeholder={searchLabel}
          clearLabel={clearLabel}
          value={editing === undefined ? query : ''}
          disabled={disabled}
          readOnly={editing !== undefined}
          onValueChange={next => {
            setQuery(next)
            setSearchExpansion(undefined)
          }}
          onKeyDown={event => {
            if (event.key === 'ArrowDown' && results.items.length) {
              event.preventDefault()
              tree.current?.focus()
            }
          }}
        />
      )}
      <div className={styles.viewport} inert={disabled} aria-disabled={disabled}>
        {results.items.length ? (
          <Tree
            ref={tree}
            selection
            label={label}
            items={results.items}
            current={value ?? undefined}
            onActivate={onValueChange}
            expanded={term ? (searchExpansion ?? results.branches) : expanded}
            onExpandedChange={toggle}
            inlineChild={inlineChild}
          />
        ) : (
          <div className={styles.empty} role="status">
            {emptyLabel}
          </div>
        )}
      </div>
    </div>
  )
}
