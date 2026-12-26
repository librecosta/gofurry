import type { ComponentProps } from 'react'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { copy, type Locale } from '../../i18n/preferences'
import { IconButton } from '../../ui/components/Button'
import { NavigationItem } from '../../ui/components/Layout'
import { Tooltip } from '../../ui/components/Tooltip'
import { galleryText } from './folders/gallery-text'

export function GalleryRail({
  locale,
  inFolder,
  all,
  expand,
}: {
  locale: Locale
  inFolder: boolean
  all: Pick<ComponentProps<'a'>, 'href' | 'onClick'>
  expand?: () => void
}) {
  const text = galleryText[locale]
  return (
    <nav aria-label={copy[locale].gallery}>
      <NavigationItem compact {...all} selected={!inFolder} icon={<ImagesSquareIcon weight="duotone" />}>
        {text.all}
      </NavigationItem>
      <Tooltip label={text.folders} side="right">
        <IconButton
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
