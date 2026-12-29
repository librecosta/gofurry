import { useMemo, useState } from 'react'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FolderOpenIcon } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { Popover } from '../floating/Popover'
import { Tooltip } from '../floating/Tooltip'
import { useClippedLabel } from '../navigation/useClippedLabel'
import type { TreeNode } from '../navigation/Tree'
import { TextField } from './TextField'
import { FieldFrame, type FieldProps } from './FieldFrame'
import { TreePicker, treePath, type TreePickerProps } from './TreePicker'
import fields from './TextField.module.scss'
import select from './Select.module.scss'
import styles from './TreePicker.module.scss'

type Common = Omit<TreePickerProps, 'items' | 'inlineChild'> & {
  root: TreeNode
  placeholder: string
}

export type FolderPickerProps = Common &
  (
    | { mode: 'embedded'; pathLabel?: string; inlineChild?: TreePickerProps['inlineChild'] }
    | (FieldProps & { mode: 'popover'; readOnly?: boolean })
  )

function folder(node: TreeNode): TreeNode {
  return { icon: FolderIcon, openIcon: FolderOpenIcon, ...node, children: node.children?.map(folder) }
}

function TargetPath({ label, path }: { label: string; path: string }) {
  const [caption, clipped] = useClippedLabel(path)
  return (
    <div className={styles.target}>
      <span>{label}</span>
      <Tooltip label={path} disabled={!clipped}>
        <span className={styles.path} ref={caption} dir="rtl">
          <bdi dir="ltr">{path}</bdi>
        </span>
      </Tooltip>
    </div>
  )
}

export function FolderPicker(props: FolderPickerProps) {
  const {
    root,
    label,
    value,
    onValueChange,
    disabled,
    defaultExpanded,
    searchLabel,
    clearLabel,
    emptyLabel,
    placeholder,
    className,
  } = props
  const [open, setOpen] = useState(false)
  const items = useMemo(() => [folder(root)], [root])
  const path = treePath(items, value)
  const selected = path[path.length - 1]
  const tree = (
    <TreePicker
      label={label}
      items={items}
      defaultExpanded={defaultExpanded ?? [root.id]}
      searchLabel={searchLabel}
      clearLabel={clearLabel}
      emptyLabel={emptyLabel}
      disabled={disabled}
      inlineChild={props.mode === 'embedded' ? props.inlineChild : undefined}
      value={value}
      onValueChange={id => {
        if (value !== id) onValueChange(id)
        if (props.mode === 'popover') setOpen(false)
      }}
    />
  )

  if (props.mode === 'embedded') {
    return (
      <div className={[styles.embedded, className].filter(Boolean).join(' ')}>
        {tree}
        {props.pathLabel && (
          <TargetPath
            label={props.pathLabel}
            path={path.map(item => item.label).join(' / ') || placeholder}
          />
        )}
      </div>
    )
  }
  const field = {
    id: props.id,
    label,
    hideLabel: props.hideLabel,
    className,
    description: props.description,
    error: props.error,
    keepDescription: props.keepDescription,
    'aria-label': props['aria-label'],
    'aria-labelledby': props['aria-labelledby'],
    'aria-invalid': props['aria-invalid'],
    'aria-describedby': props['aria-describedby'],
  }
  if (props.readOnly)
    return (
      <TextField
        {...field}
        readOnly
        disabled={disabled}
        leading={<FolderIcon />}
        trailing={<CaretDownIcon />}
        value={selected?.label ?? ''}
        placeholder={placeholder}
      />
    )

  return (
    <FieldFrame {...field}>
      {control => {
        const text = selected?.label ?? placeholder
        const trigger = (
          <button
            {...control}
            type="button"
            className={fields.control + ' ' + select.trigger}
            disabled={disabled}
            data-disabled={disabled || undefined}
            data-variant="filled"
            data-invalid={String(control['aria-invalid']) === 'true' || undefined}
            data-placeholder={!selected || undefined}
            aria-description={text}
          >
            <span className={select.value}>
              <span aria-hidden="true">
                <FolderIcon />
              </span>
              <span className={select.text}>{text}</span>
            </span>
            <span className={select.caret}>
              <CaretDownIcon aria-hidden="true" />
            </span>
          </button>
        )
        return (
          <div className={fields.field} data-size="md">
            {disabled ? (
              trigger
            ) : (
              <Popover
                trigger={trigger}
                open={open}
                onOpenChange={setOpen}
                aria-label={label}
                className={styles.panel}
              >
                {tree}
              </Popover>
            )}
          </div>
        )
      }}
    </FieldFrame>
  )
}
