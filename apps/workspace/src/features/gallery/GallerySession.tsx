import type { ReactNode } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import type { Navigation } from '../../app/shell/Shell'
import { follow, overviewPath } from '../../app/routes/navigation'
import { copy, type Locale, type ScrollBehavior } from '../../i18n/preferences'
import { NavItem, NavSeparator } from '../../ui/navigation/SidebarNavigation'
import { DragContext, useGalleryDrag } from './Drag'
import { Gallery } from './gallery'
import { Library } from './folders/Library'
import { Storage } from './uploads/Storage'
import { sessionError, useGallery } from './folders/folders'
import { useUploads } from './uploads/uploads'

type Props = {
  locale: Locale
  scrollBehavior: ScrollBehavior
  tag: string
  refresh: () => Promise<unknown>
  page: (navigation: Navigation, content: ReactNode, showTree?: boolean, footer?: ReactNode) => ReactNode
}

// Only the queue survives an in-app visit to Overview. Changing sessions unmounts it.
export default function GallerySession({ active, ...props }: Props & { active: boolean }) {
  const queue = useUploads({
    tag: props.tag,
    sessionChanged(reason) {
      if (!sessionError(reason)) return false
      void props.refresh()
      return true
    },
  })
  return active ? <GalleryPage {...props} queue={queue} /> : null
}

function GalleryPage({
  tag,
  refresh,
  locale,
  page,
  queue,
  scrollBehavior,
}: Props & { queue: ReturnType<typeof useUploads> }) {
  const gallery = useGallery(tag, refresh)
  const drag = useGalleryDrag(gallery, locale)
  return (
    <DragContext.Provider value={drag.context}>
      {page(
        ({ close, compact, expand }) => (
          <>
            <NavItem
              href={overviewPath}
              icon={ArrowLeftIcon}
              label={copy[locale].back}
              onClick={event => follow(event, close)}
            />
            <NavSeparator />
            <Library compact={compact} expand={expand} gallery={gallery} locale={locale} close={close} />
          </>
        ),
        <Gallery
          scrollBehavior={scrollBehavior}
          gallery={gallery}
          locale={locale}
          queue={queue}
          error={drag.error}
        />,
        drag.peek,
        <Storage queue={queue} locale={locale} />,
      )}
      {drag.overlay}
    </DragContext.Provider>
  )
}
