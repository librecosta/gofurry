import { useState, type RefObject } from 'react'
import { FunnelIcon } from '@phosphor-icons/react/dist/csr/Funnel'
import { ResizeIcon } from '@phosphor-icons/react/dist/csr/Resize'
import { Button, IconButton, type IconButtonProps } from '../ui/actions/Actions'
import { FilterChip } from '../ui/choices/FilterChip'
import { Slider } from '../ui/choices/Slider'
import { AppliedFilters } from '../ui/components/PageHeader'
import { TextField } from '../ui/fields/TextField'
import { Dialog, DialogClose } from '../ui/floating/Dialog'
import { Popover, PopoverClose } from '../ui/floating/Popover'
import { Tooltip } from '../ui/floating/Tooltip'
import type { ResourceQuery } from './previews/useResourceQuery'
import styles from './ResourceToolbar.module.scss'

export function ToolIcon(props: IconButtonProps) {
  return (
    <Tooltip label={props['aria-label']}>
      <IconButton {...props} />
    </Tooltip>
  )
}

export function ResourceFilter({
  zh,
  query,
  compact,
}: {
  zh: boolean
  query: ResourceQuery
  compact: boolean
}) {
  const [draft, setDraft] = useState<string[]>([])
  const label = zh ? '筛选' : 'Filter'
  const count = query.filters.length
  const name = count ? label + ' · ' + count : label
  function toggle(id: string) {
    setDraft(ids => (ids.includes(id) ? ids.filter(key => key !== id) : [...ids, id]))
  }
  return (
    <Popover
      title={label}
      closeLabel={zh ? '关闭筛选' : 'Close filters'}
      onOpenChange={next => {
        if (next) setDraft(query.filters)
      }}
      trigger={
        compact ? (
          <ToolIcon aria-label={name} variant={count ? 'secondary' : 'ghost'}>
            <FunnelIcon weight={count ? 'fill' : 'regular'} />
          </ToolIcon>
        ) : (
          <Button icon={<FunnelIcon />} aria-label={name} variant={count ? 'secondary' : 'ghost'}>
            {name}
          </Button>
        )
      }
      footer={
        <>
          <PopoverClose
            render={
              <Button variant="ghost" onClick={() => query.setFilters([])}>
                {zh ? '清除筛选' : 'Clear filters'}
              </Button>
            }
          />
          <PopoverClose
            render={
              <Button variant="primary" onClick={() => query.setFilters(draft)}>
                {zh ? '应用' : 'Apply'}
              </Button>
            }
          />
        </>
      }
    >
      {query.groups.map(({ name, options }) => (
        <div className={styles.options} role="group" key={name} aria-label={name}>
          <strong>{name}</strong>
          {options.map(([id, text]) => (
            <FilterChip
              key={id}
              label={text}
              size="sm"
              selected={draft.includes(id)}
              onSelect={() => toggle(id)}
            />
          ))}
        </div>
      ))}
    </Popover>
  )
}

export function ResourceChips({
  zh,
  query,
  search,
  disabled,
  limit,
}: {
  zh: boolean
  query: ResourceQuery
  search: RefObject<HTMLInputElement | null>
  disabled?: boolean
  limit: number
}) {
  return (
    <AppliedFilters
      items={query.applied}
      disabled={disabled}
      maxVisible={limit}
      label={zh ? '生效筛选' : 'Applied filters'}
      clearLabel={zh ? '清除全部' : 'Clear all'}
      moreLabel={n => (zh ? '另有 ' + n + ' 项筛选' : n + ' more filters')}
      onRemove={id => query.setFilters(ids => ids.filter(key => key !== id))}
      onClear={() => query.setFilters([])}
      returnFocus={search}
    />
  )
}
export function ThumbnailSize({
  zh,
  value,
  onChange,
}: {
  zh: boolean
  value: number
  onChange: (value: number) => void
}) {
  const label = zh ? '缩略图尺寸' : 'Thumbnail size'
  return (
    <Popover
      title={label}
      align="end"
      size="sm"
      trigger={
        <ToolIcon aria-label={label}>
          <ResizeIcon />
        </ToolIcon>
      }
      footer={
        <Button variant="ghost" size="sm" onClick={() => onChange(2)}>
          {zh ? '恢复默认' : 'Reset size'}
        </Button>
      }
    >
      <Slider
        aria-label={label}
        min={1}
        max={3}
        step={1}
        value={value}
        onValueChange={onChange}
        formatValue={n => sizeLabels(zh)[n - 1]}
      />
    </Popover>
  )
}

export function sizeLabels(zh: boolean) {
  return zh ? ['小', '中', '大'] : ['Small', 'Medium', 'Large']
}

export type PageAction = 'upload' | 'folder'
export function ResourceDialog({
  action,
  open,
  zh,
  onClose,
  createFolder,
  origin,
}: {
  action: PageAction
  open: boolean
  zh: boolean
  onClose: () => void
  createFolder: (name: string) => void
  origin: RefObject<HTMLButtonElement | null>
}) {
  const [name, setName] = useState('')
  const folder = action === 'folder'
  const title = folder ? (zh ? '新建文件夹' : 'New folder') : zh ? '上传图片' : 'Upload images'
  function create() {
    if (!name.trim()) return
    createFolder(name.trim())
    onClose()
  }
  const done = zh ? '知道了' : 'Got it'
  return (
    <Dialog
      open={open}
      size="sm"
      title={title}
      closeLabel={zh ? '关闭' : 'Close'}
      finalFocus={() => origin.current}
      onOpenChange={open => {
        if (!open) onClose()
      }}
      onOpenChangeComplete={open => {
        if (!open) setName('')
      }}
      footer={
        folder ? (
          <>
            <DialogClose render={<Button variant="ghost">{zh ? '取消' : 'Cancel'}</Button>} />
            <Button variant="primary" disabled={!name.trim()} onClick={create}>
              {zh ? '创建' : 'Create'}
            </Button>
          </>
        ) : (
          <DialogClose render={<Button variant="primary">{done}</Button>} />
        )
      }
    >
      {folder ? (
        <TextField
          label={zh ? '文件夹名称' : 'Folder name'}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && !event.repeat) create()
          }}
          value={name}
          onChange={event => setName(event.target.value)}
        />
      ) : zh ? (
        '这是本地预览，图片不会上传到私人图库。'
      ) : (
        'This local preview won’t upload images to your private gallery.'
      )}
    </Dialog>
  )
}
