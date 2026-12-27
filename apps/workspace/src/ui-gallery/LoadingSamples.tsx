import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { FloppyDiskIcon } from '@phosphor-icons/react/dist/csr/FloppyDisk'
import { Button, IconButton } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Card } from '../ui/components/Card'
import { Avatar } from '../ui/display/Avatar'
import { LoadingState, Skeleton, Spinner } from '../ui/feedback/Loading'
import { useDelayedLoading } from '../ui/feedback/useDelayedLoading'
import { SearchField } from '../ui/fields/SearchField'
import { Popover } from '../ui/floating/Popover'
import { photos } from './previews/photos'
import layout from './Containers.module.scss'
import styles from './LoadingSamples.module.scss'

type Sample = { zh: boolean }
const sizes = ['xs', 'sm', 'md', 'lg', 'xl'] as const

function Spinners({ zh }: Sample) {
  const [query, setQuery] = useState('')
  return (
    <section>
      <h2>Spinner</h2>
      <div className={styles.strip}>
        <div className={styles.sizes}>
          {sizes.map(size => (
            <span key={size}>
              <Spinner size={size} />
              {size.toUpperCase()}
            </span>
          ))}
        </div>
        <ActionRow>
          <Button variant="primary" loading icon={<FloppyDiskIcon />}>
            {zh ? '正在保存' : 'Saving'}
          </Button>
          <IconButton loading aria-label={zh ? '正在刷新' : 'Refreshing'}>
            <ArrowClockwiseIcon />
          </IconButton>
          <SearchField
            className={styles.search}
            value={query}
            onValueChange={setQuery}
            loading
            aria-label={zh ? '搜索图片' : 'Search images'}
            placeholder={zh ? '正在搜索' : 'Searching'}
            clearLabel={zh ? '清空搜索' : 'Clear search'}
          />
        </ActionRow>
        <LoadingState label={zh ? '正在处理' : 'Processing'} />
      </div>
    </section>
  )
}

function Shapes({ zh }: Sample) {
  return (
    <section>
      <div className={styles.toolbar}>
        <h2>Skeleton</h2>
        <Popover
          title={zh ? '作者信息' : 'Author'}
          size="sm"
          align="end"
          trigger={
            <Button size="sm" variant="ghost">
              {zh ? '浮层预览' : 'Preview in popover'}
            </Button>
          }
        >
          <div className={styles.row} aria-busy="true">
            <Skeleton shape="circle" />
            <div>
              <Skeleton width="70%" />
              <Skeleton width="45%" />
            </div>
          </div>
        </Popover>
      </div>
      <div className={styles.shapes}>
        <span>
          Text <Skeleton width={92} />
        </span>
        <span>
          Block <Skeleton shape="block" width={56} height={32} radius="sm" />
        </span>
        <span>
          Circle <Skeleton shape="circle" />
        </span>
      </div>
    </section>
  )
}

const authors = [
  ['北辰', 'Winter light', 'WEBP', '68%', '42%'],
  ['Haru', 'After dusk', 'PNG', '48%', '32%'],
  ['小森', 'Moonrise', 'JPEG', '59%', '46%'],
  ['Lumi', 'Red fox', 'WEBP', '40%', '27%'],
]
const strips = [
  [0, 4, 7, 2],
  [1, 3, 5, 13],
]

function Preview({ version }: { version: number | null }) {
  const waiting = version === null
  return (
    <>
      <div className={styles.list}>
        {authors.map(([, , , title, detail], i) => {
          const index = (i + (version ?? 0)) % authors.length
          const [name, work, format] = authors[index]
          const { src } = photos[index]
          return (
            <div key={i} className={styles.row}>
              {waiting ? (
                <Skeleton shape="circle" />
              ) : (
                <Avatar avatar={{ small: src, medium: src, large: src }} />
              )}
              <div>
                {waiting ? <Skeleton width={title} /> : name}
                <div className={styles.caption}>{waiting ? <Skeleton width={detail} /> : work}</div>
              </div>
              {waiting ? <Skeleton width={40} /> : <span className={styles.caption}>{format}</span>}
            </div>
          )
        })}
      </div>
      <div className={styles.images}>
        {strips.map(row => (
          <div key={row[0]}>
            {row.map(index => {
              const { width, height } = photos[index]
              const ratio = width / height
              const image = photos[(index + (version ?? 0)) % photos.length]
              return (
                <div key={index} style={{ flex: ratio }}>
                  {waiting ? (
                    <Skeleton shape="block" aspectRatio={ratio} />
                  ) : (
                    <img alt={image.name} src={image.src} style={{ aspectRatio: ratio }} />
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </>
  )
}

function Comparison({ zh }: Sample) {
  const [version, setVersion] = useState<number | null>(null)
  const [phase, setPhase] = useState<'idle' | 'first' | 'refresh' | 'failed'>('idle')
  const refresh = useRef<HTMLButtonElement>(null)
  const busy = phase === 'first' || phase === 'refresh'
  const updating = useDelayedLoading(phase === 'refresh')
  useLayoutEffect(() => {
    if (!busy) return
    const timer = window.setTimeout(() => {
      setVersion(n => (phase === 'first' ? 0 : ((n ?? 0) + 1) % authors.length))
      setPhase('idle')
    }, 2400)
    return () => window.clearTimeout(timer)
  }, [phase, busy])
  const message = {
    first: zh ? '正在加载' : 'Loading',
    failed: zh ? '刷新失败，已保留原内容' : 'Refresh failed. Previous results retained.',
    idle:
      version === null
        ? zh
          ? '骨架预览'
          : 'Skeleton preview'
        : zh
          ? '已加载 4 位作者和 8 张图片'
          : '4 authors and 8 images loaded',
    refresh: zh ? '正在更新' : 'Updating',
  }
  const waiting = phase === 'first' || version === null
  return (
    <section>
      <div className={styles.toolbar}>
        <h2>{zh ? '加载反馈' : 'Loading feedback'}</h2>
        <ActionRow>
          <Button size="sm" onClick={() => setPhase('first')}>
            {zh ? '首次加载' : 'First load'}
          </Button>
          <Button
            ref={refresh}
            size="sm"
            onClick={() => {
              setVersion(n => n ?? 0)
              setPhase('refresh')
            }}
          >
            {zh ? '局部刷新' : 'Refresh'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={phase !== 'refresh'}
            onClick={() => {
              setPhase('failed')
              refresh.current?.focus()
            }}
          >
            {zh ? '模拟失败' : 'Simulate failure'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<ArrowClockwiseIcon />}
            onClick={() => {
              setVersion(null)
              setPhase('idle')
            }}
          >
            {zh ? '重置' : 'Reset'}
          </Button>
        </ActionRow>
      </div>
      <div className={styles.result} role="status">
        {updating && <Spinner />}
        {message[phase]}
      </div>
      <div className={styles.pair} aria-busy={busy}>
        {['A · Static', 'B · Soft Pulse'].map((label, i) => (
          <div role="group" aria-label={label} key={label}>
            <h3>{label}</h3>
            <Card>
              <div className={i === 1 && waiting ? styles.pulse : undefined}>
                <Preview version={waiting ? null : version} />
              </div>
            </Card>
          </div>
        ))}
      </div>
    </section>
  )
}

const durations = [50, 150, 300, 1000, 3000].map(ms => ({ value: String(ms), label: ms + ' ms' }))

function ReadResult({ zh, pending, last }: Sample & { pending: boolean; last?: string }) {
  const visible = useDelayedLoading(pending)
  if (visible) return <LoadingState centered label={zh ? '正在读取' : 'Reading'} />
  return (
    <span>{last ? (zh ? '读取完成 · ' : 'Read in ') + last + ' ms' : zh ? '等待读取' : 'Ready to read'}</span>
  )
}

function DelaySample({ zh }: Sample) {
  const [duration, setDuration] = useState('1000')
  const [request, setRequest] = useState<number>()
  const [last, setLast] = useState<string>()
  const trigger = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => () => window.clearTimeout(request), [request])
  function reload() {
    setRequest(
      window.setTimeout(() => {
        setLast(duration)
        setRequest(undefined)
      }, Number(duration)),
    )
  }
  return (
    <section>
      <div className={styles.toolbar}>
        <h2>LoadingState</h2>
        <span className={styles.caption}>{zh ? '延迟 150 ms 显示' : '150 ms feedback delay'}</span>
      </div>
      <div className={styles.toolbar}>
        <SegmentedControl
          options={durations}
          size="sm"
          value={duration}
          onValueChange={setDuration}
          aria-label={zh ? '请求耗时' : 'Request duration'}
        />
        <ActionRow>
          <Button size="sm" ref={trigger} onClick={reload}>
            {zh ? '重新加载' : 'Reload'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={request === undefined}
            onClick={() => {
              setRequest(undefined)
              trigger.current?.focus()
            }}
          >
            {zh ? '取消模拟' : 'Cancel'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setRequest(undefined)
              setDuration('1000')
              setLast(undefined)
            }}
          >
            {zh ? '重置' : 'Reset'}
          </Button>
        </ActionRow>
      </div>
      <div className={styles.region} data-surface="surface" aria-busy={request !== undefined}>
        <ReadResult key={request} zh={zh} pending={request !== undefined} last={last} />
      </div>
    </section>
  )
}

export function LoadingSamples({ zh }: Sample) {
  return (
    <article className={layout.page + ' ' + styles.samples}>
      <h1>Loading</h1>
      <Spinners zh={zh} />
      <Shapes zh={zh} />
      <Comparison zh={zh} />
      <DelaySample zh={zh} />
    </article>
  )
}
