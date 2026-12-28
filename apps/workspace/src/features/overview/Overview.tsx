import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen'
import { LinkIcon } from '@phosphor-icons/react/dist/csr/Link'
import { albumsPath, sharesPath } from '../../app/routes/paths'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { trashPath } from '../../app/routes/paths'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight'
import { overviewPath, galleryPath, follow } from '../../app/routes/navigation'
import { copy, type Locale, type ScrollBehavior } from '../../i18n/preferences'
import { NavGroup, NavItem } from '../../ui/navigation/SidebarNavigation'
import { PageHeader } from '../../ui/components/PageHeader'
import { ScrollArea } from '../../ui/components/ScrollArea'
import styles from './Overview.module.scss'

export function Directory({ locale, close }: { locale: Locale; close?: () => void }) {
  const text = copy[locale]
  return (
    <NavGroup>
      <NavItem
        current={location.pathname === overviewPath}
        href={overviewPath}
        label={text.workspaceOverview}
        icon={SquaresFourIcon}
        onClick={event => follow(event, close)}
      />
      <NavItem
        href={galleryPath}
        label={text.privateGallery}
        icon={ImagesSquareIcon}
        onClick={event => follow(event, close)}
      />
      <NavItem icon={BookOpenIcon} label={locale === 'zh' ? '相册' : 'Albums'} href={albumsPath} />
      <NavItem icon={LinkIcon} label={locale === 'zh' ? '分享管理' : 'Shared links'} href={sharesPath} />
      <NavItem
        current={location.pathname === trashPath}
        href={trashPath}
        label={locale === 'zh' ? '回收站' : 'Trash'}
        icon={TrashIcon}
        onClick={event => follow(event, close)}
      />
    </NavGroup>
  )
}

export function Overview({
  locale,
  scrollBehavior,
  galleryHref = galleryPath,
}: {
  locale: Locale
  scrollBehavior: ScrollBehavior
  galleryHref?: string
}) {
  const text = copy[locale]
  return (
    <main className={styles.overview} data-workspace-design="" data-surface="canvas">
      <ScrollArea label={text.workspaceOverview} className={styles.scroll}>
        <PageHeader
          as="h1"
          title={text.workspaceOverview}
          className={scrollBehavior === 'pinned' ? styles.pinned : undefined}
        />
        <div className={styles.products}>
          <a className={styles.product} data-surface="subtle" href={galleryHref} onClick={follow}>
            <ImagesSquareIcon aria-hidden="true" />
            <span>
              <strong>{text.privateGallery}</strong>
              {text.galleryHint}
            </span>
            <ArrowRightIcon aria-hidden="true" />
          </a>
        </div>
      </ScrollArea>
    </main>
  )
}
