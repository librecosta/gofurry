import { ExportDialog } from '../resources/ExportDialog'
import { RetainedList } from '../resources/Trash'
import type { Source } from '../resources/resources'
import { Checkbox } from '../../ui/choices/Choices'
import { ToastProvider } from '../../ui/feedback/Toast'
import { follow } from '../../app/routes/navigation'
import { trashPath } from '../../app/routes/paths'
import { useEffect, useState } from 'react'
import { request, AccountError } from '@gofurry/account/client'
import type { Locale } from '../../i18n/preferences'
import { DataList, DataRow } from '../../ui/display/DataRow'
import { UsageBar } from '../../ui/feedback/Progress'
import { LoadingState } from '../../ui/feedback/Loading'
import { ErrorState } from '../../ui/feedback/States'
import { Button } from '../../ui/actions/Actions'
import type { Storage } from '../gallery/uploads/upload-queue'
import { bytes, remaining } from '../gallery/uploads/bytes'
import styles from './Settings.module.scss'

type Summary = Storage & {
  plan_count: number
  plan_bytes: number
  notice_day: number
  earliest_review?: string
  pending_phase: boolean
  trash_bytes: number
  trash_count: number
  total_count: number
  total_bytes: number
  folder_count: number
  tag_count: number
  protected_bytes: number
  protected_files: number
  protected_limit: number
}
export type StorageProps = { locale: Locale; tag: string; refresh: () => Promise<unknown>; revision: string }
export function StorageDetails({
  locale,
  tag,
  refresh,
  revision,
  manage,
}: StorageProps & { manage: boolean }) {
  const [includeTrash, include] = useState(false),
    [job, start] = useState<{ source: Source; metadata?: boolean }>(),
    [show, expand] = useState(false)
  const [data, set] = useState<Summary>(),
    [error, fail] = useState(false),
    [retry, again] = useState(0)
  useEffect(() => {
    const op = new AbortController()
    fail(false)
    const timer = setTimeout(
      () =>
        void request<Summary>('gallery/storage?summary=true', {
          headers: { 'X-GoFurry-Session': tag },
          signal: op.signal,
        })
          .then(value => {
            if (!op.signal.aborted) set(value)
          })
          .catch(reason => {
            if (op.signal.aborted) return
            if (
              reason instanceof AccountError &&
              (reason.status === 401 || reason.status === 403 || reason.message === 'session_changed')
            )
              void refresh()
            fail(true)
          }),
      revision ? 150 : 0,
    )
    return () => {
      clearTimeout(timer)
      op.abort()
    }
  }, [tag, retry, revision])
  useEffect(() => {
    const update = () => again(n => n + 1)
    window.addEventListener('focus', update)
    return () => window.removeEventListener('focus', update)
  }, [])
  const zh = locale === 'zh',
    format = new Intl.NumberFormat(locale).format
  useEffect(() => {
    if (!data?.next_reset) return
    const remaining = Date.parse(data.next_reset) - Date.now()
    if (remaining <= 0) return
    const timer = setTimeout(() => again(n => n + 1), remaining + 1000)
    return () => clearTimeout(timer)
  }, [data?.next_reset])
  if (error)
    return (
      <ErrorState
        heading="h2"
        title={zh ? '无法获取存储空间' : 'Could not load storage'}
        actions={<Button onClick={() => again(n => n + 1)}>{zh ? '重试' : 'Retry'}</Button>}
      />
    )
  if (!data) return <LoadingState centered label={zh ? '正在获取容量' : 'Loading storage'} />
  const { used_bytes: used, limit_bytes: limit, reserved_bytes: reserved, available_bytes: available } = data
  const protection = zh ? '优先保留' : 'Priority retention'
  function meter(label: string, amount: number, max: number, available = false, files = false) {
    const formatValue = files ? format : (n: number) => bytes(n, locale)
    const value = formatValue(amount) + ' / ' + formatValue(max)
    const left = available ? amount : max - amount
    const tone = left <= 0 ? 'full' : left <= max * 0.1 ? 'warning' : 'normal'
    return (
      <div className={styles.usage}>
        <div>
          <span>{label}</span>
          <strong className={tone === 'normal' ? undefined : tone === 'full' ? styles.full : styles.near}>
            {value}
          </strong>
        </div>
        <UsageBar
          aria-label={label}
          aria-valuetext={label + ' · ' + value}
          used={amount}
          limit={max}
          size="sm"
          tone={tone}
        />
      </div>
    )
  }
  const protectedUsage = (
    <>
      {meter(zh ? '已保护容量' : 'Protected storage', data.protected_bytes, data.protected_limit)}
      <DataList stackOnNarrow={false}>
        <DataRow label={zh ? '已保护图片' : 'Protected images'} align="end">
          {format(data.protected_files)}
        </DataRow>
      </DataList>
    </>
  )
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
  if (manage)
    return (
      <>
        <h2>{protection}</h2>
        <p className={styles.hint}>
          {zh
            ? '优先保留的图片仍占用存储空间，不参与长期超额清理。'
            : 'Protected images count toward storage and are excluded from long-term overage cleanup.'}
        </p>
        {protectedUsage}
        <h2>{zh ? '数据导出' : 'Export data'}</h2>
        <div className={styles.export}>
          <Checkbox
            label={zh ? '包含回收站' : 'Include trash'}
            checked={includeTrash}
            onCheckedChange={include}
          />
          <Button onClick={() => start({ source: { scope: 'all', include_trash: includeTrash } })}>
            {zh ? '导出全部数据' : 'Export all data'}
          </Button>
          <Button
            onClick={() => start({ source: { scope: 'all', include_trash: includeTrash }, metadata: true })}
          >
            {zh ? '仅导出元数据' : 'Export metadata only'}
          </Button>
          <Button
            disabled={!data.protected_files}
            onClick={() => start({ source: { scope: 'protected', include_trash: includeTrash } })}
          >
            {zh ? '导出优先保留内容' : 'Export protected images'}
          </Button>
        </div>
        {job && <ExportDialog tag={tag} locale={locale} {...job} close={() => start(undefined)} />}
        {data.over_since && used > limit && (
          <>
            <h2>{zh ? '存储空间已超额' : 'Over storage limit'}</h2>
            <DataList>
              <DataRow label={zh ? '已使用 / 当前容量' : 'Used / storage limit'} align="end">
                {bytes(used, locale)} / {bytes(limit, locale)}
              </DataRow>
              <DataRow label={zh ? '当前阶段' : 'Stage'} align="end">
                {data.pending_phase ? (zh ? '待清理' : 'Pending removal') : zh ? '宽限期' : 'Grace period'}
              </DataRow>
              <DataRow label={zh ? '超出容量' : 'Over limit by'} align="end">
                {bytes(used - limit, locale)}
              </DataRow>
              <DataRow label={zh ? '开始时间' : 'Since'} align="end">
                {date(data.over_since)}
              </DataRow>
              {data.notice_day >= 0 && (
                <DataRow label={zh ? '存储提醒' : 'Storage notice'} align="end">
                  {zh ? '超额第 ' + data.notice_day + ' 天' : 'Over limit · day ' + data.notice_day}
                </DataRow>
              )}
              <DataRow label={zh ? '预计清理' : 'Estimated removal'} align="end">
                {format(data.plan_count ?? 0)} · {bytes(data.plan_bytes ?? 0, locale)}
              </DataRow>
              {data.earliest_review && (
                <DataRow label={zh ? '最早复核时间' : 'Earliest review'} align="end">
                  {date(data.earliest_review)}
                </DataRow>
              )}
            </DataList>
            <p className={styles.hint}>
              {zh
                ? '自动永久清理未启用。释放空间后可继续上传，已有图片仍可下载。'
                : 'Automatic removal is off. Free up space to resume uploads. Downloads remain available.'}
            </p>
            {!!data.plan_count && (
              <>
                <div className={styles.export}>
                  <Button aria-expanded={show} onClick={() => expand(v => !v)}>
                    {zh ? '查看涉及资源' : 'View affected images'}
                  </Button>
                  <Button onClick={() => start({ source: { scope: 'plan' } })}>
                    {zh ? '导出涉及资源' : 'Export affected images'}
                  </Button>
                </div>
                {show && (
                  <ToastProvider
                    label={zh ? '存储提醒' : 'Storage notices'}
                    closeLabel={zh ? '关闭' : 'Close'}
                  >
                    <RetainedList tag={tag} locale={locale} plan refresh={() => again(n => n + 1)} />
                  </ToastProvider>
                )}
              </>
            )}
          </>
        )}
      </>
    )
  const capacity = zh ? '容量概览' : 'Capacity',
    summary = bytes(used, locale) + ' / ' + bytes(limit, locale)
  return (
    <>
      <h2>{capacity}</h2>
      <div className={styles.usage}>
        <div>
          <span>{zh ? '已使用' : 'Used'}</span>
          <strong>{summary}</strong>
        </div>
        <UsageBar
          aria-label={capacity}
          aria-valuetext={[
            summary,
            (zh ? '上传预留 ' : 'Reserved for uploads ') + bytes(reserved, locale),
            (zh ? '可用 ' : 'Available ') + bytes(available, locale),
          ].join(' · ')}
          size="sm"
          used={used}
          reserved={reserved}
          limit={limit}
        />
        {!available && (
          <span className={styles.full}>
            {used > limit ? (zh ? '已超出容量上限' : 'Over capacity') : zh ? '存储空间已满' : 'Storage full'}
          </span>
        )}
      </div>
      <DataList stackOnNarrow={false}>
        <DataRow label={zh ? '上传预留' : 'Reserved for uploads'} align="end">
          {bytes(reserved, locale)}
        </DataRow>
        <DataRow label={zh ? '剩余可用' : 'Available'} align="end">
          {bytes(available, locale)}
        </DataRow>
        <DataRow label={zh ? '回收站占用' : 'In trash'} align="end">
          {data.trash_count ? (
            <a className={styles.trashLink} href={trashPath} onClick={follow}>
              {bytes(data.trash_bytes, locale)} · {zh ? '查看回收站' : 'View trash'}
            </a>
          ) : (
            bytes(0, locale)
          )}
        </DataRow>
      </DataList>
      <h2>{zh ? '本周上传' : 'Uploads this week'}</h2>
      {meter(
        zh ? '剩余上传容量' : 'Remaining upload volume',
        remaining(data.weekly_bytes, data.uploaded_bytes, data.pending_bytes),
        data.weekly_bytes,
        true,
      )}
      {meter(
        zh ? '剩余上传文件数' : 'Remaining uploads',
        remaining(data.weekly_files, data.uploaded_files, data.pending_files),
        data.weekly_files,
        true,
        true,
      )}
      <DataList stackOnNarrow={false}>
        {data.pending_files > 0 && (
          <DataRow label={zh ? '本周预留' : 'Reserved this week'} align="end">
            {bytes(data.pending_bytes, locale)} · {format(data.pending_files)}{' '}
            {zh ? '个文件' : data.pending_files === 1 ? 'file' : 'files'}
          </DataRow>
        )}
        <DataRow label={zh ? '下次刷新' : 'Next reset'} align="end">
          <time dateTime={data.next_reset}>{date(data.next_reset)}</time>
        </DataRow>
      </DataList>
      <h2>{protection}</h2>
      {protectedUsage}
      <h2>{zh ? '图库资源' : 'Gallery resources'}</h2>
      <DataList stackOnNarrow={false}>
        <DataRow label={zh ? '图片数量' : 'Images'} align="end">
          {format(data.total_count)}
        </DataRow>
        <DataRow label={zh ? '文件夹数量' : 'Folders'} align="end">
          {format(data.folder_count)}
        </DataRow>
        <DataRow label={zh ? '标签数量' : 'Tags'} align="end">
          {format(data.tag_count)}
        </DataRow>
        <DataRow label={zh ? '原图总大小' : 'Original image size'} align="end">
          {bytes(data.total_bytes, locale)}
        </DataRow>
      </DataList>
    </>
  )
}
