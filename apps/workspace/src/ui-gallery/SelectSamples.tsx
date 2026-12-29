import { useRef, useState } from 'react'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { GridFourIcon } from '@phosphor-icons/react/dist/csr/GridFour'
import { RowsIcon } from '@phosphor-icons/react/dist/csr/Rows'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { Button, IconButton } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { SearchField } from '../ui/fields/SearchField'
import { Select, type SelectOption } from '../ui/fields/Select'
import { Tooltip } from '../ui/floating/Tooltip'
import { Filters, fileTypes } from './PopoverSamples'
import layout from './Containers.module.scss'
import styles from './SelectSamples.module.scss'

type Sample = { zh: boolean }

function Toolbar({ zh, options }: Sample & { options: SelectOption[] }) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('newest')
  const search = zh ? '搜索图片' : 'Search images'
  const reset = zh ? '重置搜索和排序' : 'Reset search and sort'
  return (
    <div className={styles.toolbar}>
      <SearchField
        label={search}
        placeholder={search}
        hideLabel
        value={query}
        onValueChange={setQuery}
        clearLabel={zh ? '清空搜索' : 'Clear search'}
      />
      <ActionRow>
        <Select
          label={zh ? '图片排序' : 'Sort images'}
          hideLabel
          variant="ghost"
          value={sort}
          onValueChange={setSort}
          options={options}
        />
        <Filters zh={zh} />
        <Tooltip label={reset}>
          <IconButton
            aria-label={reset}
            onClick={() => {
              setQuery('')
              setSort('newest')
            }}
          >
            <ArrowCounterClockwiseIcon />
          </IconButton>
        </Tooltip>
      </ActionRow>
    </div>
  )
}

function FileForm({ zh }: Sample) {
  const [message, setMessage] = useState('')
  const [profile, setProfile] = useState('p3')
  const types = fileTypes(zh)
  const color = useRef<HTMLButtonElement>(null)
  return (
    <form
      onSubmit={event => {
        event.preventDefault()
        if (profile !== 'srgb') {
          color.current?.focus()
          return
        }
        const type = new FormData(event.currentTarget).get('mime')
        setMessage((zh ? '已选择 · ' : 'Selected · ') + types.find(o => o.value === type)?.label)
      }}
      onReset={() => {
        setMessage('')
        setProfile('p3')
      }}
    >
      <div className={styles.grid}>
        <Select
          label={zh ? '文件类型' : 'File type'}
          name="mime"
          id="select-mime"
          required
          placeholder={zh ? '请选择文件类型' : 'Choose a file type'}
          description={zh ? '选择全部类型可保留所有格式。' : 'Choose All types to include every format.'}
          options={types}
          onValueChange={() => setMessage('')}
        />
        <Select
          label={zh ? '图片方向' : 'Orientation'}
          name="orientation"
          defaultValue=""
          readOnly
          description={zh ? '只读' : 'Read only'}
          options={[
            { value: '', label: zh ? '不限方向' : 'Any orientation' },
            { value: 'portrait', label: zh ? '竖屏' : 'Portrait' },
          ]}
        />
        <Select
          label={zh ? '导出质量' : 'Export quality'}
          name="quality"
          disabled
          defaultValue="original"
          options={[
            { value: 'original', label: zh ? '原始质量' : 'Original quality' },
            { value: 'high', label: zh ? '高质量' : 'High quality' },
          ]}
        />
        <Select
          label={zh ? '色彩空间' : 'Color space'}
          value={profile}
          ref={color}
          onValueChange={value => {
            setMessage('')
            setProfile(value)
          }}
          name="profile"
          error={profile === 'p3' ? (zh ? '此预设仅支持 sRGB。' : 'This preset requires sRGB.') : undefined}
          description={zh ? '适用于网页。' : 'Suitable for the web.'}
          options={[
            { value: 'p3', label: 'Display P3' },
            { value: 'srgb', label: 'sRGB' },
          ]}
        />
      </div>
      <div className={styles.actions}>
        <Button type="submit" variant="primary">
          {zh ? '提交示例' : 'Submit example'}
        </Button>
        <Button type="reset" variant="ghost">
          {zh ? '重置' : 'Reset'}
        </Button>
        <output>{message}</output>
      </div>
    </form>
  )
}

export function SelectSamples({ zh }: Sample) {
  const sort = [
    { value: 'newest', label: zh ? '最新添加' : 'Recently added' },
    { value: 'oldest', label: zh ? '最早添加' : 'Oldest first' },
    { value: 'name_asc', label: zh ? '文件名称' : 'File name' },
    { value: 'size_desc', label: zh ? '文件大小' : 'File size' },
  ]
  const formats = fileTypes(zh)
  const resolutions = [
    '640 × 480',
    '800 × 600',
    '1024 × 768',
    '1280 × 720',
    '1440 × 900',
    '1600 × 900',
    '1920 × 1080',
    '2560 × 1440',
    '3440 × 1440',
    '3840 × 2160',
    '5120 × 2880',
    '7680 × 4320',
  ]
  return (
    <article className={layout.page}>
      <h1>Select</h1>
      <div className={styles.variants}>
        <div className={styles.column} aria-hidden="true">
          <span />
          <span>MD</span>
          <span>SM</span>
        </div>
        {(['filled', 'outline', 'ghost'] as const).map(variant => {
          const label = variant[0].toUpperCase() + variant.slice(1)
          return (
            <div key={variant} className={styles.column}>
              <strong>{label}</strong>
              {(['md', 'sm'] as const).map(size => (
                <Select
                  key={size}
                  label={label + ' ' + size.toUpperCase()}
                  hideLabel
                  size={size}
                  variant={variant}
                  defaultValue="newest"
                  options={sort}
                />
              ))}
            </div>
          )
        })}
      </div>
      <h2>{zh ? '图库工具栏' : 'Gallery toolbar'}</h2>
      <Toolbar zh={zh} options={sort} />
      <h2>{zh ? '表单与状态' : 'Form fields'}</h2>
      <FileForm zh={zh} />
      <h2>{zh ? '选项与分组' : 'Options and groups'}</h2>
      <div className={layout.trio}>
        <Select
          label={zh ? '输出格式' : 'Output format'}
          defaultValue="image/png"
          options={[
            { label: zh ? '常用格式' : 'Common formats', options: formats.slice(1, 4) },
            {
              label: zh ? '其他格式' : 'Other formats',
              options: [formats[4], { value: 'image/gif', label: 'GIF', disabled: true }],
            },
          ]}
        />
        <Select
          label={zh ? '浏览方式' : 'View mode'}
          defaultValue="grid"
          options={[
            { value: 'grid', label: zh ? '网格' : 'Grid', icon: <GridFourIcon /> },
            { value: 'list', label: zh ? '列表' : 'List', icon: <RowsIcon /> },
            { value: 'cover', label: zh ? '封面' : 'Covers', icon: <ImagesSquareIcon /> },
            { value: 'auto', label: zh ? '自动' : 'Automatic' },
          ]}
        />
        <Select
          label={zh ? '输出尺寸' : 'Output size'}
          defaultValue="source"
          options={[
            ...resolutions.map(label => ({ value: label.replace(' × ', 'x'), label })),
            {
              value: 'source',
              label: zh
                ? '沿用原图尺寸和宽高比，保留原始分辨率，不放大较小的图片'
                : 'Use original dimensions and aspect ratio without enlarging smaller images',
            },
          ]}
        />
      </div>
    </article>
  )
}
