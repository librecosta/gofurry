import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { usePreferences } from '../preferences'
import { ButtonLink } from './ui/actions'
import { Pagination } from './ui/navigation'
import styles from './support.module.scss'

export function ReturnToHub() {
  const zh = usePreferences().locale === 'zh'
  return (
    <ButtonLink variant="ghost" size="compact" href={zh ? '/zh/contribute' : '/contribute'}>
      <ArrowLeftIcon size={16} aria-hidden />
      {zh ? '返回投稿与反馈' : 'Back to submissions and feedback'}
    </ButtonLink>
  )
}

export function AccountPages({ page, total, go, busy }: {
  page: number
  total: number
  go: (page: number) => void
  busy: boolean
}) {
  const zh = usePreferences().locale === 'zh'
  const pageCount = Math.ceil(total / 20)
  if (pageCount <= 1) return null
  return (
    <div className={styles.pager}>
      <Pagination
        variant="numbered"
        page={page}
        pageCount={pageCount}
        onPageChange={go}
        disabled={busy}
        label={zh ? '分页' : 'Pagination'}
        previousLabel={zh ? '上一页' : 'Previous page'}
        nextLabel={zh ? '下一页' : 'Next page'}
        pageLabel={n => zh ? '第 ' + n + ' 页' : 'Page ' + n}
      />
    </div>
  )
}
