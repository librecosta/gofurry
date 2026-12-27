import { type ReactElement, useMemo, useLayoutEffect, useContext } from 'react'
import { DragContext } from '../Drag'
import { List } from '../../../ui/display/List'
import { thumbScale } from '../../../ui/components/ThumbnailSize'
import { justify } from './layout'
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
import { LoadMore } from '../../../ui/feedback/LoadMore'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { Prints } from '../../../ui/prints'
import { initialFilters } from '../organize/organize'
import type { Collection, Picture } from './images'
import { organizeText } from '../organize/organize-text'
type Props = { collection: Collection; locale: Locale; upload: ReactElement }

function Empty({ collection, locale, upload }: Props) {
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
  props: Props & { display: Display; ops: Operations; inspect: (item: Picture) => void; width: number },
) {
  const { collection, locale, display, ops, inspect, width } = props
  const { page, loading, failed, load, selection } = collection
  const text = imageText[locale]
  // Discard the captured source when a query, write or selection change
  // replaces the images being dragged.
  const { cancel } = useContext(DragContext)
  useLayoutEffect(() => cancel, [cancel, page.images, selection.picked, display.view])
  const gap = width < 440 ? 6 : 8
  const slots = useMemo(
    () =>
      display.view === 'grid'
        ? justify(
            page.images,
            Math.max(1, Math.floor(width)),
            Math.min(190, width * 0.36) * thumbScale[display.size],
            gap,
          )
        : [],
    [width, display.view, display.size, page.images, gap],
  )
  const items = page.images.map((image, n) => (
    <ImageItem
      key={image.id}
      collection={collection}
      locale={locale}
      image={image}
      slot={slots[n]}
      docked={display.docked}
      ops={ops}
      inspect={inspect}
    />
  ))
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
        <div data-results="" data-selecting={selection.active || undefined}>
          {display.view === 'grid' ? (
            <div className={styles.photos} style={{ gap, width: Math.floor(width) }}>
              {items}
            </div>
          ) : (
            <List size="lg" aria-label={galleryText[locale].all}>
              {items}
            </List>
          )}
        </div>
      )}
      {!!page.images.length && (page.next_cursor || failed || loading) && (
        <LoadMore
          state={loading ? 'loading' : failed ? 'error' : 'idle'}
          onLoadMore={collection.loadMore}
          locale={locale}
        />
      )}
    </>
  )
}
