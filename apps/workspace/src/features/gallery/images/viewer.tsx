import { useEffect, useRef, useState, type ComponentType } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { MagnifyingGlassPlusIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlassPlus'
import { MagnifyingGlassMinusIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlassMinus'
import { CornersOutIcon } from '@phosphor-icons/react/dist/csr/CornersOut'
import { CornersInIcon } from '@phosphor-icons/react/dist/csr/CornersIn'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/csr/DownloadSimple'
import { FolderSimpleIcon } from '@phosphor-icons/react/dist/csr/FolderSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { AccountError } from '@gofurry/account/client'
import type { Locale } from '../../../i18n/preferences'
import type { Collection, Picture } from './images'
import { SignedImage } from './signed-image'
import { galleryText } from '../folders/gallery-text'
import { imageText } from './image-text'
import { FolderPicker } from '../folders/FolderPicker'
import { root } from '../folders/folders'
import { Metadata, Failure } from '../organize/tags'
import { problem } from '../organize/organize'
import { organizeText } from '../organize/organize-text'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { bytes } from '../uploads/bytes'

type Props = { collection: Collection; image: Picture; locale: Locale }

function Details({ collection, image, locale }: Props) {
  const { gallery, change, links } = collection
  const text = imageText[locale],
    labels = galleryText[locale]
  const [action, setAction] = useState<'move' | 'delete' | 'edit'>()
  const tools = organizeText[locale]
  const tags = collection.library.tags.filter(row => image.tag_ids?.includes(row.id))
  const [destination, setDestination] = useState(image.folder_id ?? root)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const folderName = (id: string) =>
    gallery.tree
      .ancestors(id)
      .map(item => item.name)
      .join(' / ')
  async function submit(mode: 'move' | 'delete' | 'download', target?: string) {
    if (busy || !gallery.tag) return
    setBusy(true)
    setError('')
    const op = new AbortController()
    controller.current = op
    try {
      if (mode === 'download') {
        const url = await links.get(image, mode, gallery.tag, op.signal)
        if (op.signal.aborted) return
        const a = document.createElement('a')
        a.href = url
        a.download = image.original_filename
        a.referrerPolicy = 'no-referrer'
        a.rel = 'noreferrer'
        a.click()
      } else await change(image, mode === 'delete' ? undefined : target === root ? null : target)
    } catch (e) {
      if (op.signal.aborted || gallery.sessionChanged(e)) return
      if (e instanceof AccountError && e.message === 'image_not_found') {
        collection.select(undefined)
        void collection.load()
      } else
        setError(
          e instanceof AccountError && e.message === 'folder_not_found'
            ? labels.folder_not_found
            : problem(e, locale),
        )
    } finally {
      if (!op.signal.aborted) setBusy(false)
    }
  }
  return (
    <section className="details" aria-label={text.info}>
      <h3>{text.info}</h3>
      {action === 'edit' ? (
        <Metadata collection={collection} image={image} locale={locale} close={() => setAction(undefined)} />
      ) : (
        <>
          <dl>
            {image.author_name && (
              <>
                <dt>{tools.author}</dt>
                <dd>{image.author_name}</dd>
              </>
            )}
            {!!tags.length && (
              <>
                <dt>{tools.tags}</dt>
                <dd>{tags.map(row => row.name).join(' · ')}</dd>
              </>
            )}
            <dt>{text.resolution}</dt>
            <dd>
              {image.width} × {image.height}
            </dd>
            <dt>{text.format}</dt>
            <dd>{image.mime.slice(6).toUpperCase()}</dd>
            <dt>{text.size}</dt>
            <dd>{bytes(image.bytes, locale)}</dd>
            <dt>{text.created}</dt>
            <dd>{new Date(image.created_at).toLocaleString(locale)}</dd>
            <dt>{text.folder}</dt>
            <dd>{image.folder_id ? folderName(image.folder_id) || labels.folder_not_found : labels.root}</dd>
            {image.source_url && /^https?:\/\//i.test(image.source_url) && (
              <>
                <dt>{text.source}</dt>
                <dd>
                  <a href={image.source_url} target="_blank" rel="noreferrer noopener">
                    {image.source_url}
                  </a>
                </dd>
              </>
            )}
          </dl>
          {action ? (
            <form
              onSubmit={e => {
                e.preventDefault()
                if (action !== 'move' || destination !== (image.folder_id ?? root))
                  void submit(action, destination)
              }}
            >
              {action === 'delete' ? (
                <p>{text.remove}</p>
              ) : (
                <FolderPicker
                  locale={locale}
                  tree={gallery.tree}
                  value={destination}
                  onChange={setDestination}
                  disabled={busy}
                  allowed={id => id !== (image.folder_id ?? root)}
                />
              )}
              <div>
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => {
                    setAction(undefined)
                    setError('')
                  }}
                >
                  {labels.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy || (action === 'move' && destination === (image.folder_id ?? root))}
                  data-danger={action === 'delete'}
                >
                  {labels[action]}
                </button>
              </div>
            </form>
          ) : (
            <>
              <button disabled={busy} onClick={() => setAction('edit')}>
                <PencilSimpleIcon />
                {tools.edit}
              </button>
              <button disabled={busy} onClick={() => submit('download')}>
                <DownloadSimpleIcon />
                {text.download}
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  setDestination(image.folder_id ?? root)
                  setAction('move')
                }}
              >
                <FolderSimpleIcon />
                {labels.move}
              </button>
              <button disabled={busy} data-danger onClick={() => setAction('delete')}>
                <TrashIcon />
                {labels.delete}
              </button>
            </>
          )}
        </>
      )}
      <Failure collection={collection} locale={locale} error={error} />
    </section>
  )
}

export function Viewer(props: Props) {
  const { collection, locale, image } = props
  const { index, page, select, next } = collection
  const text = imageText[locale]
  const popup = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const [originalID, setOriginalID] = useState<string>()
  const original = originalID === image.id
  useEffect(() => {
    setOriginalID(undefined)
    setZoom(1)
  }, [image.id])
  const [full, setFull] = useState(false)
  const [details, setDetails] = useState(() => window.innerWidth >= 800)
  const prev = () => {
    if (index > 0) select(page.images[index - 1].id)
  }
  const scale = (delta: number) => setZoom(z => Math.max(0.5, Math.min(5, z + delta)))
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement === popup.current)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  useEffect(() => {
    const el = viewport.current
    if (el) {
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
    }
  }, [zoom, image.id])
  function fullscreen() {
    if (full && document.fullscreenElement) void document.exitFullscreen()
    else if (document.fullscreenEnabled) void popup.current?.requestFullscreen().catch(() => setFull(true))
    else setFull(!full)
  }
  function icon(label: string, Icon: ComponentType, click: () => void, disabled = false) {
    return (
      <button type="button" onClick={click} title={label} aria-label={label} disabled={disabled}>
        <Icon />
      </button>
    )
  }
  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open) select(undefined)
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup
          ref={popup}
          className="viewer"
          data-full={full}
          onKeyDown={e => {
            if (
              e.target instanceof HTMLSelectElement ||
              e.target instanceof HTMLInputElement ||
              (e.target as Element).closest('form')
            )
              return
            if (e.key === 'ArrowLeft') prev()
            else if (e.key === 'ArrowRight') next()
            else if (e.key === '+' || e.key === '=') scale(0.5)
            else if (e.key === '-') scale(-0.5)
            else return
            e.preventDefault()
          }}
        >
          <div className="viewer-heading">
            <Dialog.Title title={image.original_filename}>{image.original_filename}</Dialog.Title>
            <button onClick={() => setOriginalID(original ? undefined : image.id)}>
              {original ? text.preview : text.original}
            </button>
            {icon(text.info, InfoIcon, () => {
              if (full) {
                fullscreen()
                setDetails(true)
              } else setDetails(v => !v)
            })}
            {icon(full ? text.exit : text.fullscreen, full ? CornersInIcon : CornersOutIcon, fullscreen)}
            <Dialog.Close aria-label={text.close}>
              <XIcon />
            </Dialog.Close>
          </div>
          <div className="viewer-body">
            <div className="stage">
              <div className="viewport" ref={viewport}>
                <div style={{ width: zoom * 100 + '%', height: zoom * 100 + '%', margin: 'auto' }}>
                  <SignedImage
                    key={image.id + String(original)}
                    {...props}
                    use={original ? 'original' : 'preview'}
                  />
                </div>
              </div>
              <div className="view-controls">
                {icon(text.previous, CaretLeftIcon, prev, !index)}
                {icon(text.out, MagnifyingGlassMinusIcon, () => scale(-0.5), zoom <= 0.5)}
                <button title={text.fit} aria-label={text.fit} onClick={() => setZoom(1)}>
                  {zoom * 100}%
                </button>
                {icon(text.in, MagnifyingGlassPlusIcon, () => scale(0.5), zoom >= 5)}
                {icon(text.next, CaretRightIcon, next, index === page.images.length - 1 && !page.next_cursor)}
              </div>
              {collection.failed && <p role="alert">{text.failed}</p>}
            </div>
            {details && !full && <Details key={image.id} {...props} />}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
