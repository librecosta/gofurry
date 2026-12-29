import { settingsPaths } from '../../../app/routes/paths'
import { follow } from '../../../app/routes/navigation'
import type { Locale } from '../../../i18n/preferences'
import { Button } from '../../../ui/actions/Actions'
import { LoadingState } from '../../../ui/feedback/Loading'
import { UsageBar } from '../../../ui/feedback/Progress'
import { bytes } from './bytes'
import type { UploadQueue } from './upload-queue'
import styles from './Storage.module.scss'

const messages = {
  en: {
    label: 'Storage',
    used: 'used',
    reserved: 'reserved',
    available: 'available',
    retry: 'Retry storage',
    full: 'Storage full',
    loading: 'Loading storage',
  },
  zh: {
    label: '存储空间',
    used: '已用',
    reserved: '预留',
    available: '可用',
    retry: '重新获取容量',
    full: '存储空间已满',
    loading: '正在获取容量',
  },
}

export function Storage({ queue, locale }: { queue?: UploadQueue; locale: Locale }) {
  const text = messages[locale]
  const storage = queue?.storage
  const format = (value: number) => bytes(value, locale)
  if (!storage)
    return (
      <div data-capacity="" className={styles.storage}>
        {queue?.storageFailed ? (
          <Button size="sm" variant="ghost" onClick={() => void queue.refresh()}>
            {text.retry}
          </Button>
        ) : (
          <LoadingState label={text.loading} />
        )}
      </div>
    )
  const {
    used_bytes: used,
    limit_bytes: limit,
    available_bytes: available,
    reserved_bytes: reserved,
  } = storage
  const summary = format(used) + ' / ' + format(limit)
  const details = [
    reserved > 0 && format(reserved) + ' ' + text.reserved,
    format(available) + ' ' + text.available,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <div data-capacity="" className={styles.storage}>
      <div>
        <span>{text.label}</span>
        <span>{summary}</span>
      </div>
      <UsageBar
        size="sm"
        aria-label={text.label}
        aria-valuetext={summary + ' ' + text.used + ' · ' + details}
        used={used}
        reserved={reserved}
        limit={limit}
      />
      <span>{details}</span>
      {storage.over_since && used > limit ? (
        <a href={settingsPaths.data} onClick={follow}>
          {locale === 'zh' ? '已超额 · 查看数据管理' : 'Over limit · Manage data'}
        </a>
      ) : (
        available === 0 && <strong>{text.full}</strong>
      )}
    </div>
  )
}
