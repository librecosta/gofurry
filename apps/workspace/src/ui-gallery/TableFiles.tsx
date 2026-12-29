import type { ReactNode } from 'react'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { IconButton } from '../ui/actions/Actions'
import { Checkbox } from '../ui/choices/Choices'
import { Badge, StatusDot } from '../ui/display/Badge'
import {
  Table,
  TableHeaderCell as Header,
  TableCell as Cell,
  TableText,
  TableSortHeader as Sort,
  TableRow,
  type TableProps,
} from '../ui/display/Table'
import { Skeleton } from '../ui/feedback/Loading'
import { useToast } from '../ui/feedback/Toast'
import { Menu, MenuItem, MenuSeparator } from '../ui/floating/Menu'
import type { useFileSelection } from './FileSelectionSample'
import { files } from './previews/files'
import type { SampleSort } from './useSampleSort'
import styles from './TableSamples.module.scss'

export const resources = [0, 1, 2].flatMap(batch =>
  files.map((file, index) => {
    const timestamp = Date.parse(file.date) - batch * 32 * 86400000
    return {
      ...file,
      id: file.id + '-' + batch,
      name: batch
        ? file.name.replace(/\.[^.]+$/, ' — ' + (batch === 1 ? 'Studio' : 'Original') + '$&')
        : file.name,
      date: new Date(timestamp).toISOString().slice(0, 10),
      timestamp,
      processing: index === 6 && batch === 0,
    }
  }),
)

type File = (typeof resources)[number]
export function sortedFiles(rows: File[], sort: SampleSort) {
  const value = (file: File) =>
    sort.field === 'date' ? file.timestamp : sort.field === 'byteSize' ? file.byteSize : file.name
  return [...rows].sort((a, b) => sort.compare(value(a), value(b)))
}

type Props = {
  zh: boolean
  size: TableProps['size']
  sort: SampleSort
  rows: File[]

  busy?: boolean
  loading?: boolean
  state?: ReactNode
} & (
  { selection: ReturnType<typeof useFileSelection>; scope: string } | { selection?: undefined; scope?: never }
)

export function TableFiles({ zh, size, sort, rows, selection, scope, busy, loading, state }: Props) {
  const toast = useToast()
  const actions = zh ? ['查看详情', '复制名称', '移动到'] : ['View details', 'Copy name', 'Move to']
  const remove = zh ? '删除' : 'Delete'
  const count = selection?.selected.length ?? 0
  const eligible = selection?.available.length ?? 0
  const all = eligible > 0 && count === eligible
  const thumb = size === 'sm' ? 24 : size === 'lg' ? 32 : 28
  const pin = selection ? 'start' : undefined
  const end = selection ? 'end' : undefined
  const sortDisabled = busy || !rows.length
  return (
    <Table
      caption={zh ? '文件资源' : 'Files'}
      hideCaption
      size={size}
      aria-busy={busy}
      className={selection ? styles.resourceTable : undefined}
      stickyHeader={!!selection}
      maxBlockSize={selection ? 'min(436px, 60vh)' : undefined}
      minInlineSize={selection ? 'var(--resource-width, 960px)' : 840}
    >
      <colgroup>
        {selection && <col style={{ width: 40 }} />}
        <col />
        <col style={{ width: 90 }} />
        <col style={{ width: 136 }} />
        <col style={{ width: 112 }} />
        <col style={{ width: 156 }} />
        {selection && <col style={{ width: 132 }} />}
        <col style={{ width: 76 }} />
      </colgroup>
      <thead>
        <tr>
          {selection && (
            <Header className={styles.check} sticky="start" align="center">
              <Checkbox
                size="sm"
                aria-label={scope}
                checked={all}
                indeterminate={count > 0 && !all}
                disabled={!eligible}
                onCheckedChange={() => selection.selectAll(!all)}
              />
            </Header>
          )}
          <Sort sticky={pin} className={styles.name} disabled={sortDisabled} {...sort.header('name')}>
            {zh ? '名称' : 'Name'}
          </Sort>
          <Header>{zh ? '格式' : 'Format'}</Header>
          <Header>{zh ? '图片尺寸' : 'Dimensions'}</Header>
          <Sort disabled={sortDisabled} align="end" {...sort.header('byteSize', 'desc')}>
            {zh ? '文件大小' : 'File size'}
          </Sort>
          <Sort disabled={sortDisabled} {...sort.header('date', 'desc')}>
            {zh ? '添加时间' : 'Date added'}
          </Sort>
          {selection && <Header>{zh ? '状态' : 'Status'}</Header>}
          <Header align="center" sticky={end}>
            {zh ? '操作' : 'Actions'}
          </Header>
        </tr>
      </thead>
      <tbody>
        {loading ? (
          Array.from({ length: 10 }, (_, i) => (
            <tr aria-hidden="true" key={i}>
              <Cell className={styles.check} sticky="start">
                <Skeleton shape="block" width={14} height={14} radius="xs" />
              </Cell>
              <Cell className={styles.name} sticky="start">
                <div className={styles.identity}>
                  <Skeleton shape="block" width={thumb} height={thumb} radius="xs" />
                  <Skeleton width={['66%', '47%', '85%'][i % 3]} />
                </div>
              </Cell>
              {[40, 78, 50, 80, 68, 18].map(n => (
                <Cell key={n} sticky={n === 18 ? 'end' : undefined}>
                  <Skeleton width={n} />
                </Cell>
              ))}
            </tr>
          ))
        ) : state ? (
          <tr>
            <Cell colSpan={8}>
              <div className={styles.state}>{state}</div>
            </Cell>
          </tr>
        ) : (
          rows.map(file => {
            const { name, id, date, src, width, height, bytes, disabled } = file
            const more = (zh ? '更多操作 ' : 'More actions for ') + name
            const report = (action: string) =>
              toast.show({ id: 'table', message: (zh ? '演示 · ' : 'Demo · ') + action + ' · ' + name })
            const checked = selection?.picked.has(id)
            const identity = (
              <>
                <img src={src} width={thumb} height={thumb} alt="" />
                <TableText>{name}</TableText>
              </>
            )
            return (
              <TableRow selected={checked} key={id}>
                {selection && (
                  <Cell className={styles.check} align="center" sticky="start">
                    <Checkbox
                      size="sm"
                      checked={checked}
                      disabled={disabled}
                      aria-label={(zh ? '选择 ' : 'Select ') + name}
                      onCheckedChange={(_, details) =>
                        selection.choose(file, details.event instanceof MouseEvent && details.event.shiftKey)
                      }
                    />
                  </Cell>
                )}
                <Header scope="row" className={styles.name} sticky={pin}>
                  {selection ? (
                    <button
                      className={styles.identity}
                      type="button"
                      disabled={busy || (selection.selecting && disabled)}
                      aria-pressed={selection.selecting ? checked : undefined}
                      onClick={event => {
                        if (selection.selecting || event.ctrlKey || event.metaKey || event.shiftKey)
                          selection.choose(file, event.shiftKey)
                        else report(zh ? '已打开' : 'Opened')
                      }}
                    >
                      {identity}
                    </button>
                  ) : (
                    <div className={styles.identity}>{identity}</div>
                  )}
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
                {selection && (
                  <Cell overflow="nowrap">
                    <StatusDot size="sm" tone={file.processing ? 'info' : 'neutral'}>
                      {disabled
                        ? zh
                          ? '只读'
                          : 'Read only'
                        : file.processing
                          ? zh
                            ? '处理中'
                            : 'Processing'
                          : zh
                            ? '已同步'
                            : 'Synced'}
                    </StatusDot>
                  </Cell>
                )}
                <Cell align="center" sticky={end}>
                  <Menu
                    align="end"
                    label={more}
                    trigger={
                      <IconButton disabled={busy} size={size === 'sm' ? 'xs' : 'sm'} aria-label={more}>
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
              </TableRow>
            )
          })
        )}
      </tbody>
    </Table>
  )
}
