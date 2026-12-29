import { EmptyAlbum, useAlbums } from '../../collections/Collections'
import { type ReactElement, type RefObject, useRef, useMemo, useLayoutEffect, useContext } from 'react'
import { DragContext } from '../Drag'
import { List } from '../../../ui/display/List'
import { thumbScale } from '../../../ui/components/ThumbnailSize'
import { useRows } from './useRows'
import type { Display } from './useDisplay'
import type { Operations } from '../organize/Operations'
import { ImageItem } from './ImageItem'
import styles from './Images.module.scss'
import { copy, type Locale } from '../../../i18n/preferences'
import { galleryText } from '../folders/gallery-text'
import { imageText } from './image-text'
import { Button } from '../../../ui/actions/Actions'
import { EmptyState, ErrorState } from '../../../ui/feedback/States'
import { LoadingState } from '../../../ui/feedback/Loading'
import { BrowseFooter } from './BrowseFooter'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { Prints } from '../../../ui/prints'
import { initialFilters } from '../organize/organize'
import type { Collection, Picture } from './images'
import { organizeText } from '../organize/organize-text'
type Props = { collection: Collection; locale: Locale; upload: ReactElement }

function Empty({ collection, locale, upload }: Props) {
  const { album } = useAlbums()
  const { gallery, filtered, term, filters } = collection
  const text = organizeText[locale]
  const labels = galleryText[locale]
  if (filtered) {
    const conditions = Object.values(filters).some(value => value.length)
    return (
      <EmptyState
        heading="h2"
        live="polite"
        title={text.none}
        icon={<MagnifyingGlassIcon />}
        description={text.tryAgain}
        actions={
          <Button
            onClick={() => {
              collection.setTerm('')
              collection.setFilters(initialFilters)
            }}
          >
            {term.trim() ? (conditions ? text.clearBoth : text.clear) : text.clearFilters}
          </Button>
        }
      />
    )
  }
  if (album) return <EmptyAlbum album={album} upload={upload} />
  if (gallery.action?.kind === 'create') return null
  if (gallery.current)
    return gallery.tree.children.has(gallery.current) ? null : (
      <EmptyState heading="h2" title={labels.empty} description={labels.hint} icon={<FolderIcon />} />
    )
  return (
    <EmptyState
      heading="h2"
      variant="illustrated"
      title={copy[locale].empty}
      illustration={<Prints />}
      description={copy[locale].hint}
      actions={upload}
    />
  )
}

export function Images(
  props: Props & {
    anchor: RefObject<{ id: string; top: number } | null>
    viewport: RefObject<HTMLDivElement | null>
    display: Display
    ops: Operations
    inspect: (item: Picture) => void
    width: number
  },
) {
  const { collection, locale, display, ops, inspect, width } = props
  const { page, loading, failed, load, selection } = collection
  const text = imageText[locale]
  // Discard the captured source when a query, write or selection change
  // replaces the images being dragged.
  const { start, cancel } = useContext(DragContext)
  const handlers = { start, collection, ops, inspect, docked: display.docked }
  const actions = useRef(handlers)
  useLayoutEffect(() => {
    actions.current = handlers
  })
  const {
    links,
    gallery: { tag },
  } = collection
  const reader = useMemo(
    () => ({
      links,
      gallery: {
        tag,
        sessionChanged: (reason: unknown) => actions.current.collection.gallery.sessionChanged(reason),
      },
    }),
    [links, tag],
  )
  // Appending at the end leaves the captured drag source intact.
  useLayoutEffect(() => cancel, [cancel, page.images[0], selection.picked, display.view])
  const gap = width < 440 ? 6 : 8
  const grid = display.view === 'grid'
  const layout = useRows(
    page.images,
    Math.floor(width),
    grid ? Math.min(190, width * 0.36) * thumbScale[display.size] : 0,
    gap,
    { viewport: props.viewport, anchor: props.anchor, appendedAt: page.appendedAt, paged: collection.paged },
  )
  function render(image: Picture, slot?: { width: number; height: number }) {
    const selected = selection.picked.has(image.id)
    const item = (
      <ImageItem
        key={image.id}
        reader={reader}
        locale={locale}
        image={image}
        actions={actions}
        grid={grid}
        selected={selected}
        selecting={selection.active}
        current={collection.active?.id === image.id}
        downloading={ops.downloading}
      />
    )
    return slot ? (
      <div key={image.id} className={styles.tile} style={slot} data-selected={selected || undefined}>
        {item}
      </div>
    ) : (
      item
    )
  }
  return (
    <>
      {!page.images.length &&
        (loading ? (
          <LoadingState centered label={text.loading} />
        ) : failed ? (
          <ErrorState
            heading="h2"
            live="assertive"
            title={text.failed}
            actions={<Button onClick={() => void load()}>{galleryText[locale].retry}</Button>}
          />
        ) : (
          <Empty {...props} />
        ))}
      {page.images.length > 0 && width > 0 && (
        <div
          ref={layout.host}
          style={layout.style}
          data-start={layout.start}
          data-loaded={page.images.length}
          data-results=""
          data-selecting={selection.active || undefined}
        >
          {grid ? (
            layout.rows.map(row => (
              <div
                key={row.start}
                className={styles.photos}
                style={{
                  gap,
                  width: Math.floor(width),
                  marginBlockEnd: row.start + row.widths.length < layout.end ? gap : 0,
                }}
              >
                {row.widths.map((width, n) =>
                  render(page.images[row.start + n], { width, height: row.height }),
                )}
              </div>
            ))
          ) : (
            <List size="lg" aria-label={galleryText[locale].all}>
              {page.images.slice(layout.start, layout.end).map(image => render(image))}
            </List>
          )}
        </div>
      )}
      {!!page.images.length && width > 0 && (
        <BrowseFooter collection={collection} locale={locale} viewport={props.viewport} />
      )}
    </>
  )
}
