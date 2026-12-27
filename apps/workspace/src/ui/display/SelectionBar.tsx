import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import type { ReactNode } from 'react'
import type { Locale } from '../../i18n/preferences'
import { ActionRow } from '../actions/ActionRow'
import { IconButton } from '../actions/Actions'
import { Checkbox, type CheckboxProps } from '../choices/Choices'
import { Tooltip } from '../floating/Tooltip'
import styles from './SelectionBar.module.scss'

export type SelectionBarProps = {
  selectedCount: number
  selectableCount: number
  onSelectAllChange: (checked: boolean) => void
  onExit: () => void
  children?: ReactNode
  locale?: Locale
  selectAllLabel?: string
  selectAllRef?: CheckboxProps['ref']
  'aria-label'?: string
}

// Both counts refer to the same caller-defined, currently available range.
export function SelectionBar({
  selectedCount,
  selectableCount,
  onSelectAllChange,
  onExit,
  children,
  locale = 'en',
  selectAllLabel,
  selectAllRef,
  'aria-label': name,
}: SelectionBarProps) {
  const zh = locale === 'zh'
  const all = selectableCount > 0 && selectedCount === selectableCount
  const scope = selectAllLabel ?? (zh ? '全选已加载的项目' : 'Select all loaded items')
  const exit = zh ? '退出选择' : 'Exit selection'
  const count = selectedCount.toLocaleString(locale)
  return (
    <div
      className={styles.bar}
      role="group"
      aria-label={name ?? (zh ? '选择操作' : 'Selection actions')}
      data-surface="subtle"
    >
      <div className={styles.count}>
        <Tooltip label={scope}>
          <Checkbox
            ref={selectAllRef}
            size="sm"
            aria-label={scope}
            checked={all}
            indeterminate={selectedCount > 0 && !all}
            disabled={selectableCount === 0}
            onCheckedChange={() => onSelectAllChange(!all)}
          />
        </Tooltip>
        <span role="status">{zh ? '已选 ' + count + ' 项' : count + ' selected'}</span>
      </div>
      <ActionRow className={styles.actions}>
        {children}
        <Tooltip label={exit}>
          <IconButton size="sm" aria-label={exit} onClick={onExit}>
            <XIcon />
          </IconButton>
        </Tooltip>
      </ActionRow>
    </div>
  )
}
