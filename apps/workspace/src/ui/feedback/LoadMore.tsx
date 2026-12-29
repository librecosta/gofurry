import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownIcon } from '@phosphor-icons/react/dist/csr/ArrowDown'
import { ArrowClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import type { Locale } from '../../i18n/preferences'
import { Button } from '../actions/Actions'
import styles from './LoadMore.module.scss'

export type LoadMoreProps = {
  state?: 'idle' | 'loading' | 'error' | 'exhausted'
  disabled?: boolean
  shown?: number
  total?: number
  onLoadMore: () => void
  locale?: Locale
}

const messages = {
  en: {
    load: 'Load more',
    loading: 'Loading',
    error: 'Could not load more items',
    retry: 'Retry',
    end: 'All items shown',
    added: 'More items loaded',
  },
  zh: {
    load: '加载更多',
    loading: '正在加载',
    error: '加载失败',
    retry: '重试',
    end: '已显示全部内容',
    added: '已追加内容',
  },
}

export function LoadMore({
  state = 'idle',
  disabled,
  shown,
  total,
  onLoadMore,
  locale = 'en',
}: LoadMoreProps) {
  const text = messages[locale]
  const loading = state === 'loading'
  const failed = state === 'error'
  const done = state === 'exhausted'
  const status = useRef<HTMLDivElement>(null)
  const focused = useRef<HTMLButtonElement | null>(null)
  const [requested, setRequested] = useState(false)
  const format = new Intl.NumberFormat(locale).format
  const count =
    shown === undefined
      ? ''
      : total !== undefined
        ? (locale === 'zh' ? '已显示 ' : 'Showing ') + format(shown) + ' / ' + format(total)
        : locale === 'zh'
          ? '已显示 ' + format(shown) + ' 项'
          : format(shown) + (shown === 1 ? ' item shown' : ' items shown')

  useLayoutEffect(() => {
    if (loading && shown === undefined) setRequested(true)
    if (loading || !focused.current) return
    const target = done ? status.current : focused.current
    if (done) {
      focused.current = null
      if (document.activeElement === document.body) target?.focus({ preventScroll: true })
    }
    // Appending rows can push a still-focused button below the viewport.
    if (target === document.activeElement && target?.matches(':focus-visible')) {
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }, [done, loading, shown])

  return (
    <div className={styles.more}>
      <div
        ref={status}
        className={styles.status}
        role="status"
        aria-atomic="true"
        tabIndex={done ? -1 : undefined}
      >
        {count && <span>{count}</span>}
        {failed && <span>{text.error}</span>}
        {done && <span>{text.end}</span>}
        {loading && <span className={styles.hidden}>{text.loading}</span>}
        {requested && !count && state === 'idle' && <span className={styles.hidden}>{text.added}</span>}
      </div>
      {!done && (
        <Button
          className={styles.load}
          icon={failed ? <ArrowClockwiseIcon /> : <ArrowDownIcon />}
          loading={loading}
          disabled={disabled}
          onFocus={event => {
            focused.current = event.currentTarget
          }}
          onBlur={event => {
            if (event.relatedTarget) focused.current = null
          }}
          onClick={() => {
            if (!disabled && !loading) onLoadMore()
          }}
        >
          {loading ? text.loading : failed ? text.retry : text.load}
        </Button>
      )}
    </div>
  )
}
