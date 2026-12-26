import { useEffect, useRef, useState, type ReactNode } from 'react'
import { PlayIcon } from '@phosphor-icons/react/dist/csr/Play'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { StopIcon } from '@phosphor-icons/react/dist/csr/Stop'
import { WarningIcon } from '@phosphor-icons/react/dist/csr/Warning'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowsClockwise'
import { SidebarSimpleIcon } from '@phosphor-icons/react/dist/csr/SidebarSimple'
import { NavigationProgress } from '../ui/components/NavigationProgress'
import styles from './NavigationDemo.module.scss'

export function NavigationDemo({ zh, shell }: { zh: boolean; shell?: (children: ReactNode) => ReactNode }) {
  const [status, set] = useState<'idle' | 'pending' | 'complete' | 'cancel' | 'fail'>('idle')
  const [reduced, reduce] = useState(false)
  const timer = useRef<number>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const pending = status === 'pending'
  function end(result: 'complete' | 'cancel' | 'fail') {
    clearTimeout(timer.current)
    set(result)
  }
  function start(ms?: number) {
    clearTimeout(timer.current)
    set('pending')
    if (ms !== undefined) timer.current = window.setTimeout(() => end('complete'), ms)
  }
  function consecutive() {
    start()
    timer.current = window.setTimeout(() => {
      set('complete')
      timer.current = window.setTimeout(() => start(2000), 80)
    }, 500)
  }
  const labels = zh
    ? { idle: '就绪', pending: '导航中', complete: '已完成', cancel: '已取消', fail: '加载失败' }
    : { idle: 'Ready', pending: 'Navigating', complete: 'Complete', cancel: 'Cancelled', fail: 'Failed' }
  const bar = <NavigationProgress pending={pending} contained reducedMotion={reduced} />
  const controls = (
    <div className={styles.page}>
      <h1>{zh ? '导航加载条' : 'NavigationProgress'}</h1>
      <p>
        {zh
          ? '页面级导航等待 150 ms 后显示。缩略图、搜索和上传保留各自的局部反馈。'
          : 'Appears after 150 ms of page navigation. Thumbnails, search and uploads keep their own feedback.'}
      </p>
      {!shell && (
        <div className={styles.preview}>
          {bar}
          <div>
            <SidebarSimpleIcon />
            Workspace <a href="#shell">{zh ? '在完整工作台中试用' : 'Try in Workspace Shell'}</a>
          </div>
          <div>
            <span>{zh ? '图库' : 'Gallery'}</span>
            <span>{zh ? '全部图片' : 'All images'}</span>
          </div>
        </div>
      )}
      <h3>{zh ? '模拟导航' : 'Simulate navigation'}</h3>
      <div className={styles.actions}>
        {[0, 100, 500, 2000, 8000].map(ms => (
          <button key={ms} onClick={() => start(ms)}>
            {ms === 0 ? (zh ? '立即完成' : 'Immediate') : ms < 1000 ? ms + ' ms' : ms / 1000 + ' s'}
          </button>
        ))}
        <button onClick={consecutive}>
          <ArrowsClockwiseIcon />
          {zh ? '连续导航' : 'Rapid navigation'}
        </button>
      </div>
      <h3>{zh ? '手动控制' : 'Manual control'}</h3>
      <div className={styles.actions}>
        <button className="lab-primary" onClick={() => start()}>
          <PlayIcon />
          {zh ? '开始' : 'Start'}
        </button>
        <button onClick={() => end('complete')}>
          <CheckIcon />
          {zh ? '完成' : 'Complete'}
        </button>
        <button onClick={() => end('cancel')}>
          <StopIcon />
          {zh ? '取消' : 'Cancel'}
        </button>
        <button onClick={() => end('fail')}>
          <WarningIcon />
          {zh ? '失败' : 'Fail'}
        </button>
        <output data-status={status}>{labels[status]}</output>
      </div>
      <label>
        <input type="checkbox" checked={reduced} onChange={e => reduce(e.target.checked)} />
        {zh ? '模拟减少动态效果' : 'Simulate reduced motion'}
      </label>
    </div>
  )
  if (shell)
    return (
      <div className={styles.shell}>
        {bar}
        {shell(controls)}
      </div>
    )
  return controls
}
