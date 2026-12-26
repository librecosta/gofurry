import { Fragment, useState } from 'react'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { MonitorIcon } from '@phosphor-icons/react/dist/csr/Monitor'
import { GridFourIcon } from '@phosphor-icons/react/dist/csr/GridFour'
import { ListIcon } from '@phosphor-icons/react/dist/csr/List'
import { Button } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Card } from '../ui/components/Card'
import { Divider } from '../ui/components/Layout'
import { Switch } from '../ui/choices/Choices'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { TextField } from '../ui/fields/TextField'
import layout from './Containers.module.scss'
import choice from './ChoiceSamples.module.scss'
import styles from './SelectionSamples.module.scss'

type Sample = { zh: boolean }

function settings(zh: boolean) {
  return zh
    ? [
        ['自动切换壁纸', '按指定的时间间隔更换背景图片。'],
        ['离线缓存', '保留最近用过的壁纸，方便离线访问。'],
        ['显示图片名称', '在图库缩略图下显示文件名。'],
        ['隐藏已使用图片', '浏览时跳过已经用过的壁纸。'],
      ]
    : [
        ['Rotate wallpapers', 'Change the background at a regular interval.'],
        ['Offline cache', 'Keep recent wallpapers available offline.'],
        ['Show image names', 'Show filenames below gallery thumbnails.'],
        ['Hide used images', 'Skip previously used wallpapers when browsing.'],
      ]
}

function Surfaces({ zh }: Sample) {
  function sample(name: string) {
    return (
      <div>
        <h3 className={layout.label}>{name}</h3>
        <Switch size="sm" label={zh ? '显示名称' : 'Show names'} />
        <Switch size="sm" label={zh ? '显示预览' : 'Previews'} defaultChecked />
        <SegmentedControl
          label={name}
          layout="equal"
          size="sm"
          options={[
            { value: 'fit', label: zh ? '适应' : 'Fit' },
            { value: 'fill', label: zh ? '填充' : 'Fill' },
          ]}
        />
      </div>
    )
  }
  return (
    <>
      <h2>{zh ? '不同表面' : 'Surfaces'}</h2>
      <div className={choice.surfaces}>
        <div className={choice.panel} data-surface="canvas">
          {sample('Canvas')}
        </div>
        <Card>{sample('Subtle')}</Card>
        <Card variant="surface">{sample('Surface')}</Card>
        <Card variant="outline">{sample('Outline')}</Card>
        <div className={choice.panel} data-surface="elevated">
          {sample('Elevated')}
        </div>
      </div>
    </>
  )
}

const initial = [true, false, true, false]

export function SwitchSamples({ zh }: Sample) {
  const [values, setValues] = useState(initial)
  return (
    <article className={layout.page}>
      <h1>Switch</h1>
      <div className={styles.bar}>
        <h2 className={styles.heading}>{zh ? '开启颜色对照' : 'On colors'}</h2>
        <ActionRow>
          <Button size="sm" onClick={() => setValues(initial.map(() => true))}>
            {zh ? '全部开启' : 'All on'}
          </Button>
          <Button size="sm" onClick={() => setValues(initial.map(() => false))}>
            {zh ? '全部关闭' : 'All off'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setValues(initial)}>
            {zh ? '重置' : 'Reset'}
          </Button>
        </ActionRow>
      </div>
      <p className={choice.note}>
        {zh
          ? '两侧同步切换，仅用于本页预览，不保存设置。'
          : 'Both columns switch together. These examples stay on this page.'}
      </p>
      <div className={styles.two}>
        {['A · Neutral', 'B · Brand'].map((title, i) => (
          <section aria-label={title} className={i ? styles.brand : undefined} key={title}>
            <h3 className={styles.heading}>{title}</h3>
            {settings(zh).map(([label, description], index) => (
              <Fragment key={index}>
                {index > 0 && <Divider decorative subtle />}
                <Switch
                  className={styles.setting}
                  label={label}
                  description={description}
                  checked={values[index]}
                  onCheckedChange={checked =>
                    setValues(prev => prev.map((v, j) => (j === index ? checked : v)))
                  }
                />
              </Fragment>
            ))}
          </section>
        ))}
      </div>
      <h2>{zh ? '尺寸与状态' : 'Sizes and states'}</h2>
      <div className={styles.states}>
        {(['sm', 'md'] as const).map(size => (
          <div key={size}>
            <strong>
              {size.toUpperCase()} · {size === 'sm' ? '28 × 16' : '32 × 18'}
            </strong>
            <Switch size={size} aria-label={size + (zh ? ' 离线缓存' : ' offline cache')} />
            <Switch size={size} label={zh ? '显示标题' : 'Show titles'} defaultChecked />
          </div>
        ))}
        <div>
          <strong>{zh ? '禁用' : 'Disabled'}</strong>
          <Switch disabled aria-label={zh ? '隐藏日期' : 'Hide date'} />
          <Switch disabled defaultChecked label={zh ? '显示日期' : 'Show date'} />
        </div>
        <div>
          <strong>{zh ? '只读' : 'Read-only'}</strong>
          <Switch readOnly aria-label={zh ? '显示来源' : 'Show source'} />
          <Switch readOnly defaultChecked label={zh ? '显示作者' : 'Show author'} />
        </div>
      </div>
      <Surfaces zh={zh} />
    </article>
  )
}

function DisplaySettings({ zh }: Sample) {
  const [result, setResult] = useState('')
  const modes = zh ? ['填充', '适应', '原始'] : ['Fill', 'Fit', 'Original']
  return (
    <form
      className={styles.settings}
      onReset={() => setResult('')}
      onChange={() => setResult('')}
      onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        const n = data.getAll('features').length
        setResult(modes[Number(data.get('mode'))] + ' · ' + n + (zh ? ' 项开启' : ' enabled'))
      }}
    >
      <Card>
        <strong>{zh ? '壁纸显示示例' : 'Wallpaper preview settings'}</strong>
        <SegmentedControl
          name="mode"
          label={zh ? '壁纸模式' : 'Wallpaper mode'}
          layout="equal"
          defaultValue="1"
          options={modes.map((label, i) => ({ value: String(i), label }))}
        />
        <Divider decorative />
        <div>
          {settings(zh)
            .slice(0, 3)
            .map(([label, description], i) => (
              <Switch
                key={i}
                name="features"
                value={String(i)}
                label={label}
                description={i === 0 ? description : undefined}
                className={styles.setting}
                defaultChecked={i === 0}
              />
            ))}
        </div>
        <ActionRow>
          <Button type="reset" variant="ghost">
            {zh ? '重置' : 'Reset'}
          </Button>
          <Button type="submit">{zh ? '应用示例' : 'Apply example'}</Button>
          <output>{result}</output>
        </ActionRow>
      </Card>
    </form>
  )
}

export function SegmentSamples({ zh }: Sample) {
  const options = [
    { value: 'all', label: zh ? '全部' : 'All' },
    { value: 'images', label: zh ? '图片' : 'Images' },
    { value: 'folders', label: zh ? '文件夹' : 'Folders' },
  ] as const
  const [filter, setFilter] = useState<(typeof options)[number]['value']>('images')
  const [contact, setContact] = useState<(typeof options)[number]['value']>('all')
  const appearance = [
    { value: 'system', label: zh ? '自动' : 'Auto', icon: <MonitorIcon /> },
    { value: 'light', label: zh ? '浅色' : 'Light', icon: <SunIcon /> },
    { value: 'dark', label: zh ? '深色' : 'Dark', icon: <MoonIcon /> },
  ]
  return (
    <article className={layout.page}>
      <h1>SegmentedControl</h1>
      <h2>{zh ? '尺寸与对齐' : 'Sizes and alignment'}</h2>
      <div className={styles.sizes}>
        {(['sm', 'md', 'lg'] as const).map(size => (
          <div className={styles.size} key={size}>
            <strong>{size.toUpperCase()}</strong>
            <SegmentedControl
              size={size}
              label={size + (zh ? ' 资源类型' : ' resource type')}
              value={filter}
              onValueChange={setFilter}
              options={options}
            />
            <TextField
              className={styles.name}
              label={size + (zh ? ' 名称' : ' name')}
              hideLabel
              size={size}
              placeholder={zh ? '资源名称' : 'Resource name'}
            />
            <Button size={size} onClick={() => setFilter('all')}>
              {zh ? '全部' : 'Show all'}
            </Button>
          </div>
        ))}
      </div>
      <div className={styles.two}>
        <section className={styles.stack}>
          <h2 className={styles.heading}>{zh ? '按内容排列' : 'Content'}</h2>
          <SegmentedControl
            label={zh ? '图库浏览方式' : 'Gallery view'}
            options={[
              { value: 'grid', icon: <GridFourIcon />, 'aria-label': zh ? '网格' : 'Grid' },
              { value: 'list', icon: <ListIcon />, 'aria-label': zh ? '列表' : 'List' },
            ]}
          />
          <SegmentedControl label={zh ? '外观示例' : 'Appearance example'} options={appearance} />
          <SegmentedControl
            label={zh ? '资源范围' : 'Scope'}
            options={[
              options[0],
              { ...options[1], disabled: true },
              options[2],
              { value: 'shared', label: zh ? '共享资源' : 'Shared resources' },
            ]}
          />
        </section>
        <section className={styles.stack}>
          <h2 className={styles.heading}>{zh ? '等宽排列' : 'Equal'}</h2>
          <SegmentedControl
            label={zh ? '排序方式' : 'Sort order'}
            layout="equal"
            options={[
              { value: 'new', label: zh ? '最近添加' : 'Recently added' },
              { value: 'file', label: zh ? '文件名称' : 'Filename' },
              { value: 'size', label: zh ? '文件大小' : 'File size' },
            ]}
          />
          <SegmentedControl
            label={zh ? '选中项禁用' : 'Disabled selection'}
            layout="equal"
            defaultValue="images"
            options={[options[0], { ...options[1], disabled: true }, options[2]]}
          />
          <SegmentedControl
            label={zh ? '整组禁用' : 'Disabled group'}
            layout="equal"
            disabled
            defaultValue="folders"
            options={options}
          />
        </section>
      </div>
      <h2>{zh ? '选中滑块' : 'Selection indicator'}</h2>
      <div className={styles.two}>
        {[zh ? '无阴影' : 'No shadow', zh ? '轻微接触阴影 · 仅浅色' : 'Contact shadow · Light only'].map(
          (label, i) => (
            <div key={label} className={i ? styles.contact : undefined}>
              <h3 className={layout.label}>{label}</h3>
              <SegmentedControl label={label} options={options} value={contact} onValueChange={setContact} />
            </div>
          ),
        )}
      </div>
      <Surfaces zh={zh} />
      <h2>{zh ? '局部设置' : 'Local settings'}</h2>
      <DisplaySettings zh={zh} />
    </article>
  )
}
