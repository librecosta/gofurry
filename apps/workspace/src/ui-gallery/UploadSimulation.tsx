import { memo, useCallback, useEffect, useState } from 'react'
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
import styles from './ProgressSamples.module.scss'

const phases = {
  queued: ['Queued', '等待中'],
  processing: ['Processing image', '正在处理图片'],
  authorizing: ['Reserving storage', '正在预留容量'],
  uploading: ['Uploading', '正在上传'],
  confirming: ['Confirming', '正在确认'],
  completed: ['Uploaded', '上传成功'],
  failed: ['Transfer failed', '传输失败'],
  cancelled: ['Cancelled', '已取消'],
}
type Job = { name: string; state: keyof typeof phases; progress: number; ticks?: number }
const initial: Job[] = [
  { name: 'Winter portrait.webp', state: 'uploading', progress: 68 },
  { name: '雪原与森林 · Arctic Wolf — December 2026.png', state: 'processing', progress: 0 },
  { name: 'Moonrise.jpg', state: 'queued', progress: 0 },
  { name: 'Blue hour.avif', state: 'confirming', progress: 100 },
  { name: 'Northern lights.jpg', state: 'completed', progress: 100 },
  { name: 'Tundra.webp', state: 'failed', progress: 42 },
  { name: 'Summit.png', state: 'cancelled', progress: 0 },
]
function active(state: Job['state']) {
  return state === 'processing' || state === 'authorizing' || state === 'uploading' || state === 'confirming'
}

// Advance a local snapshot. Only the transfer phase has measurable progress.
function tick(jobs: Job[]): Job[] {
  const start = jobs.some(j => j.state === 'processing') ? undefined : jobs.find(j => j.state === 'queued')
  return jobs.map((job): Job => {
    const ticks = (job.ticks ?? 0) + 1
    if (job === start) return { ...job, state: 'processing', ticks: 0 }
    switch (job.state) {
      case 'processing':
        return ticks < 8 ? { ...job, ticks } : { ...job, state: 'authorizing', ticks: 0 }
      case 'authorizing':
        return ticks < 4 ? { ...job, ticks } : { ...job, state: 'uploading', ticks: 0 }
      case 'uploading': {
        const progress = Math.min(100, job.progress + 3)
        return { ...job, progress, state: progress === 100 ? 'confirming' : 'uploading', ticks: 0 }
      }
      case 'confirming':
        return ticks < 10 ? { ...job, ticks } : { ...job, state: 'completed' }
      default:
        return job
    }
  })
}
type Action = 'retry' | 'cancel' | 'fail'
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

export function UploadSimulation({ locale, treatments }: { locale: Locale; treatments: readonly string[] }) {
  const zh = locale === 'zh'
  const [jobs, setJobs] = useState(initial)
  const [mode, setMode] = useState<'ready' | 'running' | 'paused'>('ready')
  const canAdvance = jobs.some(job => active(job.state) || job.state === 'queued')
  const running = mode === 'running' && canAdvance
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setJobs(tick), 200)
    return () => window.clearInterval(timer)
  }, [running])
  const change = useCallback((name: string, action: Action) => {
    setJobs(list =>
      list.map((job): Job => {
        if (job.name !== name) return job
        if (action === 'retry') return { ...job, state: 'queued', progress: 0, ticks: 0 }
        return { ...job, state: action === 'fail' ? 'failed' : 'cancelled' }
      }),
    )
    if (action === 'retry') setMode('running')
  }, [])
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
            onClick={() => setMode(running ? 'paused' : 'running')}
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
          <Button
            size="sm"
            variant="ghost"
            icon={<ArrowCounterClockwiseIcon />}
            onClick={() => {
              setMode('ready')
              setJobs(initial)
            }}
          >
            {zh ? '重置' : 'Reset'}
          </Button>
        </ActionRow>
      </div>
      <div className={styles.pair}>
        {treatments.map(title => (
          <Card key={title} variant="surface" role="group" aria-label={title} className={styles.queue}>
            <h3>{title}</h3>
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
        ))}
      </div>
    </section>
  )
}
