import { useState } from 'react'
import { MinusIcon } from '@phosphor-icons/react/dist/csr/Minus'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import type { Locale } from '../i18n/preferences'
import { bytes } from '../features/gallery/uploads/bytes'
import { IconButton } from '../ui/actions/Actions'
import { ProgressBar, UsageBar } from '../ui/feedback/Progress'
import { usageValues } from '../ui/feedback/bar-values'
import { UploadSimulation } from './UploadSimulation'
import layout from './Containers.module.scss'
import styles from './ProgressSamples.module.scss'

type Sample = { locale: Locale }
const treatments = ['A · Neutral', 'B · Brand'] as const
function Tasks({ locale }: Sample) {
  const zh = locale === 'zh'
  const steps = [0, 1, 15, 42, 68, 99, 100]
  const [step, setStep] = useState(4)
  const value = steps[step]
  const pending = zh ? '正在处理图片' : 'Processing image'
  const states = [
    ['paused', zh ? '已暂停' : 'Paused', 42],
    ['success', zh ? '已完成' : 'Completed', 100],
    ['error', zh ? '传输失败' : 'Transfer failed', 61],
    ['disabled', zh ? '已禁用' : 'Disabled', 25],
  ] as const
  return (
    <section>
      <h2>ProgressBar</h2>
      <div className={styles.pair}>
        {treatments.map(title => (
          <div key={title} role="group" aria-label={title} className={styles.tasks}>
            <div className={styles.line}>
              <h3>{title}</h3>
              <div className={styles.adjust}>
                <IconButton
                  size="sm"
                  aria-label={zh ? '减少进度' : 'Decrease progress'}
                  disabled={value === 0}
                  onClick={() => setStep(step - 1)}
                >
                  <MinusIcon />
                </IconButton>
                <span>{value}%</span>
                <IconButton
                  size="sm"
                  aria-label={zh ? '增加进度' : 'Increase progress'}
                  disabled={value === 100}
                  onClick={() => setStep(step + 1)}
                >
                  <PlusIcon />
                </IconButton>
              </div>
            </div>
            {(['sm', 'md', 'lg'] as const).map(size => (
              <div className={styles.size} key={size}>
                <span>{size.toUpperCase()}</span>
                <ProgressBar aria-label={size.toUpperCase()} size={size} value={value} />
              </div>
            ))}
            <div className={styles.pending}>
              <span>{pending}</span>
              <ProgressBar indeterminate aria-label={pending} />
            </div>
          </div>
        ))}
      </div>
      <div className={styles.grid}>
        {states.map(([status, label, amount]) => (
          <div key={status} className={styles.stat}>
            <div className={styles.line}>
              <span>{label}</span>
              <span>{amount}%</span>
            </div>
            <ProgressBar status={status} aria-label={label} value={amount} />
          </div>
        ))}
      </div>
    </section>
  )
}

const examples = [
  [0, 'Empty', '空闲'],
  [32, 'Normal', '正常'],
  [79, 'Below warning', '接近预警'],
  [85, 'Warning', '容量预警'],
  [97, 'Critical', '即将用尽'],
  [100, 'Full', '空间已满'],
  [105, 'Over limit', '超出额度'],
  [4600, 'Large capacity', '大容量'],
] as const

function Storage({ locale }: Sample) {
  const zh = locale === 'zh'
  const format = (n: number) => bytes(n, locale)
  const quota = usageValues(63e6, 12e6, 100e6)!
  const amount = format(quota.used) + ' / ' + format(quota.limit)
  const detail =
    (zh ? '已预留 ' : 'Reserved ') +
    format(quota.reserved) +
    ' · ' +
    (zh ? '可用 ' : 'Available ') +
    format(quota.available)
  const rate = new Intl.NumberFormat(locale, { style: 'percent' }).format(quota.occupied / quota.limit)
  return (
    <section>
      <h2>UsageBar</h2>
      <div className={styles.pair}>
        {['Compact', 'Detailed'].map((title, index) => (
          <div key={title} className={styles.summary}>
            <h3>{title}</h3>
            <div className={styles.line}>
              {index === 0 ? (
                <>
                  <span>{zh ? '存储空间' : 'Storage'}</span>
                  <span>{amount}</span>
                </>
              ) : (
                <>
                  <span>
                    {zh ? '已使用 ' : 'Used '}
                    {amount}
                  </span>
                  <span>
                    {zh ? '占用 ' : 'Occupied '}
                    {rate}
                  </span>
                </>
              )}
            </div>
            <UsageBar
              aria-label={title}
              locale={locale}
              used={quota.used}
              reserved={quota.reserved}
              limit={quota.limit}
              size={index === 0 ? 'md' : 'lg'}
              formatValue={format}
            />
            <span className={styles.hint}>{detail}</span>
          </div>
        ))}
      </div>
      <div className={styles.grid}>
        {examples.map(([mb, en, cn]) => {
          const label = zh ? cn : en
          const used = mb * 1e6
          const limit = mb === 4600 ? 10e9 : 100e6
          return (
            <div key={mb} className={styles.stat}>
              <div className={styles.line}>
                <span>{label}</span>
                <span>
                  {format(used)} / {format(limit)}
                </span>
              </div>
              <UsageBar aria-label={label} locale={locale} used={used} limit={limit} formatValue={format} />
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function ProgressSamples({ locale }: Sample) {
  return (
    <article className={layout.page + ' ' + styles.samples}>
      <h1>Progress</h1>
      <Tasks locale={locale} />
      <UploadSimulation locale={locale} treatments={treatments} />
      <Storage locale={locale} />
    </article>
  )
}
