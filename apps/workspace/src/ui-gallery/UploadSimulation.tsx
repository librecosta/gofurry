import { memo } from 'react'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { PauseIcon } from '@phosphor-icons/react/dist/csr/Pause'
import { PlayIcon } from '@phosphor-icons/react/dist/csr/Play'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import type { Locale } from '../i18n/preferences'
import { Button, IconButton } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Card } from '../ui/components/Card'
import { StatusDot } from '../ui/display/Badge'
import { ProgressBar } from '../ui/feedback/Progress'
import { active, phases, useUploadSimulation, type Job, type Action } from './useUploadSimulation'
import styles from './ProgressSamples.module.scss'

const TaskRow = memo(function TaskRow({
  name,
  state,
  progress,
  locale,
  paused,
  change,
}: Omit<Job, 'ticks'> & {
  locale: Locale
  paused: boolean
  change: (name: string, action: Action) => void
}) {
  const zh = locale === 'zh'
  const failed = state === 'failed'
  const transfer = state === 'uploading' || state === 'confirming' || failed
  const pending = state === 'processing' || state === 'authorizing'
  const cancellable = pending || state === 'uploading' || state === 'queued'
  const label = paused && state !== 'confirming' ? (zh ? '已暂停' : 'Paused') : phases[state][zh ? 1 : 0]
  const status = paused ? 'paused' : failed ? 'error' : 'running'
  const title = name + ' · ' + label
  return (
    <li className={styles.job} data-phase={state}>
      <div className={styles.info}>
        <div className={styles.line}>
          <bdi>{name}</bdi>
          {state === 'completed' ? (
            <StatusDot tone="success" size="sm">
              {label}
            </StatusDot>
          ) : (
            <span>{label}</span>
          )}
          {transfer && <span className={styles.percent}>{progress}%</span>}
        </div>
        {transfer ? (
          <ProgressBar size="sm" aria-label={title} status={status} value={progress} />
        ) : pending ? (
          <ProgressBar size="sm" aria-label={title} status={status} indeterminate />
        ) : null}
      </div>
      {failed ? (
        <Button
          size="sm"
          variant="ghost"
          aria-label={(zh ? '重试 ' : 'Retry ') + name}
          onClick={() => change(name, 'retry')}
        >
          {zh ? '重试' : 'Retry'}
        </Button>
      ) : cancellable ? (
        <IconButton
          size="sm"
          aria-label={(zh ? '取消 ' : 'Cancel ') + name}
          onClick={() => change(name, 'cancel')}
        >
          <XIcon />
        </IconButton>
      ) : null}
    </li>
  )
})

export function UploadSimulation({ locale }: { locale: Locale }) {
  const zh = locale === 'zh'
  const { jobs, change, mode, canAdvance, running, toggle, reset } = useUploadSimulation()
  const target = jobs.find(job => job.state === 'uploading')
  const runLabel = running
    ? zh
      ? '暂停模拟'
      : 'Pause simulation'
    : mode === 'paused'
      ? zh
        ? '继续模拟'
        : 'Resume simulation'
      : zh
        ? '开始模拟'
        : 'Start simulation'
  return (
    <section>
      <div className={styles.toolbar}>
        <h2>{zh ? '上传队列' : 'Upload queue'}</h2>
        <ActionRow>
          <Button
            size="sm"
            disabled={!canAdvance}
            icon={running ? <PauseIcon /> : <PlayIcon />}
            onClick={toggle}
          >
            {runLabel}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!target}
            onClick={() => target && change(target.name, 'fail')}
          >
            {zh ? '模拟失败' : 'Simulate failure'}
          </Button>
          <Button size="sm" variant="ghost" icon={<ArrowCounterClockwiseIcon />} onClick={reset}>
            {zh ? '重置' : 'Reset'}
          </Button>
        </ActionRow>
      </div>
      <Card variant="surface" className={styles.queue}>
        <ul>
          {jobs.map(({ name, state, progress }) => (
            <TaskRow
              key={name}
              name={name}
              state={state}
              progress={progress}
              paused={mode === 'paused' && active(state)}
              locale={locale}
              change={change}
            />
          ))}
        </ul>
      </Card>
    </section>
  )
}
