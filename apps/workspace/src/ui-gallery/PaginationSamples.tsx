import { useEffect, useState } from 'react'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { FileImageIcon } from '@phosphor-icons/react/dist/csr/FileImage'
import type { Locale } from '../i18n/preferences'
import { Button } from '../ui/actions/Actions'
import { Checkbox } from '../ui/choices/Choices'
import { Divider } from '../ui/components/Layout'
import { LoadMore } from '../ui/feedback/LoadMore'
import { Pagination } from '../ui/navigation/Pagination'
import { PaginationBar } from '../ui/navigation/PaginationBar'
import layout from './Containers.module.scss'
import styles from './PaginationSamples.module.scss'

type Sample = { locale: Locale }

function Comparison({ locale }: Sample) {
  const [page, setPage] = useState(5)
  return (
    <div className={styles.pair}>
      {['A · Neutral Solid', 'B · Brand Soft'].map((name, index) => (
        <div key={name} className={index === 1 ? styles.soft : undefined}>
          <h3 className={layout.label}>{name}</h3>
          <Pagination page={page} pageCount={20} locale={locale} label={name} onPageChange={setPage} />
        </div>
      ))}
    </div>
  )
}

function Basics({ locale }: Sample) {
  const zh = locale === 'zh'
  const [first, setFirst] = useState(1)
  const [large, setLarge] = useState(1024)
  const [last, setLast] = useState(5)
  const [compact, setCompact] = useState(5)
  return (
    <div className={styles.pair}>
      <div className={layout.stack}>
        <Pagination
          size="sm"
          locale={locale}
          label={zh ? '少量页码' : 'Short list'}
          page={first}
          pageCount={7}
          onPageChange={setFirst}
        />
        <Pagination
          locale={locale}
          label={zh ? '大量页码' : 'Long list'}
          page={large}
          pageCount={4096}
          onPageChange={setLarge}
        />
      </div>
      <div className={layout.stack}>
        <Pagination
          size="sm"
          locale={locale}
          label={zh ? '末页示例' : 'Last page example'}
          page={last}
          pageCount={5}
          onPageChange={setLast}
        />
        <div className={styles.compact}>
          <Pagination
            locale={locale}
            label={zh ? '紧凑分页' : 'Compact pages'}
            variant="compact"
            page={compact}
            pageCount={20}
            onPageChange={setCompact}
          />
          <Pagination
            locale={locale}
            label={zh ? '禁用分页' : 'Disabled pages'}
            variant="compact"
            disabled
            page={compact}
            pageCount={20}
            onPageChange={setCompact}
          />
        </div>
      </div>
    </div>
  )
}

function Bars({ locale }: Sample) {
  const zh = locale === 'zh'
  const [page, setPage] = useState(2)
  const [pageSize, setSize] = useState(20)
  const common = { locale, page, pageSize, total: 1248, onPageChange: setPage }
  return (
    <div className={styles.bars}>
      <PaginationBar {...common} label={zh ? '总数分页' : 'Total pages'} />
      <PaginationBar
        {...common}
        label={zh ? '范围分页' : 'Pages with range'}
        summary="range"
        pageSizes={[20, 50, 100]}
        onPageSizeChange={size => {
          setSize(size)
          setPage(1)
        }}
      />
      <PaginationBar
        {...common}
        label={zh ? '紧凑操作区' : 'Compact bar'}
        className={styles.narrow}
        variant="compact"
        size="sm"
      />
    </div>
  )
}

const names = [
  'Faolan.png',
  'Winter study.webp',
  'Blue hour.jpg',
  'Sketch 01.png',
  'Amber.png',
  'North lake.jpg',
  'Palette.png',
  'Pines.webp',
  'Soft light.jpg',
]

function Append({ locale }: Sample) {
  const zh = locale === 'zh'
  const [shown, setShown] = useState(3)
  const [fail, setFail] = useState(false)
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const done = shown === names.length
  useEffect(() => {
    if (state !== 'loading') return
    const timer = window.setTimeout(() => {
      if (fail) {
        setState('error')
        setFail(false)
      } else {
        setShown(count => Math.min(count + 3, names.length))
        setState('idle')
      }
    }, 900)
    return () => window.clearTimeout(timer)
  }, [state, fail])
  return (
    <section className={styles.append}>
      <div className={layout.inline}>
        <h2>{zh ? '追加加载' : 'Load more'}</h2>
        <div className={styles.controls}>
          <Checkbox
            size="sm"
            checked={fail}
            disabled={done || state !== 'idle'}
            onCheckedChange={setFail}
            label={zh ? '下次加载失败' : 'Fail next request'}
          />
          <Button
            size="sm"
            variant="ghost"
            icon={<ArrowCounterClockwiseIcon />}
            onClick={() => {
              setState('idle')
              setFail(false)
              setShown(3)
            }}
          >
            {zh ? '重置示例' : 'Reset example'}
          </Button>
        </div>
      </div>
      <ul>
        {names.slice(0, shown).map(name => (
          <li key={name}>
            <FileImageIcon aria-hidden="true" />
            {name}
          </li>
        ))}
      </ul>
      <Divider subtle decorative />
      <LoadMore
        locale={locale}
        state={done ? 'exhausted' : state}
        shown={shown}
        total={names.length}
        onLoadMore={() => setState('loading')}
      />
    </section>
  )
}

export function PaginationSamples({ locale }: Sample) {
  const zh = locale === 'zh'
  return (
    <article className={layout.page + ' ' + styles.samples}>
      <h1>Pagination</h1>
      <section>
        <h2>{zh ? '当前页样式' : 'Current page'}</h2>
        <Comparison locale={locale} />
      </section>
      <section>
        <h2>{zh ? '基础分页' : 'Pagination controls'}</h2>
        <Basics locale={locale} />
      </section>
      <section>
        <h2>{zh ? '分页操作区' : 'Pagination bar'}</h2>
        <Bars locale={locale} />
      </section>
      <Append locale={locale} />
    </article>
  )
}
