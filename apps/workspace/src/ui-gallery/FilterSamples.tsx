import { useState, type ReactNode } from 'react'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { MinusIcon } from '@phosphor-icons/react/dist/csr/Minus'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { Button, IconButton } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Card } from '../ui/components/Card'
import { Slider } from '../ui/choices/Slider'
import { FilterChip } from '../ui/choices/FilterChip'
import layout from './Containers.module.scss'
import styles from './FilterSamples.module.scss'

type Sample = { zh: boolean }

function SurfaceExamples({ zh, children }: Sample & { children: ReactNode }) {
  const sample = (name: string) => (
    <div>
      <h3 className={layout.label}>{name}</h3>
      {children}
    </div>
  )
  return (
    <>
      <h2>{zh ? '不同表面' : 'Surfaces'}</h2>
      <div className={styles.surfaces}>
        <div className={styles.panel} data-surface="canvas">
          {sample('Canvas')}
        </div>
        <Card>{sample('Subtle')}</Card>
        <Card variant="surface">{sample('Surface')}</Card>
        <div className={styles.panel} data-surface="elevated">
          {sample('Elevated')}
        </div>
      </div>
    </>
  )
}

const initial = [160, 125, 80, 20]
const percent = (n: number) => n + '%'
const factor = (n: number) => n.toFixed(2) + '×'

function Zoom({ zh }: Sample) {
  const [scale, setScale] = useState(1.25)
  const [applied, setApplied] = useState(1.25)
  function adjust(next: number) {
    setScale(next)
    setApplied(next)
  }
  return (
    <section>
      <h2>{zh ? '行内缩放' : 'Inline zoom'}</h2>
      <ActionRow className={styles.tools}>
        <IconButton
          aria-label={zh ? '缩小' : 'Zoom out'}
          disabled={scale <= 0.5}
          onClick={() => adjust(scale - 0.25)}
        >
          <MinusIcon />
        </IconButton>
        <Slider
          aria-label={zh ? '预览缩放' : 'Preview zoom'}
          layout="inline"
          min={0.5}
          max={3}
          step={0.25}
          value={scale}
          onValueChange={setScale}
          onValueCommitted={setApplied}
          formatValue={factor}
        />
        <IconButton
          aria-label={zh ? '放大' : 'Zoom in'}
          disabled={scale >= 3}
          onClick={() => adjust(scale + 0.25)}
        >
          <PlusIcon />
        </IconButton>
        <Button onClick={() => adjust(1)}>{zh ? '原始' : 'Actual size'}</Button>
      </ActionRow>
      <p className={layout.meta}>
        {zh ? '上次完成调节' : 'Last committed'} · {factor(applied)}
      </p>
    </section>
  )
}

export function SliderSamples({ zh }: Sample) {
  const [values, setValues] = useState(initial)
  const params = [
    {
      label: zh ? '缩略图尺寸' : 'Thumbnail size',
      min: 64,
      max: 320,
      step: 8,
      formatValue: (n: number) => n + ' px',
    },
    { label: zh ? '缩放' : 'Zoom', min: 25, max: 200, step: 5, formatValue: percent },
    { label: zh ? '亮度' : 'Brightness', min: 0, max: 100, step: 1, formatValue: percent },
    { label: zh ? '模糊' : 'Blur', min: 0, max: 100, step: 1, formatValue: percent },
  ]
  return (
    <article className={layout.page}>
      <h1>Slider</h1>
      <div className={styles.bar}>
        <h2>{zh ? '同步调节' : 'Linked values'}</h2>
        <Button variant="ghost" size="sm" onClick={() => setValues(initial)}>
          {zh ? '重置' : 'Reset'}
        </Button>
      </div>
      <div className={styles.pair}>
        {['A · Neutral', 'B · Brand'].map((title, i) => (
          <section key={title} aria-label={title} className={i ? styles.brand : undefined}>
            <h3>{title}</h3>
            {params.map((item, j) => (
              <Slider
                key={j}
                {...item}
                size={j < 2 ? 'md' : 'sm'}
                value={values[j]}
                onValueChange={next => setValues(prev => prev.map((n, k) => (k === j ? next : n)))}
              />
            ))}
          </section>
        ))}
      </div>
      <div className={styles.pair}>
        <Zoom zh={zh} />
        <section>
          <h2>{zh ? '尺寸与数值' : 'Sizes and values'}</h2>
          <Slider
            layout="inline"
            size="sm"
            label="SM"
            icon={<MagnifyingGlassIcon />}
            defaultValue={0.75}
            min={0}
            max={1}
            step={0.01}
            format={{ style: 'percent' }}
          />
          <Slider
            layout="inline"
            label={zh ? 'MD · 隐藏数值' : 'MD · Hidden value'}
            showValue={false}
            defaultValue={40}
          />
        </section>
      </div>
      <form onSubmit={event => event.preventDefault()}>
        <div className={styles.bar}>
          <h2>{zh ? '状态与端点' : 'States and limits'}</h2>
          <Button variant="ghost" size="sm" type="reset">
            {zh ? '恢复初始值' : 'Restore values'}
          </Button>
        </div>
        <div className={styles.surfaces}>
          <Slider label={zh ? '最小值' : 'Minimum'} name="low" />
          <Slider label={zh ? '最大值' : 'Maximum'} name="high" defaultValue={100} />
          <Slider label={zh ? '只读' : 'Read-only'} name="locked" defaultValue={68} readOnly />
          <Slider label={zh ? '禁用' : 'Disabled'} name="inactive" defaultValue={48} disabled />
        </div>
      </form>
      <SurfaceExamples zh={zh}>
        <Slider
          label={zh ? '图片亮度' : 'Image brightness'}
          size="sm"
          defaultValue={64}
          formatValue={percent}
        />
      </SurfaceExamples>
    </article>
  )
}

function SourceChips({ zh }: Sample) {
  const [images, setImages] = useState(true)
  const [folders, setFolders] = useState(false)
  return (
    <ActionRow>
      <FilterChip
        label={zh ? '图片' : 'Images'}
        icon={<ImageIcon />}
        size="sm"
        selected={images}
        onSelect={() => setImages(!images)}
      />
      <FilterChip
        label={zh ? '文件夹' : 'Folders'}
        icon={<FolderIcon />}
        size="sm"
        selected={folders}
        onSelect={() => setFolders(!folders)}
      />
    </ActionRow>
  )
}

const defaults = [0, 3, 4, 7, 8]

export function FilterChipSamples({ zh }: Sample) {
  const [selected, setSelected] = useState(defaults)
  const [showLong, setShowLong] = useState(true)
  const [archive, setArchive] = useState(false)
  const labels = zh
    ? ['横屏', '竖屏', '正方形', '官方', '社区', '私人', '本地', 'Wolf', '4K']
    : ['Landscape', 'Portrait', 'Square', 'Official', 'Community', 'Private', 'Local', 'Wolf', '4K']
  const removeLabel = (label: string) => (zh ? '移除筛选条件 ' + label : 'Remove filter ' + label)
  const long = zh
    ? '来自海岸与山林的摄影记录 · Winter landscapes and wildlife 2026'
    : 'Winter landscapes and wildlife · Pacific Northwest photography 2026'
  const toggle = (index: number) =>
    setSelected(prev => (prev.includes(index) ? prev.filter(n => n !== index) : [...prev, index]))
  const chip = (index: number) => (
    <FilterChip
      key={index}
      label={labels[index]}
      selected={selected.includes(index)}
      onSelect={() => toggle(index)}
      size={index < 3 ? 'md' : 'sm'}
      disabled={index === 6}
    />
  )
  return (
    <article className={layout.page}>
      <h1>FilterChip</h1>
      <div className={styles.bar}>
        <h2>{zh ? '同步筛选' : 'Linked filters'}</h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setSelected(defaults)
            setShowLong(true)
            setArchive(false)
          }}
        >
          {zh ? '恢复示例' : 'Restore example'}
        </Button>
      </div>
      <div className={styles.pair}>
        {['A · Neutral', 'B · Brand Soft'].map((title, i) => (
          <section key={title} className={i ? styles.brand : undefined} aria-label={title}>
            <h3>{title}</h3>
            <h4>{zh ? '图片方向' : 'Orientation'} · MD</h4>
            <ActionRow>{[0, 1, 2].map(chip)}</ActionRow>
            <h4>{zh ? '来源' : 'Source'} · SM</h4>
            <ActionRow>{[3, 4, 5, 6].map(chip)}</ActionRow>
            <h4>{zh ? '已生效筛选' : 'Applied filters'}</h4>
            <ActionRow>
              {selected.map(n => (
                <FilterChip
                  key={n}
                  label={labels[n]}
                  removeLabel={removeLabel(labels[n])}
                  onRemove={() => toggle(n)}
                />
              ))}
              {!selected.length && <span className={layout.meta}>{zh ? '未设置条件' : 'No filters'}</span>}
            </ActionRow>
          </section>
        ))}
      </div>
      <div className={styles.pair}>
        <section>
          <h2>{zh ? '图标与禁用' : 'Icons and disabled states'}</h2>
          <SourceChips zh={zh} />
          <ActionRow>
            <FilterChip label={zh ? '未归档' : 'Unarchived'} selected disabled onSelect={() => {}} />
            <FilterChip size="sm" label="RAW" disabled removeLabel={removeLabel('RAW')} onRemove={() => {}} />
          </ActionRow>
        </section>
        <section>
          <h2>{zh ? '窄容器与长文本' : 'Narrow layout and long labels'}</h2>
          <ActionRow className={styles.narrow}>
            <FilterChip
              label={
                zh
                  ? '山林与海岸 · Pacific Northwest wildlife archive'
                  : 'Pacific Northwest wildlife archive · 山林与海岸'
              }
              selected={archive}
              onSelect={() => setArchive(!archive)}
            />
            {showLong && (
              <FilterChip label={long} removeLabel={removeLabel(long)} onRemove={() => setShowLong(false)} />
            )}
          </ActionRow>
        </section>
      </div>
      <SurfaceExamples zh={zh}>
        <SourceChips zh={zh} />
      </SurfaceExamples>
    </article>
  )
}
