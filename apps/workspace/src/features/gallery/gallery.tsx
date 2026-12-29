import { AlbumHeader, useAlbums, picking } from '../collections/Collections'
import { albumID } from '../../app/routes/paths'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type ReactElement,
  type RefObject,
} from 'react'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { copy, type ScrollBehavior } from '../../i18n/preferences'
import { Button, IconButton } from '../../ui/actions/Actions'
import { PageHeader } from '../../ui/components/PageHeader'
import { ScrollArea } from '../../ui/components/ScrollArea'
import { LoadingState } from '../../ui/feedback/Loading'
import { ErrorState } from '../../ui/feedback/States'
import { Tooltip } from '../../ui/floating/Tooltip'
import { Breadcrumb } from '../../ui/navigation/Breadcrumb'
import { FolderDialog } from './folders/FolderDialog'
import { commands, FolderMenu, messageFor, NameEditor, type FolderProps } from './folders/FolderActions'
import { FolderList } from './folders/FolderList'
import { path, root } from './folders/folders'
import { galleryText } from './folders/gallery-text'
import { summaryText, countText } from './statistics'
import { bytes } from './uploads/bytes'
import { ImageLinks } from './images/ImageLinks'
import { useImages, type BrowseMemory } from './images/images'
import { Images } from './images/images-grid'
import { Tools } from './organize/tools'
import { Uploads, useUploadEntry, type useUploads } from './uploads/uploads'
import styles from './Gallery.module.scss'
import { useAnchor, useDisplay, type Display } from './images/useDisplay'
import { Properties } from './images/Details'
import { Viewer } from './images/viewer'
import { useOperations } from './organize/Operations'
import { imageText } from './images/image-text'
import { InlineNotice } from '../../ui/feedback/InlineNotice'
import { useToast } from '../../ui/feedback/Toast'

type Props = FolderProps & {
  memory: RefObject<BrowseMemory | undefined>
  queue: ReturnType<typeof useUploads>
  error: string
}
type Viewport = RefObject<HTMLDivElement | null>

function GalleryHeader({
  gallery,
  locale,
  count,
  upload,
}: FolderProps & { count?: ReactNode; upload: ReactElement }) {
  const { folder, current, action, crumbs } = gallery
  const text = galleryText[locale]
  if (albumID()) return <AlbumHeader upload={upload} />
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
  const content = useRef<HTMLDivElement>(null)
  const { capture, saved } = useAnchor(view, tools)
  const lastWidth = useRef(0)
  const [area, setArea] = useState(0)
  useLayoutEffect(() => {
    const viewport = view.current!
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target === content.current) {
          if (lastWidth.current === entry.contentRect.width) continue
          lastWidth.current = entry.contentRect.width
          capture()
          setArea(entry.contentRect.width)
          continue
        }
        const key = entry.target === header.current ? '--title-height' : '--tools-height'
        const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height
        viewport.parentElement!.style.setProperty(key, height + 'px')
        if (entry.target === tools.current) setWidth(entry.contentRect.width)
      }
    })
    observer.observe(content.current!)
    observer.observe(header.current!)
    observer.observe(tools.current!)
    return () => observer.disconnect()
  }, [view])
  return { header, tools, width, content, area, capture, saved }
}

function Resources({
  gallery,
  locale,
  links,
  memory,
  queue,
  error,
  upload,
  view,
  display: d,
}: Props & { display: Display; links: ImageLinks; upload: ReactElement; view: Viewport }) {
  const { header, tools, width, content, area, capture, saved } = useBands(view)
  const { change } = useAlbums()
  const collection = useImages(
    gallery,
    links,
    (queue?.revisionFor(albumID() || picking() ? null : gallery.current) ?? 0) + change,
    () => void queue?.refresh(),
    {
      memory,
      viewport: view,
      queue,
    },
  )
  const { page, loading, failed, queryKey } = collection
  const display = {
    ...d,
    change: (next: Display['view']) => {
      capture()
      d.change(next)
    },
    resize: (next: Display['size']) => {
      capture()
      d.resize(next)
    },
  }
  const props = { collection, locale }
  const ops = useOperations(props)
  const [target, setTarget] = useState<string>()
  const toast = useToast()
  useEffect(() => {
    if (collection.notice) {
      toast.show({
        message: imageText[locale][collection.notice],
        tone: collection.notice === 'unavailable' ? 'error' : 'success',
      })
      collection.clearNotice()
    }
  }, [collection.notice])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        !(e.target instanceof HTMLElement) ||
        // Expanded tree branches can also own context menus.
        e.target.closest(
          'input,textarea,[contenteditable],form,[aria-haspopup=menu][aria-expanded=true]:not([role=treeitem])',
        ) ||
        document.querySelector('[role=dialog],[role=alertdialog],[role=menu],[role=listbox]')
      )
        return
      const inside = d.main.current?.contains(e.target)
      if (!inside) {
        if (
          e.key === 'Delete' &&
          e.shiftKey &&
          !e.repeat &&
          !e.altKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          e.target.matches('[role=treeitem]')
        ) {
          const id = e.target.closest<HTMLElement>('[data-tree-id]')?.dataset.treeId
          const folder = id && gallery.tree.byId.get(id)
          if (folder) {
            e.preventDefault()
            gallery.open({ kind: 'destroy', folder })
          }
        }
        return
      }
      if (e.key === 'Delete' && e.shiftKey && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey) {
        const folder = gallery.tree.byId.get(
          e.target.closest<HTMLElement>('[data-directory]')?.dataset.directory ?? '',
        )
        const image = page.images.find(
          r => r.id === (e.target as HTMLElement).closest<HTMLElement>('[data-photo]')?.dataset.photo,
        )
        if (folder) gallery.open({ kind: 'destroy', folder })
        else if (collection.selection.rows.length && collection.selection.rows.length <= 100)
          ops.command('destroy')
        else if (collection.selection.rows.length) return
        else if (image) ops.command('destroy', image)
        else return
        e.preventDefault()
      } else if (e.key === 'Escape') {
        if (collection.selection.active) {
          collection.selection.reset()
          if (tools.current?.contains(e.target))
            requestAnimationFrame(() =>
              tools.current
                ?.querySelector<HTMLElement>('[data-select-images]')
                ?.focus({ preventScroll: true }),
            )
        } else if (d.docked) d.toggle(false)
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'a' &&
        e.target.closest('[data-results]')
      ) {
        e.preventDefault()
        collection.selection.all()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  const totals = collection.totals
  const count = totals ? (
    <Tooltip label={summaryText(totals, locale)} disabled={width > 680}>
      <span className={styles.stats} tabIndex={width <= 680 ? 0 : undefined}>
        <span>{countText(totals.total_count, locale)}</span>
        <span> · {bytes(totals.total_bytes, locale)}</span>
      </span>
    </Tooltip>
  ) : null
  const restored = useRef(false)
  useLayoutEffect(() => {
    if (!area || restored.current) return
    restored.current = true
    if (view.current && collection.restoreScroll) view.current.scrollTop = collection.restoreScroll
  }, [area])
  useLayoutEffect(() => {
    setTarget(undefined)
    if (collection.index < 0 && d.drawer) d.toggle(false)
  }, [queryKey, collection.number, collection.size])
  useLayoutEffect(() => {
    if (collection.index < 0) view.current?.scrollTo(0, 0)
  }, [view, queryKey, collection.number, collection.size])
  return (
    <>
      <ScrollArea label={copy[locale].privateGallery} ref={view} className={styles.scroll}>
        <div className={styles.title} ref={header}>
          {picking() && <AlbumHeader upload={null} />}
          <GalleryHeader gallery={gallery} locale={locale} count={count} upload={upload} />
        </div>
        <div className={styles.band} ref={tools} data-tools="">
          <Tools width={width} display={display} ops={ops} collection={collection} locale={locale} />
        </div>
        <div className={styles.content} ref={content}>
          {queue && <Uploads queue={queue} gallery={gallery} locale={locale} />}
          {error && (
            <InlineNotice tone="error" live="assertive">
              {error}
            </InlineNotice>
          )}
          {!gallery.action && gallery.error && (
            <InlineNotice
              tone="error"
              live="assertive"
              close={{ label: locale === 'zh' ? '关闭' : 'Close', onClick: () => gallery.open() }}
            >
              {messageFor(gallery.error, locale)}
            </InlineNotice>
          )}
          {ops.error && (
            <InlineNotice
              tone="error"
              live="assertive"
              close={{ label: locale === 'zh' ? '关闭' : 'Close', onClick: ops.dismiss }}
            >
              {ops.error}
            </InlineNotice>
          )}
          {gallery.missing && <p role="status">{galleryText[locale].folder_not_found}</p>}
          {!albumID() && <FolderList gallery={gallery} locale={locale} list={d.view === 'list'} />}
          <Images
            {...props}
            display={display}
            ops={ops}
            viewport={view}
            width={area}
            anchor={saved}
            upload={upload}
            inspect={image => {
              if (collection.selection.active) setTarget(image.id)
              else {
                collection.activate(image.id)
                d.toggle(true)
              }
            }}
          />
        </div>
      </ScrollArea>
      <Properties
        {...props}
        display={d}
        target={target ? page.images.find(row => row.id === target) : undefined}
        clear={() => setTarget(undefined)}
      />
      {gallery.action && !('place' in gallery.action) && (
        <FolderDialog
          refresh={() => {
            collection.selection.reset()
            collection.activate(undefined)
            collection.reload()
            void queue?.refresh()
          }}
          gallery={gallery}
          locale={locale}
        />
      )}
      {ops.dialogs}
      {collection.index >= 0 && <Viewer {...props} image={page.images[collection.index]} />}
    </>
  )
}

export function Gallery(props: Props & { scrollBehavior: ScrollBehavior }) {
  const text = galleryText[props.locale]
  const { album, limit, zh } = useAlbums()
  if (albumID() && !album)
    return (
      <main data-workspace-design="" data-surface="canvas">
        {limit ? (
          <a href="/workspace/albums/">
            {zh ? '相册不可用，返回相册列表' : 'Album unavailable. Back to albums'}
          </a>
        ) : (
          <LoadingState label={text.loading} centered />
        )}
      </main>
    )
  return <LibraryBrowser {...props} />
}

function LibraryBrowser({ scrollBehavior, ...props }: Props & { scrollBehavior: ScrollBehavior }) {
  const { gallery, locale, queue } = props
  const [links] = useState(() => new ImageLinks())
  const display = useDisplay()
  const entry = useUploadEntry(gallery, locale, queue)
  const view = useRef<HTMLDivElement>(null)
  const text = galleryText[locale]
  const ready =
    gallery.current === null
      ? gallery.loaded || (gallery.initial && !gallery.failed)
      : gallery.loaded && (gallery.current === root || gallery.folder)
  return (
    <>
      <main
        ref={display.main}
        className={styles.gallery}
        data-workspace-design=""
        data-surface="canvas"
        data-scrolling-mode={scrollBehavior}
        {...entry.handlers}
      >
        {ready ? (
          <Resources
            key={gallery.current ?? 'all'}
            display={display}
            {...props}
            links={links}
            upload={entry.button}
            view={view}
          />
        ) : (
          <ScrollArea label={copy[locale].privateGallery} className={styles.scroll}>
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
          </ScrollArea>
        )}
        {entry.portal}
      </main>
    </>
  )
}
