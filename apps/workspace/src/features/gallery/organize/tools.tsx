import { useEffect, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { FunnelSimpleIcon } from '@phosphor-icons/react/dist/csr/FunnelSimple'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { CheckSquareIcon } from '@phosphor-icons/react/dist/csr/CheckSquare'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { request } from '@gofurry/account/client'
import { root } from '../folders/folders'
import { galleryText } from '../folders/gallery-text'
import { imageText } from '../images/image-text'
import { organizeText } from './organize-text'
import { initialFilters, sorts, problem } from './organize'
import { TagPicker, Failure, type ToolProps } from './tags'
import { bytes } from '../uploads/uploads'
import type { Picture } from '../images/images'

const orientations = ['landscape', 'portrait', 'square'] as const
const formats = ['jpeg', 'png', 'webp', 'avif']
const operations = ['add_tags', 'remove_tags', 'move', 'delete'] as const
type Operation = (typeof operations)[number]
type Panel = { kind: 'filters' } | { kind: 'manage' } | { kind: Operation; rows: Picture[] }

function Suggest({
  collection,
  locale,
  field,
  value,
  set,
}: ToolProps & { field: 'author' | 'host'; value: string; set: (value: string) => void }) {
  const text = organizeText[locale]
  const [choices, show] = useState<string[]>([])
  const [failed, fail] = useState(false)
  const { tag, sessionChanged } = collection.gallery
  useEffect(() => {
    if (!tag) return
    const op = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const result = await request<{ values: string[] }>(
          'gallery/images/options?' + new URLSearchParams({ field, q: value }),
          { signal: op.signal, headers: { 'X-GoFurry-Session': tag } },
        )
        if (!op.signal.aborted) {
          show(result.values)
          fail(false)
        }
      } catch (error) {
        if (!op.signal.aborted && !sessionChanged(error)) fail(true)
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      op.abort()
    }
  }, [field, value, tag])
  return (
    <label>
      {text[field]}
      <input
        type="search"
        autoComplete="off"
        list={field}
        value={value}
        placeholder={text.any}
        onChange={e => set(e.target.value)}
      />
      <datalist id={field}>
        {choices.map(v => (
          <option key={v} value={v} />
        ))}
      </datalist>
      {failed && <span role="alert">{text.optionError}</span>}
    </label>
  )
}

function Filters(props: ToolProps & { close: () => void }) {
  const { collection, locale, close } = props
  const text = organizeText[locale]
  const [draft, set] = useState(collection.filters)
  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        collection.setFilters({ ...draft, author: draft.author.trim(), host: draft.host.trim() })
        close()
      }}
    >
      <div className="filter-grid">
        {(['author', 'host'] as const).map(field => (
          <Suggest
            key={field}
            {...props}
            field={field}
            value={draft[field]}
            set={value => set({ ...draft, [field]: value })}
          />
        ))}
        <label>
          {imageText[locale].format}
          <select value={draft.mime} onChange={e => set({ ...draft, mime: e.target.value })}>
            <option value="">{text.any}</option>
            {formats.map(type => (
              <option key={type} value={'image/' + type}>
                {type.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <label>
          {text.orientation}
          <select value={draft.orientation} onChange={e => set({ ...draft, orientation: e.target.value })}>
            <option value="">{text.any}</option>
            {orientations.map(key => (
              <option key={key} value={key}>
                {text[key]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <TagPicker {...props} ids={draft.tags} change={tags => set({ ...draft, tags })} />
      <small>{text.match}</small>
      <footer>
        <button type="button" onClick={() => set(initialFilters)}>
          {text.reset}
        </button>
        <button type="submit">{text.apply}</button>
      </footer>
    </form>
  )
}

function Batch(
  props: ToolProps & {
    panel: { kind: Operation; rows: Picture[] }
    close: () => void
    lock: (v: boolean) => void
    busy: boolean
  },
) {
  const {
    collection,
    locale,
    close,
    busy,
    lock,
    panel: { kind, rows },
  } = props
  const { gallery } = collection
  const text = organizeText[locale],
    labels = galleryText[locale]
  const [folder, setFolder] = useState(root)
  const [tags, setTags] = useState<string[]>([])
  const [error, setError] = useState('')
  const tagging = kind === 'add_tags' || kind === 'remove_tags'
  async function submit() {
    if (busy) return
    lock(true)
    const ids = rows.map(row => row.id)
    try {
      await collection.update(
        'batch',
        'POST',
        {
          action: kind,
          image_ids: ids,
          expected_updated_at: Object.fromEntries(rows.map(row => [row.id, row.updated_at])),
          ...(kind === 'move'
            ? { folder_id: folder === root ? null : folder }
            : tagging
              ? { tag_ids: tags }
              : {}),
        },
        kind === 'delete' ? ids : [],
      )
      close()
    } catch (reason) {
      if (!gallery.sessionChanged(reason)) setError(problem(reason, locale))
    } finally {
      lock(false)
    }
  }
  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        void submit()
      }}
    >
      <Dialog.Description>
        {kind === 'delete'
          ? text.deleteCount(rows.length) +
            ' · ' +
            bytes(
              rows.reduce((sum, row) => sum + row.bytes, 0),
              locale,
            )
          : text.count(rows.length)}
      </Dialog.Description>
      {kind === 'move' && (
        <label>
          {labels.destination}
          <select value={folder} onChange={e => setFolder(e.target.value)}>
            <option value={root}>{labels.root}</option>
            {gallery.tree.descendants(root).map(row => (
              <option key={row.id} value={row.id}>
                {gallery.tree
                  .ancestors(row.id)
                  .map(item => item.name)
                  .join(' / ')}
              </option>
            ))}
          </select>
        </label>
      )}
      {tagging && <TagPicker {...props} ids={tags} change={setTags} create={kind === 'add_tags'} />}
      <Failure {...props} error={error} />
      <footer>
        <Dialog.Close disabled={busy}>{labels.cancel}</Dialog.Close>
        <button type="submit" disabled={busy || (tagging && !tags.length)} data-danger={kind === 'delete'}>
          {tagging ? text[kind] : labels[kind]}
        </button>
      </footer>
    </form>
  )
}

export function Tools(props: ToolProps) {
  const { collection, locale } = props
  const { term, setTerm, filters, setFilters, sort, setSort, selection, library, page } = collection
  const text = organizeText[locale],
    labels = galleryText[locale]
  const [panel, open] = useState<Panel>()
  const [busy, lock] = useState(false)
  const close = () => open(undefined)
  const rows = page.images.filter(row => selection.picked.has(row.id))
  const count = rows.length
  const label = (kind: Panel['kind']) => (kind === 'move' || kind === 'delete' ? labels[kind] : text[kind])
  const keys = (['author', 'host', 'orientation', 'mime'] as const).filter(key => filters[key])
  const active = keys.length + filters.tags.length
  return (
    <>
      <div className="tool-row search-tools">
        <label className="search-field">
          <MagnifyingGlassIcon />
          <input
            type="search"
            aria-label={text.search}
            placeholder={text.search}
            autoComplete="off"
            value={term}
            onChange={e => setTerm(e.target.value)}
          />
          {term && (
            <button aria-label={text.clear} onClick={() => setTerm('')}>
              ×
            </button>
          )}
        </label>
        <button onClick={() => open({ kind: 'filters' })}>
          <FunnelSimpleIcon />
          {text.filters}
        </button>
        <select aria-label={text.sort} value={sort} onChange={e => setSort(e.target.value)}>
          {sorts.map(key => (
            <option key={key} value={key}>
              {text[key]}
            </option>
          ))}
        </select>
        <button onClick={() => open({ kind: 'manage' })}>
          <TagIcon />
          {text.manage}
        </button>
        <button aria-pressed={selection.active} onClick={() => selection.reset(!selection.active)}>
          <CheckSquareIcon />
          {selection.active ? text.exit : text.select}
        </button>
      </div>
      {active > 0 && (
        <div className="tool-row applied">
          {keys.map(key => (
            <button key={key} onClick={() => setFilters({ ...filters, [key]: '' })}>
              {key === 'orientation'
                ? text[filters.orientation as (typeof orientations)[number]]
                : key === 'mime'
                  ? filters.mime.slice(6).toUpperCase()
                  : text[key] + ' · ' + filters[key]}{' '}
              ×
            </button>
          ))}
          {filters.tags.map(id => (
            <button
              key={id}
              onClick={() => setFilters({ ...filters, tags: filters.tags.filter(item => item !== id) })}
            >
              {library.tags.find(row => row.id === id)?.name ?? text.tags} ×
            </button>
          ))}
          <button onClick={() => setFilters(initialFilters)}>{text.reset}</button>
        </div>
      )}
      {selection.active && (
        <div className="tool-row selection-bar">
          <strong aria-live="polite">{text.count(count)}</strong>
          <small role={count > 100 ? 'alert' : undefined}>{text.max}</small>
          <button onClick={selection.all}>{text.all}</button>
          <button onClick={() => selection.reset(true)}>{text.clearAll}</button>
          {operations.map(kind => (
            <button
              key={kind}
              disabled={count === 0 || count > 100}
              data-danger={kind === 'delete'}
              onClick={() => open({ kind, rows })}
            >
              {label(kind)}
            </button>
          ))}
        </div>
      )}
      {panel && (
        <Dialog.Root
          open
          onOpenChange={value => {
            if (!value && !busy) close()
          }}
        >
          <Dialog.Portal>
            <Dialog.Backdrop className="backdrop" />
            <Dialog.Popup className="editor organize">
              <div className="tool-row">
                <Dialog.Title>{label(panel.kind)}</Dialog.Title>
                <Dialog.Close disabled={busy} aria-label={text.close}>
                  ×
                </Dialog.Close>
              </div>
              {panel.kind === 'filters' ? (
                <Filters {...props} close={close} />
              ) : panel.kind === 'manage' ? (
                <TagPicker {...props} manage create />
              ) : (
                <Batch {...props} panel={panel} close={close} busy={busy} lock={lock} />
              )}
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </>
  )
}
