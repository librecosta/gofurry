import { Collections, CollectionHome } from '../collections/Collections'
import { ToastProvider } from '../../ui/feedback/Toast'
import type { BrowseMemory } from './images/images'
import { GuideLink } from '../settings/Settings'
import { albumsPath, isGuide, settingsSection, sharesPath, trashPath } from '../../app/routes/paths'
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
import { sessionError, useGallery, type GalleryState } from './folders/folders'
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
// settings or the guide. Changing sessions discards both.
export default function GallerySession({
  active,
  onStorageChange,
  ...props
}: Props & { active: boolean; onStorageChange: (id: string) => void }) {
  const memory = useRef<BrowseMemory>(undefined)
  useEffect(() => {
    if (active) return
    if (
      !isGuide(location.pathname) &&
      (!settingsSection(location.pathname) || settingsSection(location.pathname) === 'data')
    ) {
      memory.current = undefined
      return
    }
    const snapshot = memory.current
    if (!snapshot) return
    const timer = setTimeout(
      () => {
        if (memory.current === snapshot) {
          snapshot.page = undefined
          snapshot.totals = undefined
          snapshot.picked = new Set()
        }
      },
      Math.max(0, 60000 - (performance.now() - snapshot.saved)),
    )
    return () => clearTimeout(timer)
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
          queue.published,
        ].join('/'),
      )
  }, [usage, queue?.published, onStorageChange])
  return active ? (
    <ToastProvider
      label={props.locale === 'zh' ? '图库通知' : 'Gallery notifications'}
      closeLabel={props.locale === 'zh' ? '关闭' : 'Close'}
    >
      <Active {...props} memory={memory} queue={queue} />
    </ToastProvider>
  ) : null
}

type ActiveProps = Props & {
  queue: ReturnType<typeof useUploads>
  memory: RefObject<BrowseMemory | undefined>
}

// A fresh collection boundary resets editors on navigation. The folder tree
// belongs to the signed workspace, not to an individual album or share.
function Active({ queue, memory, ...props }: ActiveProps) {
  const gallery = useGallery(props.tag, props.refresh, props.locale)
  const last = useRef(queue?.published ?? 0)
  useEffect(() => {
    if (queue && queue.published !== last.current) {
      last.current = queue.published
      gallery.refreshUsage()
    }
  }, [queue?.published])
  return (
    <Collections
      key={location.pathname}
      tag={props.tag}
      uid={props.uid}
      locale={props.locale}
      revision={queue?.published ?? 0}
    >
      <GalleryPage gallery={gallery} {...props} memory={memory} queue={queue} />
    </Collections>
  )
}

function GalleryPage({
  gallery,
  locale,
  page,
  queue,
  memory,
  scrollBehavior,
}: ActiveProps & { gallery: GalleryState }) {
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
        <>
          <div data-guide-link="">
            <GuideLink gallery locale={locale} />
          </div>
          <Storage queue={queue} locale={locale} />
        </>,
      )}
      {drag.overlay}
    </DragContext.Provider>
  )
}
