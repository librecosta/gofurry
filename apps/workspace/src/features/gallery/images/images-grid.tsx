import { useContext, type ReactElement } from 'react'
import { DragContext } from '../Drag'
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
import type { Collection } from './images'
import { Viewer } from './viewer'
import { SignedImage } from './signed-image'
import { organizeText } from '../organize/organize-text'
import './images.scss'
import '../organize/organize.scss'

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

export function Images(props: Props) {
  const { collection, locale } = props
  const start = useContext(DragContext)
  const { page, loading, failed, notice, index, select, load, selection } = collection
  const text = imageText[locale]
  return (
    <>
      {notice && <p role="status">{text[notice]}</p>}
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
      {page.images.length > 0 && (
        <div className="photos">
          {page.images.map(image => {
            const ratio = Math.max(0.33, Math.min(4, image.width / image.height))
            return (
              <button
                type="button"
                key={image.id}
                onDragStart={event => event.preventDefault()}
                onPointerDown={event => start(event, { collection, image })}
                title={image.original_filename}
                aria-label={image.original_filename}
                style={{
                  flexGrow: ratio * 10,
                  flexBasis: 'min(' + ratio * 190 + 'px, ' + ratio * 34 + 'vw)',
                  maxWidth: 'min(100%, ' + ratio * 266 + 'px)',
                  aspectRatio: String(ratio),
                }}
                aria-pressed={selection.active ? selection.picked.has(image.id) : undefined}
                onClick={e => selection.click(e, image.id, select)}
              >
                <SignedImage collection={collection} image={image} locale={locale} use="thumbnail" />
                {selection.active && (
                  <span className="pick" aria-hidden>
                    {selection.picked.has(image.id) ? '✓' : ''}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
      {!!page.images.length && (page.next_cursor || failed || loading) && (
        <LoadMore
          state={loading ? 'loading' : failed ? 'error' : 'idle'}
          onLoadMore={collection.loadMore}
          locale={locale}
        />
      )}
      {index >= 0 && <Viewer collection={collection} image={page.images[index]} locale={locale} />}
    </>
  )
}
