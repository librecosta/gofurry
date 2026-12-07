import { Button as BaseButton } from '@base-ui/react/button'
import { Link } from '@tanstack/react-router'
import { Tabs as BaseTabs } from '@base-ui/react/tabs'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { IconButton } from './actions'
import styles from './navigation.module.scss'

type NavigationVariant = 'editorial' | 'soft'

function TabList({ variant = 'editorial', ...props }: Omit<BaseTabs.List.Props, 'className'> & { variant?: NavigationVariant }) {
  return <BaseTabs.List {...props} className={styles.navList} data-variant={variant} />
}

function Tab(props: Omit<BaseTabs.Tab.Props, 'className'>) {
  return <BaseTabs.Tab {...props} className={styles.navItem} />
}

export const Tabs = { Root: BaseTabs.Root, List: TabList, Tab, Panel: BaseTabs.Panel }

export function PageNav({ label, variant = 'editorial', items }: {
  label: string
  variant?: NavigationVariant | 'channel'
  items: readonly { href: string; label: string; current?: boolean | 'location' }[]
}) {
  return <nav aria-label={label} className={styles.navList} data-variant={variant}>
    {items.map(item => {
      const current = item.current === true ? 'page' : item.current || undefined
      return variant === 'channel'
        ? <Link key={item.href} to={item.href} activeOptions={{ exact: true }} aria-current={current} className={styles.navItem}>{item.label}</Link>
        : <a key={item.href} href={item.href} aria-current={current} className={styles.navItem}>{item.label}</a>
    })}
  </nav>
}

export function Pagination({ page, pageCount, onPageChange, variant = 'numbered', disabled,
  label = 'Pagination', previousLabel = 'Previous page', nextLabel = 'Next page', pageLabel,
}: {
  page: number
  pageCount: number
  onPageChange: (page: number) => void
  variant?: 'numbered' | 'compact'
  disabled?: boolean
  label?: string
  previousLabel?: string
  nextLabel?: string
  pageLabel?: (page: number) => string
}) {
  if (pageCount < 1) return null

  return <nav aria-label={label} className={styles.pagination}>
    <IconButton aria-label={previousLabel} className={styles.previous} disabled={disabled || page <= 1} onClick={() => onPageChange(page - 1)}>
      <CaretLeftIcon />
    </IconButton>
    {variant === 'compact' ? <output className={styles.pageCount}>{page} / {pageCount}</output>
      : <div className={styles.pageNumbers}>
        {visiblePages(page, pageCount).map(item => typeof item === 'number'
          ? <BaseButton key={item} type="button" className={styles.pageNumber} disabled={disabled}
            aria-label={pageLabel?.(item) ?? `Page ${item}`} aria-current={page === item ? 'page' : undefined}
            onClick={() => { if (item !== page) onPageChange(item) }}>{item}</BaseButton>
          : <span key={item} className={styles.pageGap} aria-hidden="true">…</span>)}
      </div>}
    <IconButton aria-label={nextLabel} className={styles.next} disabled={disabled || page >= pageCount} onClick={() => onPageChange(page + 1)}>
      <CaretRightIcon />
    </IconButton>
  </nav>
}

function visiblePages(page: number, pageCount: number) {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1)

  let visible = [1, page - 1, page, page + 1, pageCount]
  if (page <= 3) visible = [1, 2, 3, pageCount - 1, pageCount]
  if (page >= pageCount - 2) visible = [1, 2, pageCount - 2, pageCount - 1, pageCount]

  return visible.flatMap<number | string>((number, index) => {
    const previous = visible[index - 1] ?? 0
    if (number - previous === 2) return [number - 1, number]
    if (number - previous > 2) return [`gap-${previous}`, number]
    return [number]
  })
}

export function Breadcrumb({ items, current, currentLang, label = 'Breadcrumb' }: {
  items: readonly { href: string; label: string; internal?: boolean }[]
  current: string
  currentLang?: string
  label?: string
}) {
  return <nav aria-label={label}>
    <ol className={styles.breadcrumb}>
      {items.map((item, index) => <li key={item.href}>
        {index > 0 && <CaretRightIcon size={12} aria-hidden="true" />}
        {item.internal ? <Link to={item.href.split('?')[0]} href={item.href}>{item.label}</Link> : <a href={item.href}>{item.label}</a>}
      </li>)}
      <li aria-current="page">
        {items.length > 0 && <CaretRightIcon size={12} aria-hidden="true" />}
        <span lang={currentLang}>{current}</span>
      </li>
    </ol>
  </nav>
}
