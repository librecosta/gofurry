import { useState } from 'react'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { IconButton } from '../ui/actions/Actions'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Card } from '../ui/components/Card'
import { Avatar } from '../ui/display/Avatar'
import { Badge, StatusDot } from '../ui/display/Badge'
import {
  Table,
  TableHeaderCell as Header,
  TableCell as Cell,
  TableText,
  type TableProps,
} from '../ui/display/Table'
import { TagGroup } from '../ui/display/Tag'
import { UsageBar } from '../ui/feedback/Progress'
import { ToastProvider, useToast } from '../ui/feedback/Toast'
import { Menu, MenuItem, MenuSeparator } from '../ui/floating/Menu'
import { bytes } from '../features/gallery/uploads/bytes'
import { files } from './previews/files'
import { members } from './previews/members'
import layout from './Containers.module.scss'
import styles from './TableSamples.module.scss'

type Scene = 'files' | 'log' | 'storage' | 'details'
type Density = NonNullable<TableProps['size']>
type Sample = { zh: boolean; size: Density }
type Surface = 'page' | 'card' | 'secondary' | 'narrow'
const resources = files.slice(0, 9)

function Files({ zh, size }: Sample) {
  const toast = useToast()
  const actions = zh ? ['查看详情', '复制名称', '移动到'] : ['View details', 'Copy name', 'Move to']
  const remove = zh ? '删除' : 'Delete'
  return (
    <Table caption={zh ? '文件资源' : 'Files'} hideCaption size={size} minInlineSize={840}>
      <colgroup>
        <col />
        <col style={{ width: 90 }} />
        <col style={{ width: 136 }} />
        <col style={{ width: 112 }} />
        <col style={{ width: 156 }} />
        <col style={{ width: 76 }} />
      </colgroup>
      <thead>
        <tr>
          <Header>{zh ? '名称' : 'Name'}</Header>
          <Header>{zh ? '格式' : 'Format'}</Header>
          <Header>{zh ? '图片尺寸' : 'Dimensions'}</Header>
          <Header align="end">{zh ? '文件大小' : 'File size'}</Header>
          <Header>{zh ? '添加时间' : 'Date added'}</Header>
          <Header align="center">{zh ? '操作' : 'Actions'}</Header>
        </tr>
      </thead>
      <tbody>
        {resources.map(({ id, name, src, date, width, height, bytes }) => {
          const more = (zh ? '更多操作 ' : 'More actions for ') + name
          const report = (action: string) =>
            toast.show({ id: 'table', message: (zh ? '演示 · ' : 'Demo · ') + action + ' · ' + name })
          return (
            <tr key={id}>
              <Header scope="row">
                <div className={styles.identity}>
                  <img src={src} width={size === 'sm' ? 24 : size === 'lg' ? 32 : 28} alt="" />
                  <TableText>{name}</TableText>
                </div>
              </Header>
              <Cell>
                <Badge size="sm">{name.slice(name.lastIndexOf('.') + 1).toUpperCase()}</Badge>
              </Cell>
              <Cell overflow="nowrap">
                {width} × {height}
              </Cell>
              <Cell overflow="nowrap" align="end">
                {bytes}
              </Cell>
              <Cell overflow="nowrap">
                <time dateTime={date}>{date}</time>
              </Cell>
              <Cell align="center">
                <Menu
                  align="end"
                  label={more}
                  trigger={
                    <IconButton size={size === 'sm' ? 'xs' : 'sm'} aria-label={more}>
                      <DotsThreeIcon weight="bold" />
                    </IconButton>
                  }
                >
                  {actions.map(label => (
                    <MenuItem key={label} label={label} onClick={() => report(label)} />
                  ))}
                  <MenuSeparator />
                  <MenuItem label={remove} tone="danger" onClick={() => report(remove)} />
                </Menu>
              </Cell>
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}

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

function Log({ zh, size }: Sample) {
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
          <Header>{zh ? '时间' : 'Time'}</Header>
          <Header>{zh ? '操作人' : 'Actor'}</Header>
          <Header>{zh ? '操作内容' : 'Action'}</Header>
          <Header>{zh ? '目标资源' : 'Resource'}</Header>
          <Header>{zh ? '状态' : 'Status'}</Header>
        </tr>
      </thead>
      <tbody>
        {activity.map(([time, member, cn, en, target, status]) => {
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
function Storage({ zh, size }: Sample) {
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
          <Header>{zh ? '资源类型' : 'File type'}</Header>
          <Header align="end">{zh ? '文件数量' : 'Files'}</Header>
          <Header align="end">{zh ? '已用空间' : 'Size'}</Header>
          <Header align="end">{zh ? '空间占比' : 'Share'}</Header>
          <Header>{zh ? '按体积分布' : 'By size'}</Header>
        </tr>
      </thead>
      <tbody>
        {storage.map(([format, count, mb]) => {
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

const examples = { files: Files, log: Log, storage: Storage, details: Details }
const densities: Record<Scene, Density> = { files: 'md', log: 'sm', storage: 'md', details: 'lg' }

export function TableSamples({ zh }: { zh: boolean }) {
  const [scene, setScene] = useState<Scene>('files')
  const [size, setSize] = useState<Density>('md')
  const [surface, setSurface] = useState<Surface>('page')
  const Example = examples[scene]
  const sample = <Example zh={zh} size={size} />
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
        {['A · Plain Header', 'B · Subtle Header'].map((label, i) => (
          <section
            key={label}
            aria-label={label}
            className={i ? styles.tinted : undefined}
            data-width={surface === 'narrow' ? 'narrow' : undefined}
          >
            <h2>{label}</h2>
            {surface === 'card' ? (
              <Card padding="none" className={styles.card}>
                {sample}
              </Card>
            ) : surface === 'secondary' ? (
              <div data-surface="surface">{sample}</div>
            ) : (
              sample
            )}
          </section>
        ))}
      </article>
    </ToastProvider>
  )
}
