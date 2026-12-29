import { useState } from 'react'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { FunnelSimpleIcon } from '@phosphor-icons/react/dist/csr/FunnelSimple'
import { GridFourIcon } from '@phosphor-icons/react/dist/csr/GridFour'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { Button, IconButton } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Checkbox, Radio, RadioGroup, Switch } from '../ui/choices/Choices'
import { FilterChip } from '../ui/choices/FilterChip'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Slider } from '../ui/choices/Slider'
import { Autocomplete, Combobox } from '../ui/fields/Combobox'
import { Select } from '../ui/fields/Select'
import { TextField } from '../ui/fields/TextField'
import { SearchField } from '../ui/fields/SearchField'
import { Menu, MenuItem } from '../ui/floating/Menu'
import { Popover, PopoverClose } from '../ui/floating/Popover'
import { Tooltip } from '../ui/floating/Tooltip'
import { authors, hosts, tags, choiceLabels, suggestionLabels } from './suggestions'
import { photos } from './previews/photos'
import layout from './Containers.module.scss'
import styles from './PopoverSamples.module.scss'

type Sample = { zh: boolean }
const preview = photos.slice(0, 3)

export function fileTypes(zh: boolean) {
  return [
    { value: '', label: zh ? '全部类型' : 'All types' },
    ...['JPEG', 'PNG', 'WebP', 'AVIF'].map(label => ({ value: 'image/' + label.toLowerCase(), label })),
  ]
}

const emptyFilters = { tag: null as string | null, author: '', host: '', mime: '', criteria: [] as string[] }

export function Filters({ zh, metadata }: Sample & { metadata?: boolean }) {
  const [open, setOpen] = useState(false)
  const [applied, setApplied] = useState(emptyFilters)
  const [draft, setDraft] = useState(emptyFilters)
  const title = zh ? '筛选图片' : 'Filter images'
  const orientation = zh ? '图片方向' : 'Orientation'
  const source = zh ? '图片来源' : 'Source'
  const count =
    applied.criteria.length +
    Number(applied.mime !== '') +
    Number(applied.tag !== null) +
    Number(!!applied.author) +
    Number(!!applied.host)
  function toggle(key: string) {
    const criteria = draft.criteria.includes(key)
      ? draft.criteria.filter(value => value !== key)
      : [...draft.criteria, key]
    setDraft({ ...draft, criteria })
  }
  return (
    <Popover
      title={title}
      className={metadata ? styles.bounded : undefined}
      size="lg"
      open={open}
      onOpenChange={next => {
        if (next) setDraft(applied)
        setOpen(next)
      }}
      trigger={
        <Button icon={<FunnelSimpleIcon />}>
          {title}
          {count > 0 && <span className={styles.count}>{count}</span>}
        </Button>
      }
      footer={
        <div className={layout.inline}>
          <Button variant="ghost" onClick={() => setDraft(emptyFilters)}>
            {zh ? '重置' : 'Reset'}
          </Button>
          <ActionRow>
            <PopoverClose render={<Button variant="ghost">{zh ? '取消' : 'Cancel'}</Button>} />
            <Button
              variant="primary"
              onClick={() => {
                setApplied(draft)
                setOpen(false)
              }}
            >
              {zh ? '应用' : 'Apply'}
            </Button>
          </ActionRow>
        </div>
      }
    >
      <div className={styles.group} role="group" aria-label={orientation}>
        <span className={styles.label}>{orientation}</span>
        <div className={styles.chips}>
          {['landscape', 'portrait', 'square'].map((key, i) => (
            <FilterChip
              key={key}
              label={(zh ? ['横屏', '竖屏', '正方形'] : ['Landscape', 'Portrait', 'Square'])[i]}
              selected={draft.criteria.includes(key)}
              onSelect={() => toggle(key)}
            />
          ))}
        </div>
      </div>
      {metadata && (
        <>
          <Combobox
            {...choiceLabels(zh)}
            label={zh ? '标签' : 'Tag'}
            options={tags}
            value={draft.tag}
            onValueChange={tag => setDraft({ ...draft, tag })}
          />
          <Autocomplete
            {...suggestionLabels(zh)}
            label={zh ? '作者' : 'Author'}
            options={authors}
            openOnFocus
            value={draft.author}
            onValueChange={author => setDraft({ ...draft, author })}
          />
          <Autocomplete
            {...suggestionLabels(zh)}
            label={zh ? '来源域名' : 'Source host'}
            placeholder="example.com"
            options={hosts}
            value={draft.host}
            onValueChange={host => setDraft({ ...draft, host })}
          />
        </>
      )}
      <Select
        label={zh ? '文件类型' : 'File type'}
        value={draft.mime}
        options={fileTypes(zh)}
        onValueChange={mime => setDraft({ ...draft, mime })}
      />
      <div className={styles.group} role="group" aria-label={source}>
        <span className={styles.label}>{source}</span>
        <div className={styles.checks}>
          {['official', 'community', 'private', 'local'].map((key, i) => (
            <Checkbox
              key={key}
              label={
                (zh ? ['官方', '社区', '私人', '本地'] : ['Official', 'Community', 'Private', 'Local'])[i]
              }
              checked={draft.criteria.includes(key)}
              onCheckedChange={() => toggle(key)}
            />
          ))}
        </div>
      </div>
    </Popover>
  )
}

function ViewSettings({ zh }: Sample) {
  const title = zh ? '管理视图' : 'Manage view'
  const presets = zh
    ? ['最近添加', '按名称浏览', '大图优先']
    : ['Recently added', 'Browse by name', 'Largest first']
  const [name, setName] = useState<string>()
  const [order, setOrder] = useState('0')
  const [search, setSearch] = useState('')
  const folders = zh ? ['风景摄影', '插画', '壁纸素材'] : ['Landscapes', 'Illustrations', 'Wallpapers']
  const [included, setIncluded] = useState([true, true, false])
  const preset = zh ? '套用预设' : 'Use preset'
  const reset = zh ? '恢复默认视图' : 'Restore default view'
  const matches = folders
    .map((label, index) => ({ label, index }))
    .filter(entry => entry.label.toLowerCase().includes(search.toLowerCase()))
  function choose(index: number) {
    setName(presets[index])
    setOrder(String(index))
  }
  return (
    <Popover
      title={title}
      description={
        zh ? '自定义当前视图的名称、排序和范围。' : 'Choose a name, sort order and folders for this view.'
      }
      align="end"
      className={styles.bounded}
      closeLabel={zh ? '关闭' : 'Close'}
      trigger={
        <IconButton aria-label={title}>
          <GearIcon />
        </IconButton>
      }
      footer={<PopoverClose render={<Button>{zh ? '完成' : 'Done'}</Button>} />}
    >
      <div className={layout.inline}>
        <Menu align="end" label={preset} trigger={<Button trailingIcon={<CaretDownIcon />}>{preset}</Button>}>
          {presets.map((label, i) => (
            <MenuItem key={label} label={label} onClick={() => choose(i)} />
          ))}
        </Menu>
        <Tooltip label={reset} side="right">
          <IconButton
            aria-label={reset}
            onClick={() => {
              choose(0)
              setIncluded([true, true, false])
              setSearch('')
            }}
          >
            <ArrowCounterClockwiseIcon />
          </IconButton>
        </Tooltip>
      </div>
      <TextField
        label={zh ? '视图名称' : 'View name'}
        value={name ?? presets[0]}
        onChange={e => setName(e.target.value)}
      />
      <RadioGroup label={zh ? '排序方式' : 'Sort by'} value={order} onValueChange={setOrder}>
        {(zh ? ['最近添加', '文件名称', '文件大小'] : ['Recently added', 'File name', 'File size']).map(
          (label, i) => (
            <Radio key={label} label={label} value={String(i)} />
          ),
        )}
      </RadioGroup>
      <div className={styles.group}>
        <SearchField
          label={zh ? '包含的文件夹' : 'Included folders'}
          placeholder={zh ? '搜索文件夹' : 'Search folders'}
          value={search}
          onValueChange={setSearch}
          clearLabel={zh ? '清空搜索' : 'Clear search'}
        />
        {matches.map(({ label, index }) => (
          <Checkbox
            key={label}
            label={label}
            checked={included[index]}
            onCheckedChange={checked =>
              setIncluded(current => current.map((v, i) => (i === index ? checked : v)))
            }
          />
        ))}
        {!matches.length && (
          <span className={layout.meta}>{zh ? '没有匹配的文件夹' : 'No matching folders'}</span>
        )}
      </div>
    </Popover>
  )
}

export function PopoverSamples({ zh }: Sample) {
  const quick = zh ? '快速设置' : 'Quick settings'
  const display = zh ? '图片显示' : 'Image display'
  const fitLabel = zh ? '图片适配' : 'Image fit'
  const [fields, setFields] = useState([true, false, false])
  const [size, setSize] = useState(160)
  const [fit, setFit] = useState<'contain' | 'cover'>('cover')
  const [rounded, setRounded] = useState(true)
  const labels = zh
    ? ['显示文件名', '显示图片尺寸', '显示文件大小']
    : ['Show file names', 'Show dimensions', 'Show file sizes']
  return (
    <article className={layout.page}>
      <h1>Popover</h1>
      <p className={layout.meta}>
        {zh
          ? '显示设置即时生效，筛选条件需点击应用。仅本页有效。'
          : 'Display changes are immediate. Apply filters to update the count in this preview.'}
      </p>
      <div className={styles.toolbar}>
        <ActionRow>
          <Popover
            title={quick}
            size="sm"
            trigger={
              <Button variant="ghost" icon={<SlidersHorizontalIcon />}>
                {quick}
              </Button>
            }
          >
            <div className={styles.group}>
              {labels.map((label, i) => (
                <Switch
                  key={label}
                  checked={fields[i]}
                  label={label}
                  onCheckedChange={checked =>
                    setFields(prev => prev.map((v, index) => (index === i ? checked : v)))
                  }
                />
              ))}
            </div>
          </Popover>
          <Popover
            title={display}
            closeLabel={zh ? '关闭' : 'Close'}
            trigger={<Button icon={<GridFourIcon />}>{display}</Button>}
          >
            <Slider
              label={zh ? '缩略图尺寸' : 'Thumbnail size'}
              value={size}
              onValueChange={setSize}
              min={96}
              max={240}
              step={8}
              formatValue={v => v + ' px'}
            />
            <div className={styles.group}>
              <span className={styles.label}>{fitLabel}</span>
              <SegmentedControl
                layout="equal"
                label={fitLabel}
                value={fit}
                onValueChange={setFit}
                options={[
                  { label: zh ? '适应' : 'Fit', value: 'contain' },
                  { label: zh ? '填充' : 'Fill', value: 'cover' },
                ]}
              />
            </div>
            <Switch
              label={zh ? '使用圆角缩略图' : 'Round thumbnail corners'}
              checked={rounded}
              onCheckedChange={setRounded}
            />
          </Popover>
          <Filters zh={zh} />
        </ActionRow>
        <ViewSettings zh={zh} />
      </div>
      <div className={styles.preview}>
        {preview.map((photo, i) => (
          <figure key={photo.name} style={{ width: size }}>
            <img src={photo.src} alt={photo.name} data-fit={fit} data-rounded={rounded} />
            <figcaption>
              {fields[0] && <span>{photo.name}.webp</span>}
              {fields[1] && (
                <span className={layout.meta}>
                  {photo.width} × {photo.height}
                </span>
              )}
              {fields[2] && <span className={layout.meta}>{[8.4, 12, 7.2][i]} KB</span>}
            </figcaption>
          </figure>
        ))}
      </div>
    </article>
  )
}
