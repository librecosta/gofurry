import { useContext, useEffect, useState } from 'react'
import { HardDriveIcon } from '@phosphor-icons/react/dist/ssr/HardDrive'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { AccountError, request } from '@gofurry/account/client'
import { settingsPaths } from '../../../../workspace/src/app/routes/paths'
import { bytes } from '../../../../workspace/src/features/gallery/uploads/bytes'
import type { Storage } from '../../../../workspace/src/features/gallery/uploads/upload-queue'
import { CurrentAccount } from '../../account/current'
import { Button, ButtonLink } from '../ui/actions'
import { Progress, ErrorState, Skeleton } from '../ui/feedback'
import { useCommunity } from '../community/client'
import s from './overview.module.scss'

export function StoragePanel() {
  const { entry, refresh } = useContext(CurrentAccount)!
  const { locale, t } = useCommunity()
  const session = entry.session
  const [data, set] = useState<Storage | null>()
  const [retry, again] = useState(0)
  useEffect(() => {
    if (!session) return
    const op = new AbortController()
    queueMicrotask(() => {
      if (op.signal.aborted) return
      void request<Storage>('gallery/storage', {
        headers: { 'X-GoFurry-Session': session },
        signal: op.signal,
      })
        .then(value => {
          if (op.signal.aborted) return
          const { used_bytes: used, limit_bytes: limit } = value
          set(
            Number.isSafeInteger(used) && used >= 0 && Number.isSafeInteger(limit) && limit > 0
              ? value
              : null,
          )
        })
        .catch(error => {
          if (op.signal.aborted) return
          if (error instanceof AccountError && (error.status === 401 || error.message === 'session_changed'))
            void refresh()
          set(null)
        })
    })
    return () => op.abort()
  }, [session, refresh, retry])
  const title = t('存储空间', 'Storage')
  return (
    <section className={s.storage}>
      <div className={s.bar}>
        <h2>
          <HardDriveIcon size={20} />
          {title}
        </h2>
        <ButtonLink href={settingsPaths.storage} size="compact" variant="ghost">
          {t('管理存储', 'Manage storage')}
          <CaretRightIcon size={14} />
        </ButtonLink>
      </div>
      {data === undefined ? (
        <Skeleton className={s.meterLoading} />
      ) : data === null ? (
        <ErrorState
          title={t('无法获取存储用量', 'Storage usage unavailable')}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                set(undefined)
                again(n => n + 1)
              }}
            >
              {t('重试', 'Retry')}
            </Button>
          }
        />
      ) : (
        <Usage used={data.used_bytes} limit={data.limit_bytes} />
      )}
    </section>
  )
}

function Usage({ used, limit }: { used: number; limit: number }) {
  const { locale, t } = useCommunity()
  const ratio = used / limit
  const size = bytes(used, locale),
    quota = bytes(limit, locale)
  const format = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 })
  const percentage =
    ratio > 0 && ratio < 0.0001
      ? '<' + format.format(0.0001)
      : format.format(ratio < 1 ? Math.min(ratio, 0.9999) : ratio)
  const caption = t('已使用 ' + size + '，共 ' + quota, size + ' of ' + quota + ' used')
  return (
    <div className={s.meter} data-level={used >= limit ? 'full' : ratio >= 0.9 ? 'warning' : 'normal'}>
      <Progress label={caption} value={Math.min(ratio * 100, 100)} valueText={percentage} />
      {used >= limit && (
        <small>
          {used === limit
            ? t('存储空间已满', 'Storage full')
            : t('已超出配额 ' + bytes(used - limit, locale), bytes(used - limit, locale) + ' over quota')}
        </small>
      )}
    </div>
  )
}
