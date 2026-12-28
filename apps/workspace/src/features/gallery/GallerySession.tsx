import { Collections, CollectionHome } from '../collections/Collections'
import { albumsPath, sharesPath } from '../../app/routes/paths'
import { ToastProvider } from '../../ui/feedback/Toast'
import type { BrowseMemory } from './images/images'
import { settingsSection, trashPath } from '../../app/routes/paths'
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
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
  uid: number
  locale: Locale
  scrollBehavior: ScrollBehavior
  tag: string
  refresh: () => Promise<unknown>
  page: (navigation: Navigation, content: ReactNode, showTree?: boolean, footer?: ReactNode) => ReactNode
}

// Keep the queue alive off-route, but retain a browsing snapshot only for
// the settings round trip. Changing sessions discards both.
export default function GallerySession({
  active,
  onStorageChange,
  ...props
}: Props & { active: boolean; onStorageChange: (id: string) => void }) {
  const memory = useRef<BrowseMemory>(undefined)
  useEffect(() => {
    if (!active && (!settingsSection(location.pathname) || settingsSection(location.pathname) === 'data'))
      memory.current = undefined
  })
  const queue = useUploads({
    tag: props.tag,
    sessionChanged(reason) {
      if (!sessionError(reason)) return false
      void props.refresh()
      return true
    },
  })
  const visitedTrash = useRef(false)
  useEffect(() => {
    if (location.pathname === trashPath) visitedTrash.current = true
    if (active && visitedTrash.current && queue) {
      visitedTrash.current = false
      void queue.refresh()
    }
  })
  const usage = queue?.storage
  useEffect(() => {
    if (usage)
      onStorageChange(
        [
          usage.used_bytes,
          usage.reserved_bytes,
          usage.uploaded_files,
          usage.pending_files,
          usage.limit_bytes,
          queue.completed,
        ].join('/'),
      )
  }, [usage, queue?.completed, onStorageChange])
  return active ? (
    <ToastProvider
      label={props.locale === 'zh' ? '图库通知' : 'Gallery notifications'}
      closeLabel={props.locale === 'zh' ? '关闭' : 'Close'}
    >
      <Collections
        key={location.pathname}
        tag={props.tag}
        uid={props.uid}
        locale={props.locale}
        revision={queue?.completed ?? 0}
      >
        <GalleryPage {...props} memory={memory} queue={queue} />
      </Collections>
    </ToastProvider>
  ) : null
}

function GalleryPage({
  tag,
  refresh,
  locale,
  page,
  queue,
  memory,
  scrollBehavior,
}: Props & { queue: ReturnType<typeof useUploads>; memory: RefObject<BrowseMemory | undefined> }) {
  const gallery = useGallery(tag, refresh, locale)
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
        location.pathname === albumsPath || location.pathname === sharesPath ? (
          <CollectionHome />
        ) : (
          <Gallery
            scrollBehavior={scrollBehavior}
            gallery={gallery}
            locale={locale}
            queue={queue}
            memory={memory}
            error={drag.error}
          />
        ),
        drag.peek,
        <Storage queue={queue} locale={locale} />,
      )}
      {drag.overlay}
    </DragContext.Provider>
  )
}
