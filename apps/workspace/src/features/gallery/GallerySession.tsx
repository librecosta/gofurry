import type { ReactNode } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import type { Navigation } from '../../app/shell/Shell'
import { follow, overviewPath } from '../../app/routes/navigation'
import { copy, type Locale } from '../../i18n/preferences'
import { NavigationItem, Divider } from '../../ui/components/Layout'
import { DragContext, useGalleryDrag } from './Drag'
import { Gallery, Library } from './gallery'
import { sessionError, useGallery } from './folders/folders'
import { useUploads } from './uploads/uploads'

type Props = {
  locale: Locale
  tag: string
  refresh: () => Promise<unknown>
  page: (navigation: Navigation, content: ReactNode, showTree?: boolean) => ReactNode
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
}: Props & { queue: ReturnType<typeof useUploads> }) {
  const gallery = useGallery(tag, refresh)
  const drag = useGalleryDrag(gallery, locale)
  return (
    <DragContext.Provider value={drag.start}>
      {page(
        ({ close, compact, expand }) => (
          <>
            <NavigationItem
              compact={compact}
              href={overviewPath}
              icon={<ArrowLeftIcon />}
              onClick={event => follow(event, close)}
            >
              {copy[locale].back}
            </NavigationItem>
            <Divider />
            <Library compact={compact} expand={expand} gallery={gallery} locale={locale} close={close} />
          </>
        ),
        <Gallery gallery={gallery} locale={locale} queue={queue} error={drag.error} />,
        drag.peek,
      )}
      {drag.overlay}
    </DragContext.Provider>
  )
}
