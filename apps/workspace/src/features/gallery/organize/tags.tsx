import { useState } from 'react'
import type { Collection, Picture } from '../images/images'
import { organizeText } from './organize-text'
import { galleryText } from '../folders/gallery-text'
import { problem, type Tag } from './organize'
import type { Locale } from '../../../i18n/preferences'

export type ToolProps = { collection: Collection; locale: Locale }
export function Failure({ collection, locale, error }: { error: string } & ToolProps) {
  if (!error) return null
  const text = organizeText[locale]
  return (
    <p role="alert">
      {error}{' '}
      {error === text.conflict && (
        <button type="button" onClick={() => void collection.gallery.load()}>
          {text.refresh}
        </button>
      )}
    </p>
  )
}

export function TagPicker({
  collection,
  locale,
  ids = [],
  change,
  create = false,
  manage = false,
}: ToolProps & {
  ids?: string[]
  change?: (ids: string[]) => void
  create?: boolean
  manage?: boolean
}) {
  const { library, gallery, filters, setFilters } = collection
  const text = organizeText[locale],
    labels = galleryText[locale]
  const [term, search] = useState('')
  const [target, setTarget] = useState<Tag>()
  const [draft, setDraft] = useState<string | null>('')
  const [error, setError] = useState('')
  const [busy, saving] = useState(false)
  const query = term.trim().normalize().toLowerCase()
  const matches = library.tags.filter(tag => tag.name.toLowerCase().includes(query))
  const selected = library.tags.filter(tag => ids.includes(tag.id))
  function toggle(id: string) {
    change?.(ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id])
  }
  async function save(name: string | null) {
    if (busy) return
    saving(true)
    setError('')
    try {
      const updated = await library.save(name, target?.id)
      if (target) {
        if (!updated && filters.tags.includes(target.id))
          setFilters({ ...filters, tags: filters.tags.filter(id => id !== target.id) })
        else collection.reload()
        setTarget(undefined)
      } else if (updated) toggle(updated.id)
      search('')
    } catch (reason) {
      if (!gallery.sessionChanged(reason)) setError(problem(reason, locale))
    } finally {
      saving(false)
    }
  }
  if (library.status === 'error')
    return (
      <p role="alert">
        {text.tagError}{' '}
        <button type="button" onClick={library.load}>
          {labels.retry}
        </button>
      </p>
    )
  const label = create ? text.find : text.findOnly
  return (
    <fieldset className="tag-picker" disabled={busy || library.status === 'loading'}>
      <legend>
        {text.tags}
        {!manage && ' · ' + ids.length + '/20'}
      </legend>
      {target ? (
        <section>
          {draft === null ? (
            <p>
              <bdi>{target.name}</bdi> · {text.remove}
            </p>
          ) : (
            <label>
              {text.tagName}
              <input value={draft} onChange={e => setDraft(e.target.value)} />
            </label>
          )}
          <div className="tool-row">
            <button
              type="button"
              onClick={() => {
                setTarget(undefined)
                setError('')
              }}
            >
              {labels.cancel}
            </button>
            <button type="button" data-danger={draft === null} onClick={() => void save(draft)}>
              {draft === null ? labels.delete : labels.save}
            </button>
          </div>
        </section>
      ) : (
        <>
          {!!selected.length && (
            <div className="tool-row applied">
              {selected.map(item => (
                <button type="button" key={item.id} onClick={() => toggle(item.id)}>
                  {item.name} ×
                </button>
              ))}
            </div>
          )}
          <div className="tool-row">
            <input
              type="search"
              value={term}
              aria-label={label}
              placeholder={label}
              onChange={e => {
                search(e.target.value)
                setError('')
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') e.preventDefault()
              }}
            />
            {create && (
              <button type="button" disabled={!query || ids.length >= 20} onClick={() => void save(term)}>
                {text.create}
              </button>
            )}
          </div>
          <div className="tag-list">
            {matches.map(tag =>
              manage ? (
                <div className="tool-row" key={tag.id}>
                  <bdi>{tag.name}</bdi>
                  <button
                    type="button"
                    onClick={() => {
                      setTarget(tag)
                      setDraft(tag.name)
                      setError('')
                    }}
                  >
                    {labels.rename}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTarget(tag)
                      setDraft(null)
                      setError('')
                    }}
                  >
                    {labels.delete}
                  </button>
                </div>
              ) : (
                <label key={tag.id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(tag.id)}
                    disabled={ids.length >= 20 && !ids.includes(tag.id)}
                    onChange={() => toggle(tag.id)}
                  />
                  <bdi>{tag.name}</bdi>
                </label>
              ),
            )}
            {!matches.length && library.status === 'ready' && <p>{text.noTags}</p>}
          </div>
        </>
      )}
      <Failure collection={collection} locale={locale} error={error} />
    </fieldset>
  )
}

export function Metadata({
  collection,
  image,
  locale,
  close,
}: ToolProps & { image: Picture; close: () => void }) {
  const text = organizeText[locale],
    labels = galleryText[locale]
  const [author, setAuthor] = useState(image.author_name ?? '')
  const [source, setSource] = useState(image.source_url ?? '')
  const [tags, setTags] = useState(image.tag_ids ?? [])
  const [version] = useState(image.updated_at)
  const [error, setError] = useState('')
  const [busy, saving] = useState(false)
  async function save() {
    if (busy) return
    saving(true)
    try {
      await collection.update(image.id, 'PATCH', {
        author_name: author,
        source_url: source.trim(),
        tag_ids: tags,
        expected_updated_at: version,
      })
      close()
    } catch (reason) {
      if (!collection.gallery.sessionChanged(reason)) setError(problem(reason, locale))
    } finally {
      saving(false)
    }
  }
  return (
    <form
      className="metadata"
      onSubmit={e => {
        e.preventDefault()
        void save()
      }}
    >
      <label>
        {text.author}
        <input value={author} onChange={e => setAuthor(e.target.value)} />
      </label>
      <label>
        {text.source}
        <input type="url" value={source} onChange={e => setSource(e.target.value)} />
      </label>
      <TagPicker collection={collection} locale={locale} ids={tags} change={setTags} create />
      <Failure collection={collection} locale={locale} error={error} />
      <div className="tool-row">
        <button type="button" onClick={close} disabled={busy}>
          {labels.cancel}
        </button>
        <button type="submit" disabled={busy || collection.library.status !== 'ready'}>
          {labels.save}
        </button>
      </div>
    </form>
  )
}
