import { useEffect, useRef, useState } from 'react'
import type { Locale } from '../../i18n/preferences'
import { Dialog } from '../../ui/floating/Dialog'
import { Button } from '../../ui/actions/Actions'
import { ProgressBar } from '../../ui/feedback/Progress'
import { bytes } from '../gallery/uploads/bytes'
import { manifest, type Source } from './resources'
import { choose, directoryAvailable, download, releasePart, transfer, type Checkpoint } from './export'
import styles from './Resources.module.scss'

export function ExportDialog({
  tag,
  locale,
  source,
  metadata = false,
  close,
}: {
  tag: string
  locale: Locale
  source: Source
  metadata?: boolean
  close: () => void
}) {
  const zh = locale === 'zh'
  const [job] = useState(() => ({ source, metadata }))
  const [estimate, set] = useState<{ count: number; bytes: number }>(),
    [progress, report] = useState({ count: 0, bytes: 0 }),
    [busy, lock] = useState(false),
    [failed, fail] = useState(false),
    [retry, retryLoad] = useState(0)
  const state = useRef<Checkpoint | undefined>(undefined),
    running = useRef<AbortController | undefined>(undefined)
  useEffect(() => {
    const op = new AbortController()
    fail(false)
    void manifest(tag, job.source, op.signal)
      .then(page => {
        if (op.signal.aborted) return
        state.current = { page, index: 0, count: 0, bytes: 0, part: 0 }
        set({ count: page.count, bytes: page.bytes })
      })
      .catch(() => {
        if (!op.signal.aborted) fail(true)
      })
    return () => {
      op.abort()
      running.current?.abort()
      releasePart(state.current)
    }
  }, [tag, job, retry])
  async function start(folder: boolean) {
    const task = state.current
    if (!task) {
      retryLoad(n => n + 1)
      return
    }
    if (running.current) return
    const op = new AbortController()
    running.current = op
    lock(true)
    fail(false)
    let frame = 0
    let latest = progress
    try {
      if (folder && !task.dir) task.dir = await choose()
      await transfer(
        tag,
        job.source,
        task,
        job.metadata,
        (count, bytes) => {
          latest = { count, bytes }
          if (!frame && !op.signal.aborted) {
            frame = requestAnimationFrame(() => {
              frame = 0
              if (!op.signal.aborted) report(latest)
            })
          }
        },
        op.signal,
      )
    } catch (e) {
      if (!op.signal.aborted && !(e instanceof DOMException && e.name === 'AbortError')) fail(true)
    } finally {
      cancelAnimationFrame(frame)
      report(latest)
      running.current = undefined
      lock(false)
    }
  }
  const task = state.current
  const done = task?.completed
  const title = zh ? '数据导出' : 'Export data'
  const cancel = () => {
    if (running.current) running.current.abort()
    else close()
  }
  return (
    <Dialog
      open
      title={title}
      onOpenChange={next => {
        if (!next) cancel()
      }}
      closeLabel={zh ? '关闭' : 'Close'}
      disablePointerDismissal={busy}
      footer={
        <div className={styles.actions}>
          <Button variant="ghost" onClick={cancel}>
            {done ? (zh ? '完成' : 'Done') : busy ? (zh ? '停止' : 'Stop') : zh ? '取消' : 'Cancel'}
          </Button>
          {!busy && task?.partFile && (
            <Button onClick={() => task.partFile && download(task.partFile)}>
              {zh ? '重新下载本卷' : 'Download this part again'}
            </Button>
          )}
          {!busy &&
            !done &&
            (failed ? (
              <Button variant="primary" onClick={() => void start(!!task?.dir)}>
                {zh ? '重试' : 'Retry'}
              </Button>
            ) : (
              <>
                {directoryAvailable() && !task?.part && !task?.dir && (
                  <Button disabled={!estimate} onClick={() => void start(true)}>
                    {zh ? '写入文件夹' : 'Save to folder'}
                  </Button>
                )}
                <Button disabled={!estimate} variant="primary" onClick={() => void start(!!task?.dir)}>
                  {task?.dir
                    ? zh
                      ? '继续'
                      : 'Resume'
                    : task?.part
                      ? zh
                        ? '下载下一卷'
                        : 'Download next part'
                      : metadata
                        ? zh
                          ? '下载 JSON'
                          : 'Download JSON'
                        : zh
                          ? '下载 ZIP'
                          : 'Download ZIP'}
                </Button>
              </>
            ))}
        </div>
      }
    >
      {estimate ? (
        <>
          <p>
            {zh ? '预计 ' : 'Estimated '}
            {estimate.count}
            {zh ? ' 张图片' : ' images'} ·{' '}
            {metadata ? (zh ? '仅元数据' : 'Metadata only') : bytes(estimate.bytes, locale)}
          </p>
          <ProgressBar
            size="sm"
            aria-label={title}
            value={done ? 1 : metadata ? progress.count : progress.bytes}
            max={done ? 1 : Math.max(1, metadata ? estimate.count : estimate.bytes)}
          />
          <p role="status">
            {progress.count} / {estimate.count}
            {!metadata && ' · ' + bytes(progress.bytes, locale)}
            {task?.part ? ' · ' + (zh ? '已生成 ' : 'Parts created ') + task.part : ''}
          </p>
          {!done && !task?.dir && (
            <p>
              {zh
                ? '浏览器下载按卷保存，每卷最多 100 项。请保持窗口打开。'
                : 'Browser downloads use parts of up to 100 entries. Keep this window open.'}
            </p>
          )}
        </>
      ) : (
        !failed && <p>{zh ? '正在读取清单…' : 'Reading manifest…'}</p>
      )}
      {failed && (
        <p role="alert">
          {zh
            ? '导出中断。请检查网络和写入权限。如果资源已变更，请重新开始。'
            : 'Export interrupted. Check connectivity and write access. Restart if files changed.'}
        </p>
      )}
    </Dialog>
  )
}
