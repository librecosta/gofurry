import { follow, galleryPath } from '../../app/routes/navigation'
import { ShieldIcon } from '@phosphor-icons/react/dist/csr/Shield'
import { useEffect, useState } from 'react'
import { request, AccountError } from '@gofurry/account/client'
import type { Locale } from '../../i18n/preferences'
import { DataList, DataRow } from '../../ui/display/DataRow'
import { UsageBar } from '../../ui/feedback/Progress'
import { LoadingState } from '../../ui/feedback/Loading'
import { ErrorState } from '../../ui/feedback/States'
import { Button } from '../../ui/actions/Actions'
import type { Storage } from '../gallery/uploads/upload-queue'
import { bytes } from '../gallery/uploads/bytes'
import styles from './Settings.module.scss'

type Summary = Storage & {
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
  const limitTone = (used: number, limit: number) =>
    used >= limit ? styles.full : used >= limit * 0.9 ? styles.near : undefined
  const protection = zh ? '优先保留' : 'Priority retention'
  const protectedUsage = (
    <DataList stackOnNarrow={false}>
      <DataRow label={zh ? '已保护容量' : 'Protected storage'} align="end">
        <span className={limitTone(data.protected_bytes, data.protected_limit)}>
          {bytes(data.protected_bytes, locale)} / {bytes(data.protected_limit, locale)}
        </span>
      </DataRow>
      <DataRow label={zh ? '已保护图片' : 'Protected images'} align="end">
        {format(data.protected_files)}
      </DataRow>
    </DataList>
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
        <a className={styles.manage} href={galleryPath + '?protected=true'} onClick={e => follow(e)}>
          <ShieldIcon aria-hidden />
          {zh ? '管理优先保留的图片' : 'Manage protected images'}
        </a>
        {data.over_since && used > limit && (
          <>
            <h2>{zh ? '存储空间已超额' : 'Over storage limit'}</h2>
            <DataList>
              <DataRow label={zh ? '超出容量' : 'Over limit by'} align="end">
                {bytes(used - limit, locale)}
              </DataRow>
              <DataRow label={zh ? '开始时间' : 'Since'} align="end">
                {date(data.over_since)}
              </DataRow>
            </DataList>
            <p className={styles.hint}>
              {zh
                ? '释放空间后可继续上传。仍可管理和下载已有图片。'
                : 'Free up space to resume uploads. You can still manage and download existing images.'}
            </p>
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
      </DataList>
      <h2>{zh ? '本周上传' : 'Uploads this week'}</h2>
      <DataList stackOnNarrow={false}>
        <DataRow label={zh ? '上传容量' : 'Upload volume'} align="end">
          <span className={limitTone(data.uploaded_bytes, data.weekly_bytes)}>
            {bytes(data.uploaded_bytes, locale)} / {bytes(data.weekly_bytes, locale)}
          </span>
        </DataRow>
        <DataRow label={zh ? '上传文件数' : 'Files uploaded'} align="end">
          <span className={limitTone(data.uploaded_files, data.weekly_files)}>
            {format(data.uploaded_files)} / {format(data.weekly_files)}
          </span>
        </DataRow>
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
