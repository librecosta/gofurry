import { useLayoutEffect, useRef, useState } from 'react'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FunnelIcon } from '@phosphor-icons/react/dist/csr/Funnel'
import { ActionRow } from '../ui/actions/ActionRow'
import { Button } from '../ui/actions/Actions'
import { Switch } from '../ui/choices/Choices'
import { FilterChip } from '../ui/choices/FilterChip'
import { InlineNotice } from '../ui/feedback/InlineNotice'
import { LoadingState, Skeleton } from '../ui/feedback/Loading'
import { LoadMore } from '../ui/feedback/LoadMore'
import { EmptyState, ErrorState } from '../ui/feedback/States'
import { useDelayedLoading } from '../ui/feedback/useDelayedLoading'
import { photos } from './previews/photos'
import loading from '../ui/feedback/Loading.module.scss'
import styles from './StateSamples.module.scss'

// Each example owns one pending local result. Starting over discards it.
function useSimulation() {
  const timer = useRef<number>(undefined)
  useLayoutEffect(() => () => window.clearTimeout(timer.current), [])
  return (finish?: () => void) => {
    window.clearTimeout(timer.current)
    if (finish) timer.current = window.setTimeout(finish, 1200)
  }
}

export function Thumbnails({ pending, more }: { pending?: boolean; more?: boolean }) {
  return (
    <div className={styles.thumbs + (pending ? ' ' + loading.skeletonGroup : '')}>
      {photos
        .slice(0, more ? 4 : 3)
        .map(({ src, name }) =>
          pending ? (
            <Skeleton key={name} shape="block" aspectRatio="3/2" />
          ) : (
            <img key={name} src={src} alt={name} />
          ),
        )}
    </div>
  )
}

function Recovered({ zh }: { zh: boolean }) {
  const [append, setAppend] = useState<'idle' | 'loading' | 'error' | 'exhausted'>('idle')
  const simulate = useSimulation()
  const done = append === 'exhausted'
  return (
    <div className={styles.recovered}>
      <Thumbnails more={done} />
      <LoadMore
        locale={zh ? 'zh' : 'en'}
        shown={done ? 4 : 3}
        state={append}
        onLoadMore={() => {
          setAppend('loading')
          simulate(() => setAppend(append === 'idle' ? 'error' : 'exhausted'))
        }}
      />
    </div>
  )
}

export function Recovery({ zh }: { zh: boolean }) {
  const [state, setState] = useState<'error' | 'failedAgain' | 'ready'>('error')
  const [pending, setPending] = useState(false)
  const [fail, setFail] = useState(false)
  const retry = useRef<HTMLButtonElement>(null)
  const reset = useRef<HTMLButtonElement>(null)
  const simulate = useSimulation()
  function read() {
    setPending(true)
    simulate(() => {
      if (!fail && retry.current === document.activeElement) reset.current?.focus({ preventScroll: true })
      setPending(false)
      setState(fail ? 'failedAgain' : 'ready')
    })
  }
  const showError = state !== 'ready'
  return (
    <section>
      <div className={styles.toolbar}>
        <h2>ErrorState</h2>
        <ActionRow>
          {showError && (
            <Switch
              size="sm"
              label={zh ? '再次失败' : 'Fail again'}
              checked={fail}
              disabled={pending}
              onCheckedChange={setFail}
            />
          )}
          <Button
            size="sm"
            variant="ghost"
            ref={reset}
            onClick={() => {
              simulate()
              setPending(false)
              setFail(false)
              setState('error')
            }}
          >
            {zh ? '重置' : 'Reset'}
          </Button>
        </ActionRow>
      </div>
      <div className={styles.stage} data-surface="subtle">
        {showError ? (
          <ErrorState
            title={zh ? '无法读取文件夹' : 'Unable to read folder'}
            live="polite"
            description={
              state === 'failedAgain'
                ? zh
                  ? '仍然无法读取，请稍后重试。'
                  : 'Still unavailable. Please try again later.'
                : zh
                  ? '暂时无法获取文件夹内容。'
                  : 'Folder contents are temporarily unavailable.'
            }
            actions={
              <Button ref={retry} loading={pending} onClick={read}>
                {zh ? '重试' : 'Retry'}
              </Button>
            }
          />
        ) : (
          <Recovered zh={zh} />
        )}
      </div>
    </section>
  )
}

type Phase =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'empty'
  | 'error'
  | 'retrying'
  | 'filtering'
  | 'filtered'
  | 'refreshing'
  | 'refreshError'
  | 'retryRefresh'

export function ContentFlow({ zh }: { zh: boolean }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const simulate = useSimulation()
  const retry = useRef<HTMLButtonElement>(null)
  const filter = useRef<HTMLButtonElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const failRefresh = useRef<HTMLButtonElement>(null)
  const notice = useRef<HTMLDivElement>(null)
  const filtering = phase === 'filtering' || phase === 'filtered'
  const refreshing = phase === 'filtering' || phase === 'refreshing'
  const hasContent =
    phase === 'ready' || filtering || refreshing || phase === 'refreshError' || phase === 'retryRefresh'
  const updating = useDelayedLoading(refreshing)
  const retryLabel = zh ? '重试' : 'Retry'

  function load(outcome: 'ready' | 'empty' | 'error', isRetry = false) {
    setPhase(isRetry ? 'retrying' : 'loading')
    simulate(() => {
      if (isRetry && retry.current === document.activeElement) first.current?.focus({ preventScroll: true })
      setPhase(outcome)
    })
  }
  function refresh(next: 'filtering' | 'refreshing' | 'retryRefresh') {
    setPhase(next)
    simulate(() => {
      if (notice.current?.contains(document.activeElement))
        failRefresh.current?.focus({ preventScroll: true })
      setPhase(next === 'filtering' ? 'filtered' : next === 'refreshing' ? 'refreshError' : 'ready')
    })
  }
  function clear() {
    simulate()
    setPhase('ready')
    filter.current?.focus({ preventScroll: true })
  }
  return (
    <section>
      <div className={styles.toolbar}>
        <h2>{zh ? '状态切换' : 'Content transitions'}</h2>
        <ActionRow>
          <Button size="sm" ref={first} onClick={() => load('ready')}>
            {zh ? '加载图片' : 'Load images'}
          </Button>
          <Button size="sm" onClick={() => load('empty')}>
            {zh ? '空文件夹' : 'Empty folder'}
          </Button>
          <Button size="sm" onClick={() => load('error')}>
            {zh ? '读取失败' : 'Read failure'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              simulate()
              setPhase('idle')
            }}
          >
            {zh ? '重置' : 'Reset'}
          </Button>
        </ActionRow>
      </div>
      <div className={styles.flow} data-surface="subtle">
        <ActionRow className={styles.controls}>
          {hasContent && (
            <>
              <FilterChip
                ref={filter}
                size="sm"
                label={zh ? '仅看 AVIF' : 'AVIF only'}
                selected={filtering}
                onSelect={() => (filtering ? clear() : refresh('filtering'))}
              />
              <Button
                size="sm"
                ref={failRefresh}
                variant="ghost"
                disabled={filtering}
                onClick={() => refresh('refreshing')}
              >
                {zh ? '模拟刷新失败' : 'Fail refresh'}
              </Button>
            </>
          )}
        </ActionRow>
        <div
          className={styles.content}
          role="region"
          aria-label={zh ? '图片内容' : 'Images'}
          aria-busy={phase === 'loading' || phase === 'retrying' || refreshing || phase === 'retryRefresh'}
        >
          {phase === 'idle' ? (
            <EmptyState
              variant="compact"
              heading="p"
              title={zh ? '选择一个场景加载图片' : 'Choose a scenario to load images'}
            />
          ) : phase === 'empty' ? (
            <EmptyState
              icon={<FolderIcon />}
              title={zh ? '文件夹为空' : 'This folder is empty'}
              description={zh ? '上传图片或将已有图片移到这里。' : 'Upload images or move them here.'}
              live="polite"
            />
          ) : phase === 'error' || phase === 'retrying' ? (
            <ErrorState
              title={zh ? '无法加载图片' : 'Unable to load images'}
              description={zh ? '请稍后重试。' : 'Please try again later.'}
              live="polite"
              actions={
                <Button ref={retry} loading={phase === 'retrying'} onClick={() => load('ready', true)}>
                  {retryLabel}
                </Button>
              }
            />
          ) : phase === 'filtered' ? (
            <EmptyState
              icon={<FunnelIcon />}
              title={zh ? '没有符合条件的图片' : 'No images match your filters'}
              description={zh ? '尝试调整当前筛选条件。' : 'Try changing your filters.'}
              live="polite"
              actions={<Button onClick={clear}>{zh ? '清除筛选' : 'Clear filters'}</Button>}
            />
          ) : (
            <Thumbnails pending={phase === 'loading'} />
          )}
        </div>
        <div ref={notice} className={styles.notice}>
          {updating && <LoadingState label={zh ? '正在更新' : 'Updating'} />}
          {(phase === 'refreshError' || phase === 'retryRefresh') && (
            <InlineNotice
              tone="error"
              live="polite"
              action={{
                label: retryLabel,
                onClick: () => refresh('retryRefresh'),
                pending: phase === 'retryRefresh',
              }}
            >
              {zh ? '刷新失败，已保留原有图片。' : 'Refresh failed. Your previous images are still here.'}
            </InlineNotice>
          )}
        </div>
      </div>
    </section>
  )
}
