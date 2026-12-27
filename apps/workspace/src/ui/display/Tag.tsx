import { Button as BaseButton } from '@base-ui/react/button'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { useLayoutEffect, useRef } from 'react'
import type { Locale } from '../../i18n/preferences'
import chip from '../choices/FilterChip.module.scss'
import { ScrollArea } from '../components/ScrollArea'
import { Popover } from '../floating/Popover'
import { Tooltip } from '../floating/Tooltip'
import { useClippedLabel } from '../navigation/useClippedLabel'
import styles from './Tag.module.scss'

type Item = { label: string } & (
  | { onAction?: () => void; onRemove?: never; removeLabel?: never }
  | { onAction?: never; onRemove: () => void; removeLabel: string }
)

type Layout = { size?: 'sm' | 'md'; maxWidth?: number }
export type TagProps = Item & Layout

export function Tag({ label, size = 'md', maxWidth, onAction, onRemove, removeLabel }: TagProps) {
  const [caption, clipped] = useClippedLabel(label)
  if (!label.trim() || (onRemove && !removeLabel.trim()))
    throw new Error('Tag requires a name for each action')
  const props = {
    className: styles.tag,
    'data-size': size,
    style: maxWidth === undefined ? undefined : { maxInlineSize: 'min(100%, ' + maxWidth + 'px)' },
  }
  const text = (
    <span ref={caption} className={chip.text}>
      {label}
    </span>
  )
  if (onAction) {
    return (
      <Tooltip label={label} disabled={!clipped}>
        <BaseButton {...props} type="button" aria-label={label} onClick={onAction}>
          {text}
        </BaseButton>
      </Tooltip>
    )
  }
  return (
    <span {...props} data-removable={onRemove ? '' : undefined}>
      <Tooltip label={label} disabled={!clipped}>
        {text}
      </Tooltip>
      {onRemove && (
        <BaseButton type="button" className={chip.remove} aria-label={removeLabel} onClick={onRemove}>
          <XIcon aria-hidden="true" />
        </BaseButton>
      )}
    </span>
  )
}

export type TagGroupProps = Layout & {
  items: readonly (Item & { id: string })[]
  maxVisible?: number
  locale?: Locale
  label?: string
}

export function TagGroup({ items, size = 'md', maxWidth, maxVisible, locale = 'en', label }: TagGroupProps) {
  const zh = locale === 'zh'
  const limit = Math.max(0, Math.floor(maxVisible ?? items.length))
  const rest = items.slice(limit)
  const group = useRef<HTMLDivElement>(null)
  const overflow = useRef<HTMLDivElement>(null)
  const focused = useRef<{ node: HTMLElement; index: number; inside: boolean } | null>(null)
  const more = zh ? '其余标签' : 'More tags'

  // Focus follows the next available action, including when removal retires the entire popup.
  useLayoutEffect(() => {
    const last = focused.current
    if (!last || last.node.isConnected) return
    focused.current = null
    if (document.activeElement !== document.body) return
    const popup = last.inside ? overflow.current : null
    const root = popup ?? group.current
    if (!root) return
    const buttons = root.querySelectorAll('button')
    const index = last.inside && !popup ? buttons.length - 1 : last.index
    const target = buttons[Math.min(index, buttons.length - 1)] ?? root
    target?.focus()
  })

  const renderTag = ({ id, ...item }: TagGroupProps['items'][number]) => (
    <Tag key={id} {...item} size={size} maxWidth={maxWidth} />
  )

  return (
    <div
      ref={group}
      className={styles.group}
      data-size={size}
      role="group"
      aria-label={label ?? (zh ? '标签' : 'Tags')}
      tabIndex={-1}
      onFocus={event => {
        const node: HTMLElement = event.target
        const root = overflow.current?.contains(node) ? overflow.current : event.currentTarget
        const index = Array.from(root.querySelectorAll('button')).findIndex(button => button === node)
        focused.current = { node, inside: root === overflow.current, index: Math.max(0, index) }
      }}
      onBlur={event => {
        if (event.relatedTarget) focused.current = null
      }}
    >
      {items.slice(0, limit).map(renderTag)}
      {rest.length > 0 && (
        <Popover
          title={more}
          closeLabel={zh ? '关闭' : 'Close'}
          trigger={
            <BaseButton
              className={styles.tag + ' ' + styles.more}
              type="button"
              data-size={size}
              aria-label={
                zh
                  ? '查看其余 ' + rest.length + ' 个标签'
                  : 'Show ' + rest.length + (rest.length === 1 ? ' more tag' : ' more tags')
              }
            >
              +{rest.length}
            </BaseButton>
          }
        >
          <ScrollArea label={more} className={styles.scroll}>
            <div ref={overflow} className={styles.group} data-size={size} tabIndex={-1}>
              {rest.map(renderTag)}
            </div>
          </ScrollArea>
        </Popover>
      )}
    </div>
  )
}
