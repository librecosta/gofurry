import { useId, useLayoutEffect, useRef, useState } from 'react'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import type { Locale } from '../../../i18n/preferences'
import { root, type FolderTree } from './folders'
import { galleryText } from './gallery-text'
import styles from './Folders.module.scss'

type Props = {
  tree: FolderTree
  locale: Locale
  value: string
  onChange: (id: string) => void
  allowed?: (id: string) => boolean
  disabled?: boolean
  label?: string
}

export function FolderPicker({ tree, locale, value, onChange, allowed, disabled, label }: Props) {
  const text = galleryText[locale]
  const [expanded, setExpanded] = useState(() => new Set([root, ...tree.ancestors(value).map(row => row.id)]))
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = list.current!
    const current = el.querySelector('[aria-pressed="true"]')
    if (current) {
      const offset = current.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom
      if (offset > 0) el.scrollTop += offset + 8
    }
  }, [])
  function toggle(key: string) {
    const next = new Set(expanded)
    if (!next.delete(key)) next.add(key)
    setExpanded(next)
  }
  function row(key: string, name: string, depth: number): React.ReactNode {
    const children = tree.children.get(key)
    const open = expanded.has(key)
    const selected = key === value
    const blocked = allowed && !allowed(key)
    return (
      <section key={key}>
        <div
          className={styles.row}
          style={{ paddingInlineStart: Math.min(depth * 14, 70) }}
          data-current={selected}
        >
          {children ? (
            <button
              type="button"
              aria-label={(open ? text.collapse : text.expand) + ' ' + name}
              disabled={disabled}
              aria-expanded={open}
              onClick={() => toggle(key)}
            >
              <CaretRightIcon />
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            disabled={disabled || blocked}
            title={name}
            aria-pressed={selected}
            onClick={() => onChange(key)}
          >
            <FolderIcon weight="duotone" />
            <bdi>{name}</bdi>
            {selected && <CheckIcon />}
          </button>
        </div>
        {open && children?.map(child => row(child.id, child.name, depth + 1))}
      </section>
    )
  }
  return (
    <section aria-labelledby={id} className={styles.picker}>
      <strong id={id}>{label ?? text.destination}</strong>
      <div
        ref={list}
        className={styles.tree}
        onKeyDown={event => {
          if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
          event.preventDefault()
          event.stopPropagation()
          const buttons = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'),
          )
          const index = buttons.indexOf(event.target as HTMLButtonElement)
          const to =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? buttons.length - 1
                : index + (event.key === 'ArrowUp' ? -1 : 1)
          buttons[to]?.focus()
        }}
      >
        {row(root, text.root, 0)}
      </div>
    </section>
  )
}
