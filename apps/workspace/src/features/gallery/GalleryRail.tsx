import { CollectionNav } from '../collections/Collections'
import type { ComponentProps } from 'react'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { copy, type Locale } from '../../i18n/preferences'
import { IconButton } from '../../ui/actions/Actions'
import { NavItem } from '../../ui/navigation/SidebarNavigation'
import { Tooltip } from '../../ui/floating/Tooltip'
import styles from './GalleryRail.module.scss'
import { galleryText } from './folders/gallery-text'

export function GalleryRail({
  locale,
  inFolder,
  all,
  expand,
}: {
  locale: Locale
  inFolder: boolean
  all: Pick<ComponentProps<'a'>, 'onClick'> & { href: string }
  expand?: () => void
}) {
  const text = galleryText[locale]
  return (
    <nav className={styles.rail} aria-label={copy[locale].gallery}>
      <NavItem
        {...all}
        current={!inFolder && location.pathname.includes('/gallery/')}
        label={text.all}
        icon={ImagesSquareIcon}
      />
      <CollectionNav locale={locale} />
      <Tooltip label={text.folders} side="right">
        <IconButton
          size="lg"
          data-folder-rail=""
          aria-label={text.folders}
          aria-current={inFolder ? 'page' : undefined}
          aria-expanded={false}
          onClick={expand}
        >
          <FolderIcon weight="duotone" />
        </IconButton>
      </Tooltip>
    </nav>
  )
}
