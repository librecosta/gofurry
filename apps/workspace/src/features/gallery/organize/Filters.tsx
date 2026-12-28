import { Checkbox } from '../../../ui/choices/Choices'
import { retention } from '../protection'
import { useEffect, useId, useState, type RefObject } from 'react'
import { FunnelSimpleIcon } from '@phosphor-icons/react/dist/csr/FunnelSimple'
import { request } from '@gofurry/account/client'
import { useMobile } from '../../../app/shell/useMobile'
import { Button, IconButton } from '../../../ui/actions/Actions'
import { SegmentedControl } from '../../../ui/choices/SegmentedControl'
import { AppliedFilters } from '../../../ui/components/PageHeader'
import { TextField } from '../../../ui/fields/TextField'
import { MultiSelect } from '../../../ui/fields/MultiSelect'
import { Select } from '../../../ui/fields/Select'
import { Drawer } from '../../../ui/floating/Drawer'
import { Popover } from '../../../ui/floating/Popover'
import { galleryText } from '../folders/gallery-text'
import { imageText } from '../images/image-text'
import { organizeText } from './organize-text'
import { initialFilters } from './organize'
import type { CollectionProps } from '../images/images'
import styles from './Tools.module.scss'

const orientations = ['landscape', 'portrait', 'square'] as const
const formats = ['jpeg', 'png', 'webp', 'avif', 'gif', 'heic', 'bmp']
const tooLong = (key: 'author' | 'host', value: string) =>
  new TextEncoder().encode(value.trim()).length > (key === 'author' ? 512 : 4096)

function Suggest({
  collection,
  locale,
  field,
  value,
  set,
}: CollectionProps & { field: 'author' | 'host'; value: string; set: (value: string) => void }) {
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

  const id = useId()
  return (
    <div>
      <TextField
        label={text[field]}
        autoComplete="off"
        list={id}
        value={value}
        placeholder={text.any}
        onChange={e => set(e.target.value)}
        error={tooLong(field, value) ? text.tooLong : undefined}
      />
      <datalist id={id}>
        {choices.map(v => (
          <option key={v} value={v} />
        ))}
      </datalist>
      {failed && <span role="alert">{text.optionError}</span>}
    </div>
  )
}

export function activeFilters({ collection, locale }: CollectionProps) {
  const { filters, library } = collection
  const text = organizeText[locale]
  const items = (['author', 'host', 'orientation', 'mime'] as const)
    .filter(key => filters[key])
    .map(key => {
      const label =
        key === 'orientation'
          ? text[filters.orientation as (typeof orientations)[number]]
          : key === 'mime'
            ? filters.mime.slice(6).toUpperCase()
            : text[key] + ' · ' + filters[key]
      return { id: key, label, removeLabel: text.removeFilter(label) }
    })
  return [
    ...items,
    ...(filters.protected
      ? [
          {
            id: 'protected',
            label: retention[locale].only,
            removeLabel: text.removeFilter(retention[locale].only),
          },
        ]
      : []),
    ...filters.tags.map(id => {
      const label = library.tags.find(row => row.id === id)?.name ?? text.tags
      return { id, label, removeLabel: text.removeFilter(label) }
    }),
  ]
}

type Trigger = { button: RefObject<HTMLButtonElement | null> }

export function FilterChips({
  collection,
  locale,
  items,
  button,
  limit,
}: CollectionProps & Trigger & { items: ReturnType<typeof activeFilters>; limit: number }) {
  const { filters, setFilters } = collection
  const text = organizeText[locale]
  return (
    <AppliedFilters
      items={items}
      disabled={collection.selection.active}
      returnFocus={button}
      label={text.applied}
      clearLabel={text.clearFilters}
      moreLabel={text.moreFilters}
      maxVisible={limit}
      onRemove={key =>
        setFilters(
          filters.tags.includes(key)
            ? { ...filters, tags: filters.tags.filter(id => id !== key) }
            : { ...filters, [key]: '' },
        )
      }
      onClear={() => setFilters(initialFilters)}
    />
  )
}

export function FilterPanel({
  button,
  count,
  compact,
  ...props
}: CollectionProps & Trigger & { count: number; compact: boolean }) {
  const { collection, locale } = props
  const { filters, library } = collection
  const [draft, set] = useState(filters)
  const [open, setOpen] = useState(false)
  const form = useId()
  const mobile = useMobile()
  const text = organizeText[locale]
  const name = count ? text.filters + ' · ' + count : text.filters
  const common = {
    ref: button,
    variant: 'ghost' as const,
    'aria-label': name,
    className: count ? styles.active : undefined,
  }
  const trigger =
    compact && !count ? (
      <IconButton {...common}>
        <FunnelSimpleIcon />
      </IconButton>
    ) : (
      <Button {...common} icon={<FunnelSimpleIcon />}>
        {compact ? count : name}
      </Button>
    )
  const panel = {
    title: text.filterTitle,
    closeLabel: text.close,
    trigger,
    open,
    onOpenChange(next: boolean) {
      if (next) set(filters)
      setOpen(next)
    },
    footer: (
      <div className={styles.submit}>
        <Button variant="ghost" onClick={() => set(initialFilters)}>
          {text.reset}
        </Button>
        <Button onClick={() => setOpen(false)}>{galleryText[locale].cancel}</Button>
        <Button type="submit" form={form} variant="primary">
          {text.apply}
        </Button>
      </div>
    ),
    children: (
      <form
        className={styles.filters}
        id={form}
        onSubmit={e => {
          e.preventDefault()
          if (tooLong('author', draft.author) || tooLong('host', draft.host)) return
          collection.setFilters({ ...draft, author: draft.author.trim(), host: draft.host.trim() })
          setOpen(false)
        }}
      >
        {(['author', 'host'] as const).map(field => (
          <Suggest
            key={field}
            {...props}
            field={field}
            value={draft[field]}
            set={value => set({ ...draft, [field]: value })}
          />
        ))}
        <div className={styles.orientation}>
          <span>{text.orientation}</span>
          <SegmentedControl<string>
            label={text.orientation}
            value={draft.orientation}
            onValueChange={orientation => set({ ...draft, orientation })}
            options={[
              { value: '', label: text.allDirections },
              ...orientations.map(key => ({ value: key, label: text[key] })),
            ]}
          />
        </div>
        <Select
          label={imageText[locale].format}
          value={draft.mime}
          onValueChange={mime => set({ ...draft, mime })}
          options={[
            { value: '', label: text.formats },
            ...formats.map(type => ({ value: 'image/' + type, label: type.toUpperCase() })),
          ]}
        />
        <Checkbox
          label={retention[locale].only}
          checked={!!draft.protected}
          onCheckedChange={v => set({ ...draft, protected: v ? 'true' : '' })}
        />
        <MultiSelect
          label={text.tags}
          layout="detached"
          description={text.match}
          placeholder={text.findOnly}
          value={draft.tags}
          maxSelected={20}
          limitText={text.filterLimit}
          options={library.tags.map(({ id, name }) => ({ value: id, label: name }))}
          removeLabel={text.removeFilter}
          onValueChange={tags => set({ ...draft, tags })}
          loading={library.status === 'loading'}
          loadingText={text.loadingTags}
          emptyText={text.noTags}
          suggestionError={library.status === 'error' ? text.tagError : undefined}
        />
        {library.status === 'error' && (
          <div role="alert">
            {text.tagError}{' '}
            <Button size="sm" onClick={library.load}>
              {galleryText[locale].retry}
            </Button>
          </div>
        )}
      </form>
    ),
  }
  return mobile ? <Drawer {...panel} width={360} /> : <Popover {...panel} size="lg" />
}
