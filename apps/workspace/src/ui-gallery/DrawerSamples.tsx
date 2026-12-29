import { useId, useRef, useState } from 'react'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { Button, IconButton } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Radio, RadioGroup, Switch } from '../ui/choices/Choices'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Slider } from '../ui/choices/Slider'
import { Autocomplete } from '../ui/fields/Combobox'
import { MultiSelect } from '../ui/fields/MultiSelect'
import { SearchField } from '../ui/fields/SearchField'
import { Select } from '../ui/fields/Select'
import { TextField } from '../ui/fields/TextField'
import { Textarea } from '../ui/fields/Textarea'
import { Dialog, DialogClose, ConfirmDialog } from '../ui/floating/Dialog'
import { Drawer, DrawerClose, type DrawerProps } from '../ui/floating/Drawer'
import { Menu, MenuItem, MenuSeparator } from '../ui/floating/Menu'
import { Tooltip } from '../ui/floating/Tooltip'
import { photos } from './previews/photos'
import { authors, suggestionLabels } from './suggestions'
import { tagLabels, tags } from './MultiSelectSamples'
import layout from './Containers.module.scss'
import styles from './DrawerSamples.module.scss'

type Sample = { zh: boolean }
const photo = photos[0]
const original = {
  name: 'summit.jpg',
  author: authors[2],
  source: 'https://studio.example.net/illustrations/winter/summit',
  tags: ['f', 'ls', 'wi'],
  notes: '',
}

function ImageEditor({ zh }: Sample) {
  const [size, setSize] = useState<DrawerProps['size']>('md')
  const [side, setSide] = useState<DrawerProps['side']>('right')
  const [saved, save] = useState(original)
  const [draft, set] = useState(saved)
  const [open, show] = useState(false)
  const [invalid, validate] = useState(false)
  const form = useId()
  const input = useRef<HTMLInputElement>(null)
  const title = zh ? '图片信息' : 'Image information'
  const alt = zh ? '落日山间的赤狐' : 'A red fox at sunset in the mountains'
  return (
    <div className={layout.stack}>
      <div className={layout.inline}>
        <div className={styles.asset}>
          <img src={photo.src} alt={alt} />
          <div>
            <strong>{saved.name}</strong>
            <span className={layout.meta}>
              {saved.author && saved.author + ' · '}
              {zh ? saved.tags.length + ' 个标签' : saved.tags.length + ' tags'}
            </span>
          </div>
        </div>
        <Drawer
          title={title}
          size={size}
          side={side}
          open={open}
          onOpenChange={next => {
            if (next) {
              set(saved)
              validate(false)
            }
            show(next)
          }}
          trigger={<Button icon={<PencilSimpleIcon />}>{zh ? '编辑图片信息' : 'Edit image'}</Button>}
          closeLabel={zh ? '关闭' : 'Close'}
          footer={
            <>
              <DrawerClose render={<Button variant="ghost">{zh ? '取消' : 'Cancel'}</Button>} />
              <Button variant="primary" type="submit" form={form}>
                {zh ? '保存' : 'Save'}
              </Button>
            </>
          }
        >
          <form
            id={form}
            className={styles.editor}
            noValidate
            onSubmit={event => {
              event.preventDefault()
              const name = draft.name.trim()
              if (!name) {
                validate(true)
                input.current?.focus()
                return
              }
              save({ ...draft, name })
              show(false)
            }}
          >
            <figure className={styles.preview}>
              <img src={photo.src} alt={alt} />
              <figcaption>
                {photo.width} × {photo.height} px · JPEG · 128 KB
              </figcaption>
            </figure>
            <TextField
              label={zh ? '文件名称' : 'File name'}
              ref={input}
              required
              value={draft.name}
              error={invalid ? (zh ? '请输入文件名称' : 'Enter a file name') : undefined}
              onChange={e => {
                set({ ...draft, name: e.target.value })
                validate(false)
              }}
            />
            <Autocomplete
              label={zh ? '作者' : 'Author'}
              options={authors}
              {...suggestionLabels(zh)}
              clearable
              value={draft.author}
              onValueChange={author => set({ ...draft, author })}
            />
            <TextField
              label={zh ? '来源网址' : 'Source URL'}
              type="url"
              value={draft.source}
              onChange={e => set({ ...draft, source: e.target.value })}
            />
            <MultiSelect
              label={zh ? '标签' : 'Tags'}
              options={tags}
              {...tagLabels(zh)}
              value={draft.tags}
              onValueChange={tags => set({ ...draft, tags })}
            />
            <Textarea
              label={zh ? '备注' : 'Notes'}
              rows={3}
              resize="auto"
              maxRows={6}
              value={draft.notes}
              onChange={e => set({ ...draft, notes: e.target.value })}
            />
          </form>
        </Drawer>
      </div>
      <ActionRow>
        <SegmentedControl
          label={zh ? '面板宽度' : 'Drawer size'}
          size="sm"
          options={(['sm', 'md', 'lg', 'xl'] as const).map(value => ({ value, label: value.toUpperCase() }))}
          value={size}
          onValueChange={setSize}
        />
        <SegmentedControl
          label={zh ? '展开方向' : 'Side'}
          size="sm"
          options={[
            { value: 'left', label: zh ? '左侧' : 'Left' },
            { value: 'right', label: zh ? '右侧' : 'Right' },
          ]}
          value={side}
          onValueChange={setSide}
        />
      </ActionRow>
    </div>
  )
}

const library = tags
  .slice(0, 24)
  .map(({ value, label }, index) => ({ value, label, uses: (index * 13 + 23) % 67 }))
type Tag = (typeof library)[number]

function TagManager({ zh }: Sample) {
  const [items, update] = useState(library)
  const [query, search] = useState('')
  const [target, select] = useState<Tag>()
  const [mode, act] = useState<'edit' | 'delete'>()
  const [draft, change] = useState('')
  const [error, report] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const create = useRef<HTMLButtonElement>(null)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const restore = useRef<HTMLButtonElement>(null)
  const sequence = useRef(0)
  const form = useId()
  const visible = items.filter(t => t.label.toLowerCase().includes(query.trim().toLowerCase()))
  const title = zh ? '管理标签' : 'Manage tags'
  const add = zh ? '新建标签' : 'New tag'
  const rename = zh ? '重命名' : 'Rename'
  const remove = zh ? '删除' : 'Delete'
  const cancel = zh ? '取消' : 'Cancel'
  function start(action: 'edit' | 'delete', tag?: Tag) {
    select(tag)
    change(tag?.label ?? '')
    report('')
    act(action)
    const index = visible.findIndex(t => t === tag)
    const neighbor = visible[index + 1] ?? visible[index - 1]
    restore.current =
      tag && neighbor ? (buttons.current.get(neighbor.value) ?? create.current) : create.current
  }
  // A rename may remove the result from the current search, just like deletion.
  function returnFocus() {
    return (target && buttons.current.get(target.value)) || restore.current || create.current
  }
  return (
    <Drawer
      title={title}
      size="lg"
      closeLabel={zh ? '关闭' : 'Close'}
      trigger={<Button icon={<TagIcon />}>{title}</Button>}
      description={zh ? '整理标签名称，查看关联图片数量。' : 'Edit tag names and review image counts.'}
    >
      <div className={styles.tools}>
        <SearchField
          label={zh ? '搜索标签' : 'Search tags'}
          hideLabel
          placeholder={zh ? '搜索标签' : 'Search tags'}
          value={query}
          onValueChange={search}
          clearLabel={zh ? '清空搜索' : 'Clear search'}
        />
        <Button icon={<PlusIcon />} ref={create} aria-haspopup="dialog" onClick={() => start('edit')}>
          {add}
        </Button>
      </div>
      <ul className={styles.list}>
        {visible.map(item => {
          const actions = (zh ? '更多操作，' : 'Actions for ') + item.label
          return (
            <li key={item.value}>
              <span>{item.label}</span>
              <span className={styles.count}>{zh ? item.uses + ' 张图片' : item.uses + ' images'}</span>
              <Menu
                label={actions}
                align="end"
                trigger={
                  <IconButton
                    aria-label={actions}
                    ref={node => {
                      if (node) buttons.current.set(item.value, node)
                      else buttons.current.delete(item.value)
                    }}
                  >
                    <DotsThreeIcon />
                  </IconButton>
                }
              >
                <MenuItem icon={<PencilSimpleIcon />} label={rename} onClick={() => start('edit', item)} />
                <MenuSeparator />
                <MenuItem
                  icon={<TrashIcon />}
                  label={remove}
                  tone="danger"
                  onClick={() => start('delete', item)}
                />
              </Menu>
            </li>
          )
        })}
      </ul>
      {!visible.length && <span role="status">{zh ? '没有匹配的标签' : 'No matching tags'}</span>}
      <Dialog
        title={target ? (zh ? '重命名标签' : 'Rename tag') : add}
        open={mode === 'edit'}
        onOpenChange={next => {
          if (!next) act(undefined)
        }}
        initialFocus={field}
        finalFocus={returnFocus}
        closeLabel={zh ? '关闭' : 'Close'}
        footer={
          <>
            <DialogClose render={<Button variant="ghost">{cancel}</Button>} />
            <Button variant="primary" type="submit" form={form}>
              {target ? (zh ? '保存' : 'Save') : zh ? '创建' : 'Create'}
            </Button>
          </>
        }
      >
        <form
          id={form}
          noValidate
          onSubmit={e => {
            e.preventDefault()
            const label = draft.trim()
            if (!label || items.some(t => t !== target && t.label.toLowerCase() === label.toLowerCase())) {
              report(
                !label
                  ? zh
                    ? '请输入标签名称'
                    : 'Enter a tag name'
                  : zh
                    ? '标签名称已存在'
                    : 'Tag name already in use',
              )
              field.current?.focus()
              return
            }
            update(
              target
                ? items.map(t => (t === target ? { ...t, label } : t))
                : [{ value: 'local-' + sequence.current++, label, uses: 0 }, ...items],
            )
            act(undefined)
          }}
        >
          <TextField
            ref={field}
            label={zh ? '标签名称' : 'Tag name'}
            value={draft}
            required
            error={error}
            onFocus={e => {
              if (target) e.currentTarget.select()
            }}
            onChange={e => {
              report('')
              change(e.target.value)
            }}
          />
        </form>
      </Dialog>
      <ConfirmDialog
        title={zh ? '删除标签「' + target?.label + '」？' : 'Delete “' + target?.label + '”?'}
        danger
        open={mode === 'delete'}
        onOpenChange={next => {
          if (!next) act(undefined)
        }}
        description={
          zh ? '此操作会移除标签，保留关联的图片。' : 'The tag will be removed. Linked images will be kept.'
        }
        finalFocus={returnFocus}
        cancelLabel={cancel}
        confirmLabel={remove}
        onConfirm={() => {
          update(items.filter(t => t !== target))
          act(undefined)
        }}
      />
    </Drawer>
  )
}

const defaults = {
  names: true,
  dimensions: false,
  cover: true,
  size: 160,
  fit: 'contain' as 'contain' | 'cover',
  sort: 'recent',
  order: 'desc',
}
function DisplaySettings({ zh }: Sample) {
  const [settings, set] = useState(defaults)
  const title = zh ? '显示设置' : 'Display settings'
  const fit = zh ? '图片适配' : 'Image fit'
  const reset = zh ? '恢复默认设置' : 'Restore defaults'
  return (
    <Drawer
      title={title}
      size="sm"
      description={zh ? '更改即时生效，仅在本页保留。' : 'Changes apply immediately on this page.'}
      closeLabel={zh ? '关闭' : 'Close'}
      trigger={<Button icon={<SlidersHorizontalIcon />}>{title}</Button>}
    >
      <div className={styles.flags}>
        {(['names', 'dimensions', 'cover'] as const).map((key, i) => (
          <Switch
            key={key}
            label={
              (zh
                ? ['显示文件名', '显示图片尺寸', '显示封面预览']
                : ['Show file names', 'Show dimensions', 'Show cover preview'])[i]
            }
            checked={settings[key]}
            onCheckedChange={value => set({ ...settings, [key]: value })}
          />
        ))}
      </div>
      <Slider
        label={zh ? '缩略图尺寸' : 'Thumbnail size'}
        min={96}
        max={240}
        step={8}
        formatValue={v => v + ' px'}
        value={settings.size}
        onValueChange={size => set({ ...settings, size })}
      />
      <div className={styles.fit}>
        <span>{fit}</span>
        <SegmentedControl
          label={fit}
          layout="equal"
          options={[
            { value: 'contain', label: zh ? '适应' : 'Fit' },
            { value: 'cover', label: zh ? '填充' : 'Fill' },
          ]}
          value={settings.fit}
          onValueChange={fit => set({ ...settings, fit })}
        />
      </div>
      <Select
        label={zh ? '默认排序' : 'Default sort'}
        value={settings.sort}
        onValueChange={sort => set({ ...settings, sort })}
        options={[
          { value: 'recent', label: zh ? '添加时间' : 'Date added' },
          { value: 'name', label: zh ? '文件名称' : 'File name' },
          { value: 'size', label: zh ? '文件大小' : 'File size' },
        ]}
      />
      <RadioGroup
        label={zh ? '排序方向' : 'Sort direction'}
        value={settings.order}
        onValueChange={order => set({ ...settings, order })}
      >
        <Radio value="desc" label={zh ? '降序' : 'Descending'} />
        <Radio value="asc" label={zh ? '升序' : 'Ascending'} />
      </RadioGroup>
      <ActionRow>
        <Tooltip label={reset}>
          <IconButton aria-label={reset} onClick={() => set(defaults)}>
            <ArrowCounterClockwiseIcon />
          </IconButton>
        </Tooltip>
      </ActionRow>
    </Drawer>
  )
}

export function DrawerSamples({ zh }: Sample) {
  return (
    <article className={layout.page}>
      <h1>Drawer</h1>
      <h2>{zh ? '图片信息' : 'Image information'}</h2>
      <ImageEditor zh={zh} />
      <h2>{zh ? '标签与显示' : 'Tags and display'}</h2>
      <div className={layout.stack}>
        <ActionRow>
          <TagManager zh={zh} />
          <DisplaySettings zh={zh} />
        </ActionRow>
        <p className={layout.meta}>
          {zh
            ? '本页使用本地示例数据，修改不会影响图库。'
            : 'These examples use local data. Your gallery stays unchanged.'}
        </p>
      </div>
    </article>
  )
}
