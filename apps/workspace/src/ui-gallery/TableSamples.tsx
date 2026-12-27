import { useState } from 'react'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Card } from '../ui/components/Card'
import { Avatar } from '../ui/display/Avatar'
import { StatusDot } from '../ui/display/Badge'
import {
  Table,
  TableHeaderCell as Header,
  TableCell as Cell,
  TableText,
  TableSortHeader as Sort,
  type TableProps,
} from '../ui/display/Table'
import { TagGroup } from '../ui/display/Tag'
import { UsageBar } from '../ui/feedback/Progress'
import { ToastProvider } from '../ui/feedback/Toast'
import { bytes } from '../features/gallery/uploads/bytes'
import { Select } from '../ui/fields/Select'
import { ResourceTableSample } from './ResourceTableSample'
import { resources, sortedFiles, TableFiles } from './TableFiles'
import { useSampleSort, type SampleSort } from './useSampleSort'
import { members } from './previews/members'
import layout from './Containers.module.scss'
import styles from './TableSamples.module.scss'

type Scene = 'files' | 'log' | 'storage'
type Density = NonNullable<TableProps['size']>
type Sample = { zh: boolean; size: Density }
type Surface = 'page' | 'card' | 'secondary' | 'narrow'
type View = 'resources' | 'comparison' | 'details'
type Comparison = Sample & { sort: SampleSort }

const activity = [
  ['10:42:16', 0, '上传图片', 'Upload image', resources[0].name, 'done'],
  ['10:41:02', 1, '移动文件夹', 'Move folder', 'Desktop / Wallpapers', 'done'],
  ['10:38:24', 2, '修改标签', 'Edit tags', resources[4].name, 'pending'],
  ['10:37:09', 3, '创建文件夹', 'Create folder', 'Polar night', 'done'],
  ['10:36:52', 0, '重命名', 'Rename', resources[5].name, 'done'],
  ['10:34:13', 1, '删除图片', 'Delete image', resources[1].name, 'failed'],
  ['10:32:51', 4, '上传图片', 'Upload image', resources[6].name, 'done'],
  ['10:30:25', 3, '修改标签', 'Edit tags', resources[3].name, 'done'],
  ['10:29:06', 5, '重命名', 'Rename', resources[7].name, 'done'],
  ['10:26:40', 2, '创建文件夹', 'Create folder', '雪原 / 冬季参考', 'done'],
  ['10:25:08', 0, '移动文件夹', 'Move folder', 'Reference / 2026', 'done'],
  ['10:21:54', 5, '上传图片', 'Upload image', resources[2].name, 'done'],
] as const

function Log({ zh, size, sort }: Comparison) {
  const value = (row: (typeof activity)[number]) =>
    sort.field === 'time'
      ? Date.parse('2026-12-21T' + row[0] + 'Z')
      : sort.field === 'actor'
        ? members[row[1]].name
        : row[4]
  const rows = [...activity].sort((a, b) => sort.compare(value(a), value(b)))
  const states = {
    done: zh ? '已完成' : 'Completed',
    pending: zh ? '处理中' : 'Processing',
    failed: zh ? '失败' : 'Failed',
  }
  return (
    <Table caption={zh ? '操作记录' : 'Activity log'} hideCaption size={size} minInlineSize={750}>
      <colgroup>
        <col style={{ width: 112 }} />
        <col style={{ width: 155 }} />
        <col style={{ width: 148 }} />
        <col />
        <col style={{ width: 132 }} />
      </colgroup>
      <thead>
        <tr>
          <Sort {...sort.header('time', 'desc')}>{zh ? '时间' : 'Time'}</Sort>
          <Sort {...sort.header('actor')}>{zh ? '操作人' : 'Actor'}</Sort>
          <Header>{zh ? '操作内容' : 'Action'}</Header>
          <Sort {...sort.header('target')}>{zh ? '目标资源' : 'Resource'}</Sort>
          <Header>{zh ? '状态' : 'Status'}</Header>
        </tr>
      </thead>
      <tbody>
        {rows.map(([time, member, cn, en, target, status]) => {
          const { name, avatar } = members[member]
          return (
            <tr key={time}>
              <Cell overflow="nowrap">
                <time dateTime={time}>{time}</time>
              </Cell>
              <Cell>
                <div className={styles.identity}>
                  <Avatar size="xs" avatar={avatar} />
                  <TableText>{name}</TableText>
                </div>
              </Cell>
              <Cell overflow="nowrap">{zh ? cn : en}</Cell>
              <Cell overflow="truncate">{target}</Cell>
              <Cell overflow="nowrap">
                <StatusDot
                  size="sm"
                  tone={status === 'failed' ? 'danger' : status === 'pending' ? 'info' : 'neutral'}
                >
                  {states[status]}
                </StatusDot>
              </Cell>
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}

const storage = [
  ['WebP', 1216, 1840],
  ['PNG', 560, 1080],
  ['JPEG', 372, 600],
  ['AVIF', 190, 320],
  ['GIF', 48, 160],
] as const
const fileCount = storage.reduce((sum, [, count]) => sum + count, 0)
const volume = storage.reduce((sum, [, , amount]) => sum + amount, 0)
function Storage({ zh, size, sort }: Comparison) {
  const value = (row: (typeof storage)[number]) =>
    sort.field === 'type' ? row[0] : sort.field === 'count' ? row[1] : row[2]
  const rows = [...storage].sort((a, b) => sort.compare(value(a), value(b)))
  const locale = zh ? 'zh' : 'en'
  const amount = (mb: number) => bytes(mb * 1e6, locale)
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format
  return (
    <Table
      caption={zh ? '示例文件的存储构成' : 'Storage breakdown of sample files'}
      size={size}
      minInlineSize={620}
    >
      <colgroup>
        <col style={{ width: '20%' }} />
        <col style={{ width: '17%' }} />
        <col style={{ width: '21%' }} />
        <col style={{ width: '18%' }} />
        <col />
      </colgroup>
      <thead>
        <tr>
          <Sort {...sort.header('type')}>{zh ? '资源类型' : 'File type'}</Sort>
          <Sort align="end" {...sort.header('count', 'desc')}>
            {zh ? '文件数量' : 'Files'}
          </Sort>
          <Sort align="end" {...sort.header('byteSize', 'desc')}>
            {zh ? '已用空间' : 'Size'}
          </Sort>
          <Header align="end">{zh ? '空间占比' : 'Share'}</Header>
          <Header>{zh ? '按体积分布' : 'By size'}</Header>
        </tr>
      </thead>
      <tbody>
        {rows.map(([format, count, mb]) => {
          const share = percent(mb / volume)
          return (
            <tr key={format}>
              <Header scope="row">{format}</Header>
              <Cell align="end" overflow="nowrap">
                {count.toLocaleString(locale)}
              </Cell>
              <Cell align="end" overflow="nowrap">
                {amount(mb)}
              </Cell>
              <Cell align="end" overflow="nowrap">
                {share}
              </Cell>
              <Cell>
                <UsageBar
                  size={size === 'sm' ? 'sm' : 'md'}
                  used={mb}
                  limit={volume}
                  tone="normal"
                  aria-label={format + (zh ? ' 空间占比' : ' share of storage')}
                  aria-valuetext={share}
                />
              </Cell>
            </tr>
          )
        })}
      </tbody>
      <tfoot>
        <tr>
          <Header scope="row">{zh ? '合计' : 'Total'}</Header>
          <Cell align="end" overflow="nowrap">
            {fileCount.toLocaleString(locale)}
          </Cell>
          <Cell align="end" overflow="nowrap">
            {amount(volume)}
          </Cell>
          <Cell align="end">{percent(1)}</Cell>
          <Cell />
        </tr>
      </tfoot>
    </Table>
  )
}

const source = 'https://example.org/art/NorthernLightsPanoramaWinterPhotographyCollection2026.webp'
const details = [
  [
    members[0],
    '北极狼的冬季肖像。拍摄于日落前的雪原边缘。',
    'Winter portrait of an Arctic wolf on the edge of the snowfield at sunset.',
    ['Wolf', 'Winter', 'Portrait', 'Arctic Wolf', 'Snow'],
  ],
  [members[4], source, source, ['Landscape', 'Aurora', 'Sky']],
  [
    members[2],
    '壁纸 / Desktop / 4K / 雪の森 · 冬の記憶.jpg',
    'Wallpapers / Desktop / 4K / 雪の森 · 冬の記憶.jpg',
    ['Forest', 'Snow', '冬季'],
  ],
] as const
function Details({ zh, size }: Sample) {
  return (
    <Table caption={zh ? '作品信息' : 'Work details'} hideCaption size={size} minInlineSize={704}>
      <colgroup>
        <col style={{ width: 218 }} />
        <col />
        <col style={{ width: 232 }} />
      </colgroup>
      <thead>
        <tr>
          <Header>{zh ? '作者' : 'Author'}</Header>
          <Header>{zh ? '说明与来源' : 'Notes and sources'}</Header>
          <Header>{zh ? '标签' : 'Tags'}</Header>
        </tr>
      </thead>
      <tbody>
        {details.map(([{ id, avatar, name, subtitle }, cn, en, tags]) => {
          return (
            <tr key={id}>
              <Header scope="row">
                <div className={styles.identity}>
                  <Avatar avatar={avatar} />
                  <div className={styles.person}>
                    <a href="#avatar">
                      <TableText>{name}</TableText>
                    </a>
                    <span>{subtitle}</span>
                  </div>
                </div>
              </Header>
              <Cell overflow="wrap">{zh ? cn : en}</Cell>
              <Cell>
                <TagGroup
                  size="sm"
                  items={tags.map(label => ({ id: label, label }))}
                  maxVisible={2}
                  locale={zh ? 'zh' : 'en'}
                />
              </Cell>
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}

const densities: Record<Scene, Density> = { files: 'md', log: 'sm', storage: 'md' }
function ComparisonTables({
  zh,
  size,
  scene,
  surface,
  width,
}: Sample & { scene: Scene; surface: Surface; width: string }) {
  const sort = useSampleSort(zh, scene === 'log' ? 'time' : scene === 'storage' ? 'count' : 'date')
  const props = { zh, size, sort }
  const sample =
    scene === 'log' ? (
      <Log {...props} />
    ) : scene === 'storage' ? (
      <Storage {...props} />
    ) : (
      <TableFiles {...props} rows={sortedFiles(resources.slice(0, 9), sort)} />
    )
  return ['A · Persistent', 'B · Contextual'].map((label, index) => (
    <section
      key={label}
      aria-label={label}
      className={index ? styles.contextual : undefined}
      style={{ maxInlineSize: width }}
    >
      <h2>{label}</h2>
      <SurfaceSample surface={surface}>{sample}</SurfaceSample>
    </section>
  ))
}

function SurfaceSample({ surface, children }: { surface: Surface; children: React.ReactNode }) {
  if (surface === 'card')
    return (
      <Card padding="none" className={styles.card}>
        {children}
      </Card>
    )
  return surface === 'secondary' ? <div data-surface="surface">{children}</div> : children
}

export function TableSamples({ zh }: { zh: boolean }) {
  const [view, setView] = useState<View>('resources')
  const [scene, setScene] = useState<Scene>('files')
  const [size, setSize] = useState<Density>('md')
  const [surface, setSurface] = useState<Surface>('page')
  const [narrow, setNarrow] = useState('640')
  const width = surface === 'narrow' ? narrow + 'px' : '100%'
  return (
    <ToastProvider
      label={zh ? '操作通知' : 'Notifications'}
      closeLabel={zh ? '关闭通知' : 'Dismiss notification'}
    >
      <article className={layout.page + ' ' + styles.page}>
        <h1>Table</h1>
        <div className={styles.controls}>
          <SegmentedControl
            size="sm"
            aria-label={zh ? '表格示例' : 'Table examples'}
            value={view}
            onValueChange={v => {
              setView(v)
              setSize(v === 'details' ? 'lg' : v === 'comparison' ? densities[scene] : 'md')
            }}
            options={[
              { value: 'resources', label: zh ? '资源表' : 'Resources' },
              { value: 'comparison', label: zh ? '排序图标' : 'Sort icons' },
              { value: 'details', label: zh ? '复合单元格' : 'Details' },
            ]}
          />
          <SegmentedControl
            size="sm"
            aria-label={zh ? '表面' : 'Surface'}
            value={surface}
            onValueChange={setSurface}
            options={[
              { value: 'page', label: zh ? '页面' : 'Page' },
              { value: 'card', label: zh ? '轻卡片' : 'Card' },
              { value: 'secondary', label: zh ? '次级表面' : 'Secondary' },
              { value: 'narrow', label: zh ? '窄容器' : 'Narrow' },
            ]}
          />
          {surface === 'narrow' && (
            <Select
              label={zh ? '容器宽度' : 'Container width'}
              hideLabel
              size="sm"
              width="content"
              options={['280', '320', '480', '640'].map(value => ({ value, label: value + ' px' }))}
              value={narrow}
              onValueChange={setNarrow}
            />
          )}
          <SegmentedControl
            size="sm"
            aria-label={zh ? '表格密度' : 'Table density'}
            value={size}
            onValueChange={setSize}
            options={[
              { value: 'sm', label: 'SM' },
              { value: 'md', label: 'MD' },
              { value: 'lg', label: 'LG' },
            ]}
          />
        </div>
        {view === 'comparison' ? (
          <>
            <SegmentedControl
              size="sm"
              aria-label={zh ? '表格场景' : 'Table example'}
              value={scene}
              onValueChange={value => {
                setScene(value)
                setSize(densities[value])
              }}
              options={[
                { value: 'files', label: zh ? '文件资源' : 'Files' },
                { value: 'log', label: zh ? '操作记录' : 'Activity log' },
                { value: 'storage', label: zh ? '存储统计' : 'Storage' },
              ]}
            />
            <ComparisonTables key={scene} {...{ zh, size, scene, surface, width }} />
          </>
        ) : (
          <section
            aria-label={view === 'resources' ? (zh ? '资源表' : 'Resources') : zh ? '复合单元格' : 'Details'}
            style={{ maxInlineSize: width }}
          >
            {view === 'resources' ? (
              <ResourceTableSample
                zh={zh}
                size={size}
                renderTable={table => <SurfaceSample surface={surface}>{table}</SurfaceSample>}
              />
            ) : (
              <SurfaceSample surface={surface}>
                <Details zh={zh} size={size} />
              </SurfaceSample>
            )}
          </section>
        )}
      </article>
    </ToastProvider>
  )
}
