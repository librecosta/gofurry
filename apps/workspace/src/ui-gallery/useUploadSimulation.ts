import { useCallback, useEffect, useState } from 'react'

export const phases = {
  queued: ['Queued', '等待中'],
  processing: ['Processing image', '正在处理图片'],
  authorizing: ['Reserving storage', '正在预留容量'],
  uploading: ['Uploading', '正在上传'],
  confirming: ['Confirming', '正在确认'],
  completed: ['Uploaded', '上传成功'],
  failed: ['Transfer failed', '传输失败'],
  cancelled: ['Cancelled', '已取消'],
}
export type Job = { name: string; state: keyof typeof phases; progress: number; ticks?: number }
const initial: Job[] = [
  { name: 'Winter portrait.webp', state: 'uploading', progress: 68 },
  { name: '雪原与森林 · Arctic Wolf — December 2026.png', state: 'processing', progress: 0 },
  { name: 'Moonrise.jpg', state: 'queued', progress: 0 },
  { name: 'Blue hour.avif', state: 'confirming', progress: 100 },
  { name: 'Northern lights.jpg', state: 'completed', progress: 100 },
  { name: 'Tundra.webp', state: 'failed', progress: 42 },
  { name: 'Summit.png', state: 'cancelled', progress: 0 },
]
export function active(state: Job['state']) {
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
export type Action = 'retry' | 'cancel' | 'fail'
export function useUploadSimulation() {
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

  function reset() {
    setMode('ready')
    setJobs(initial)
  }
  const toggle = () => setMode(running ? 'paused' : 'running')
  return { jobs, change, mode, canAdvance, running, toggle, reset }
}
