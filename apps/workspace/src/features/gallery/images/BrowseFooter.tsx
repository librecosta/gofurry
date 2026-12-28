import { useEffect, useRef, useState, type RefObject } from 'react'
import { PaginationBar } from '../../../ui/navigation/PaginationBar'
import { LoadMore } from '../../../ui/feedback/LoadMore'
import { TextField } from '../../../ui/fields/TextField'
import { Button } from '../../../ui/actions/Actions'
import { pageSizes } from '../../../i18n/galleryPreferences'
import type { CollectionProps } from './images'
import styles from './Images.module.scss'

type Props = CollectionProps & { viewport: RefObject<HTMLDivElement | null> }

function Continuous({ collection, locale, viewport }: Props) {
  const end = useRef<HTMLDivElement>(null)
  const { page, failed, loading, index, loadMore } = collection
  const supported = typeof IntersectionObserver !== 'undefined'
  const request = useRef(loadMore)
  request.current = loadMore
  const cursor = page.next_cursor
  const observe = supported && cursor && !loading && !failed && index < 0
  useEffect(() => {
    const root = viewport.current,
      node = end.current
    if (!observe || !root || !node) return
    let observer: IntersectionObserver | undefined
    let closed = false
    const connect = () => {
      observer?.disconnect()
      const height = root.clientHeight
      if (!height) return
      observer = new IntersectionObserver(
        (entries, self) => {
          if (closed || observer !== self || !entries.some(e => e.isIntersecting)) return
          self.disconnect()
          closed = true
          void request.current()
        },
        { root, rootMargin: '0px 0px ' + height + 'px 0px' },
      )
      observer.observe(node)
    }
    const resize = new ResizeObserver(connect)
    resize.observe(root)
    return () => {
      closed = true
      resize.disconnect()
      observer?.disconnect()
    }
  }, [observe, cursor, viewport])
  if (!cursor && !failed) return null
  return (
    <div ref={end} className={styles.end} data-load-edge="">
      {(!supported || failed || loading) && (
        <LoadMore
          state={failed ? 'error' : loading ? 'loading' : 'idle'}
          onLoadMore={loadMore}
          locale={locale}
        />
      )}
    </div>
  )
}

export function BrowseFooter(props: Props) {
  const { collection: c, locale } = props
  const [jump, setJump] = useState('')
  if (!c.paged) return <Continuous {...props} />
  const zh = locale === 'zh',
    label = zh ? '跳到指定页' : 'Go to page'
  const value = Number(jump)
  const valid = /^\d+$/.test(jump) && value >= 1 && value <= c.pageCount
  return (
    <>
      {c.failed && <LoadMore state="error" onLoadMore={c.loadMore} locale={locale} />}
      {c.totals && c.pageCount > 1 && (
        <div className={styles.paging}>
          <PaginationBar
            size="sm"
            locale={locale}
            summary="range"
            page={c.number}
            pageSize={c.size}
            total={c.totals.total_count}
            pageSizes={pageSizes}
            onPageSizeChange={c.resize}
            onPageChange={c.jump}
            disabled={c.loading}
          />
          <form
            onSubmit={e => {
              e.preventDefault()
              if (valid) {
                c.jump(value)
                setJump('')
              }
            }}
          >
            <TextField
              hideLabel
              label={label}
              size="sm"
              inputMode="numeric"
              autoComplete="off"
              value={jump}
              onChange={e => setJump(e.target.value)}
              placeholder={String(c.number)}
              aria-invalid={!!jump && !valid}
            />
            <span>/ {c.pageCount}</span>
            <Button size="sm" type="submit" disabled={c.loading || !valid}>
              {zh ? '跳转' : 'Go'}
            </Button>
          </form>
        </div>
      )}
    </>
  )
}
