import { useEffect, useState } from 'react'
import { request, AccountError } from '@gofurry/account/client'
import { follow, galleryPath } from '../../app/routes/navigation'
import type { Locale } from '../../i18n/preferences'
import { DataList, DataRow } from '../../ui/display/DataRow'
import { UsageBar } from '../../ui/feedback/Progress'
import { LoadingState } from '../../ui/feedback/Loading'
import { ErrorState } from '../../ui/feedback/States'
import { Button } from '../../ui/actions/Actions'
import type { Storage } from '../gallery/uploads/upload-queue'
import { bytes } from '../gallery/uploads/bytes'
import styles from './Settings.module.scss'

type Summary = Storage & { total_count: number; total_bytes: number; folder_count: number; tag_count: number }
export type StorageProps = { locale: Locale; tag: string; refresh: () => Promise<unknown>; revision: string }
export function StorageDetails({ locale, tag, refresh, revision }: StorageProps) {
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
      <a className={styles.manage} href={galleryPath + '?sort=size_desc'} onClick={follow}>
        {zh ? '管理图片' : 'Manage images'}
      </a>
    </>
  )
}
