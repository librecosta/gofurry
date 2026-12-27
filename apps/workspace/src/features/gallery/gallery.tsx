import { useLayoutEffect, useRef, useState, type ReactElement, type RefObject } from 'react'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { copy, type ScrollBehavior } from '../../i18n/preferences'
import { Button, IconButton } from '../../ui/actions/Actions'
import { PageHeader } from '../../ui/components/PageHeader'
import { ScrollArea } from '../../ui/components/ScrollArea'
import { LoadingState } from '../../ui/feedback/Loading'
import { ErrorState } from '../../ui/feedback/States'
import { Tooltip } from '../../ui/floating/Tooltip'
import { Breadcrumb } from '../../ui/navigation/Breadcrumb'
import { commands, FolderDialog, FolderMenu, NameEditor, type FolderProps } from './folders/FolderActions'
import { FolderList } from './folders/FolderList'
import { path, root } from './folders/folders'
import { galleryText } from './folders/gallery-text'
import { ImageLinks, useImages } from './images/images'
import { Images } from './images/images-grid'
import { Tools } from './organize/tools'
import { Uploads, useUploadEntry, type useUploads } from './uploads/uploads'
import styles from './Gallery.module.scss'
import './gallery.scss'

type Props = FolderProps & { queue: ReturnType<typeof useUploads>; error: string }
type Viewport = RefObject<HTMLDivElement | null>

function GalleryHeader({
  gallery,
  locale,
  count,
  upload,
}: FolderProps & { count?: string; upload: ReactElement }) {
  const { folder, current, action, crumbs } = gallery
  const text = galleryText[locale]
  const title = current === null ? text.all : (folder?.name ?? text.root)
  const create = () => gallery.open({ kind: 'create', parent: folder?.id ?? null, place: 'cards' })
  return (
    <>
      {folder && (
        <Breadcrumb
          className={styles.path}
          label={text.breadcrumbs}
          ancestorsOnly
          overflowLabel={text.ancestors}
          items={[
            { id: root, label: text.root, href: path(root) },
            ...crumbs.slice(0, -1).map(row => ({ id: row.id, label: row.name, href: path(row.id) })),
          ]}
          onNavigate={id => gallery.navigate(id)}
        />
      )}
      {action?.kind === 'rename' && action.place === 'heading' ? (
        <div className={styles.rename}>
          <NameEditor gallery={gallery} locale={locale} />
        </div>
      ) : (
        <PageHeader
          title={title}
          as="h1"
          headingTabIndex={-1}
          count={count}
          extra={
            folder && (
              <FolderMenu {...commands({ gallery, locale }, 'heading', folder)} disabled={gallery.saving} />
            )
          }
          actions={
            <>
              <Button
                className={styles.create}
                icon={<FolderPlusIcon />}
                disabled={gallery.saving}
                onClick={create}
              >
                {text.create}
              </Button>
              <Tooltip label={text.create}>
                <IconButton
                  className={styles.createSmall}
                  variant="secondary"
                  aria-label={text.create}
                  disabled={gallery.saving}
                  onClick={create}
                >
                  <FolderPlusIcon />
                </IconButton>
              </Tooltip>
              {upload}
            </>
          }
        />
      )}
    </>
  )
}

// Only the sticky offsets depend on measured heights. Native scrolling owns both modes.
function useBands(view: Viewport) {
  const [width, setWidth] = useState(0)
  const header = useRef<HTMLDivElement>(null)
  const tools = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const viewport = view.current!
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        const key = entry.target === header.current ? '--title-height' : '--tools-height'
        const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height
        viewport.parentElement!.style.setProperty(key, height + 'px')
        if (entry.target === tools.current) setWidth(entry.contentRect.width)
      }
    })
    observer.observe(header.current!)
    observer.observe(tools.current!)
    return () => observer.disconnect()
  }, [view])
  return { header, tools, width }
}

function Resources({
  gallery,
  locale,
  links,
  queue,
  error,
  upload,
  view,
}: Props & { links: ImageLinks; upload: ReactElement; view: Viewport }) {
  const { header, tools, width } = useBands(view)
  const collection = useImages(gallery, links, queue?.completed ?? 0, () => void queue?.refresh())
  const { page, loading, failed, queryKey } = collection
  const count =
    !page.images.length && (loading || failed)
      ? undefined
      : new Intl.NumberFormat(locale).format(page.images.length) + (page.next_cursor ? '+' : '')
  useLayoutEffect(() => {
    view.current?.scrollTo(0, 0)
  }, [view, queryKey])
  return (
    <>
      <div className={styles.title} ref={header}>
        <GalleryHeader gallery={gallery} locale={locale} count={count} upload={upload} />
      </div>
      <div className={styles.band} ref={tools}>
        <Tools width={width} collection={collection} locale={locale} />
      </div>
      <div className={styles.content}>
        {queue && <Uploads queue={queue} gallery={gallery} locale={locale} />}
        {error && <p role="alert">{error}</p>}
        {gallery.missing && <p role="status">{galleryText[locale].folder_not_found}</p>}
        <FolderList gallery={gallery} locale={locale} />
        <Images collection={collection} locale={locale} upload={upload} />
      </div>
    </>
  )
}

export function Gallery({ scrollBehavior, ...props }: Props & { scrollBehavior: ScrollBehavior }) {
  const { gallery, locale, queue } = props
  const [links] = useState(() => new ImageLinks())
  const entry = useUploadEntry(gallery, locale, queue)
  const view = useRef<HTMLDivElement>(null)
  const text = galleryText[locale]
  const ready = gallery.loaded && (gallery.current === null || gallery.current === root || gallery.folder)
  return (
    <>
      <main
        className={styles.gallery}
        data-workspace-design=""
        data-surface="canvas"
        data-scrolling-mode={scrollBehavior}
        {...entry.handlers}
      >
        <ScrollArea label={copy[locale].privateGallery} ref={view} className={styles.scroll}>
          {ready ? (
            <Resources
              key={gallery.current ?? 'all'}
              {...props}
              links={links}
              upload={entry.button}
              view={view}
            />
          ) : (
            <div className={styles.content}>
              {queue && <Uploads queue={queue} gallery={gallery} locale={locale} />}
              {gallery.failed ? (
                <ErrorState
                  heading="h1"
                  title={text.failed}
                  actions={<Button onClick={gallery.load}>{text.retry}</Button>}
                />
              ) : (
                <LoadingState label={text.loading} centered />
              )}
            </div>
          )}
        </ScrollArea>
        {entry.portal}
      </main>
      {gallery.action && !('place' in gallery.action) && <FolderDialog gallery={gallery} locale={locale} />}
    </>
  )
}
