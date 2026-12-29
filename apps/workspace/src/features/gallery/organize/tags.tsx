import { useId, useState } from 'react'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { Button, IconButton } from '../../../ui/actions/Actions'
import { List } from '../../../ui/display/List'
import { Tag as TagLabel } from '../../../ui/display/Tag'
import { MultiSelect } from '../../../ui/fields/MultiSelect'
import { SearchField } from '../../../ui/fields/SearchField'
import { TextField } from '../../../ui/fields/TextField'
import { LoadingState } from '../../../ui/feedback/Loading'
import { EmptyState } from '../../../ui/feedback/States'
import { InlineNotice } from '../../../ui/feedback/InlineNotice'
import { Dialog, ConfirmDialog } from '../../../ui/floating/Dialog'
import { Tooltip } from '../../../ui/floating/Tooltip'
import { galleryText } from '../folders/gallery-text'
import type { Locale } from '../../../i18n/preferences'
import type { CollectionProps } from '../images/images'
import { organizeText } from './organize-text'
import { problem, type Tag } from './organize'
import styles from './Tools.module.scss'

export function Failure({ collection, locale, error }: CollectionProps & { error: string }) {
  const text = organizeText[locale]
  return error ? (
    <InlineNotice
      tone="error"
      live="assertive"
      action={
        error === text.conflict
          ? { label: text.refresh, onClick: () => void collection.gallery.load() }
          : undefined
      }
    >
      {error}
    </InlineNotice>
  ) : null
}
function TagStatus({ collection, locale }: CollectionProps) {
  const text = organizeText[locale]
  return collection.library.status === 'error' ? (
    <InlineNotice
      tone="error"
      live="assertive"
      action={{ label: galleryText[locale].retry, onClick: collection.library.load }}
    >
      {text.tagError}
    </InlineNotice>
  ) : collection.library.status === 'loading' ? (
    <LoadingState label={text.loadingTags} />
  ) : null
}
function validate(name: string, tags: Tag[], text: (typeof organizeText)[Locale], id?: string) {
  const normalized = name.trim().normalize()
  if (!normalized || [...normalized].length > 32 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(normalized))
    return text.invalid_tag_name
  if (tags.some(t => t.id !== id && t.name.normalize().toLowerCase() === normalized.toLowerCase()))
    return text.tag_name_taken
  if (!id && tags.length >= 1000) return text.tag_limit
  return ''
}

export function TagPicker(
  props: CollectionProps & {
    value: string[]
    change: (v: string[]) => void
    create: boolean
    disabled: boolean
    savingTag: boolean
    creating: (value: boolean) => void
  },
) {
  const { value, change, collection, locale, disabled, creating } = props
  const text = organizeText[locale]
  const { library } = collection
  const [term, search] = useState('')
  const [error, fail] = useState('')
  const name = term.trim().normalize()
  const present = library.tags.some(t => t.name.toLowerCase() === name.toLowerCase())
  const validation = props.create && name && !present ? validate(name, library.tags, text) : ''
  async function create() {
    if (disabled || props.savingTag || !name || present || validation || value.length >= 20) return
    creating(true)
    try {
      const tag = await library.save(name)
      if (tag) {
        change([...value, tag.id])
        search('')
      }
    } catch (reason) {
      if (!collection.gallery.sessionChanged(reason)) fail(problem(reason, locale))
    } finally {
      creating(false)
    }
  }
  return (
    <>
      <MultiSelect
        label={text.tags}
        layout="detached"
        value={value}
        onValueChange={next => {
          if (!props.savingTag) change(next)
        }}
        loading={props.savingTag}
        loadingText={locale === 'zh' ? '正在创建标签…' : 'Creating tag…'}
        inputValue={term}
        onInputValueChange={v => {
          if (props.savingTag) return
          search(v)
          fail('')
        }}
        maxSelected={20}
        disabled={disabled || library.status !== 'ready'}
        placeholder={props.create ? text.find : text.findOnly}
        limitText={text.filterLimit}
        removeLabel={text.removeFilter}
        options={library.tags.map(t => ({ label: t.name, value: t.id }))}
        emptyText={text.noTags}
        error={error || validation || undefined}
        action={
          props.create && name && !present && !validation
            ? { label: text.create + ' · ' + name, icon: <PlusIcon />, onActivate: create }
            : undefined
        }
      />
      <TagStatus {...props} />
    </>
  )
}

export function ManageTags(props: CollectionProps & { close: () => void }) {
  const { collection, locale, close } = props
  const { library } = collection
  const text = organizeText[locale],
    labels = galleryText[locale]
  const [query, setQuery] = useState('')
  const [target, edit] = useState<{ tag?: Tag; remove?: boolean }>()
  const [name, setName] = useState('')
  const [busy, lock] = useState(false)
  const [error, fail] = useState('')
  const form = useId()
  const matches = library.tags.filter(t =>
    t.name.toLowerCase().includes(query.trim().normalize().toLowerCase()),
  )
  function begin(tag?: Tag, remove = false) {
    fail('')
    setName(tag?.name ?? query.trim())
    edit({ tag, remove })
  }
  async function submit() {
    if (!target || busy) return
    const { tag, remove } = target
    const invalid = !remove && validate(name, library.tags, text, tag?.id)
    if (invalid) return fail(invalid)
    lock(true)
    try {
      await library.save(remove ? null : name.trim().normalize(), tag?.id)
      if (tag && collection.term.trim()) collection.reload()
      if (remove && tag) {
        collection.forgetTag(tag.id)
        if (collection.filters.tags.includes(tag.id))
          collection.setFilters({
            ...collection.filters,
            tags: collection.filters.tags.filter(id => id !== tag.id),
          })
      }
      edit(undefined)
      setQuery('')
    } catch (reason) {
      if (!collection.gallery.sessionChanged(reason)) fail(problem(reason, locale))
    } finally {
      lock(false)
    }
  }
  const cancel = () => {
    if (!busy) edit(undefined)
  }
  return (
    <Dialog
      open
      onOpenChange={v => {
        if (!v && !target) close()
      }}
      title={text.manage}
      closeLabel={text.close}
    >
      <div className={styles.searchTags}>
        <SearchField
          aria-label={text.findOnly}
          placeholder={text.findOnly}
          value={query}
          onValueChange={setQuery}
          clearLabel={text.clear}
        />
        <Button
          icon={<PlusIcon />}
          onClick={() => begin()}
          disabled={library.status !== 'ready' || library.tags.length >= 1000}
        >
          {text.create}
        </Button>
      </div>
      <TagStatus {...props} />
      {library.tags.length >= 1000 && <InlineNotice tone="warning">{text.tag_limit}</InlineNotice>}
      {library.status === 'ready' &&
        (matches.length ? (
          <List aria-label={text.tags}>
            {matches.map(tag => (
              <li key={tag.id} className={styles.tagRow}>
                <TagLabel label={tag.name} maxWidth={210} />
                <Tooltip label={labels.rename}>
                  <IconButton
                    size="sm"
                    aria-label={labels.rename + ' · ' + tag.name}
                    onClick={() => begin(tag)}
                  >
                    <PencilSimpleIcon />
                  </IconButton>
                </Tooltip>
                <Tooltip label={labels.delete}>
                  <IconButton
                    size="sm"
                    aria-label={labels.delete + ' · ' + tag.name}
                    onClick={() => begin(tag, true)}
                  >
                    <TrashIcon />
                  </IconButton>
                </Tooltip>
              </li>
            ))}
          </List>
        ) : (
          <EmptyState variant="compact" title={text.noTags} />
        ))}
      {target?.remove ? (
        <ConfirmDialog
          danger
          disablePointerDismissal
          open
          onOpenChange={v => {
            if (!v) cancel()
          }}
          title={labels.delete + ' · ' + target.tag!.name}
          description={text.remove}
          cancelLabel={labels.cancel}
          confirmLabel={labels.delete}
          pending={busy}
          error={error}
          onConfirm={submit}
        />
      ) : (
        target && (
          <Dialog
            open
            onOpenChange={v => {
              if (!v) cancel()
            }}
            title={target.tag ? labels.rename : text.create}
            footer={
              <>
                <Button disabled={busy} variant="ghost" onClick={cancel}>
                  {labels.cancel}
                </Button>
                <Button form={form} type="submit" variant="primary" loading={busy}>
                  {labels.save}
                </Button>
              </>
            }
          >
            <form
              id={form}
              onSubmit={e => {
                e.preventDefault()
                void submit()
              }}
            >
              <TextField
                autoFocus
                label={text.tagName}
                value={name}
                readOnly={busy}
                error={error || undefined}
                onChange={e => {
                  setName(e.target.value)
                  fail('')
                }}
              />
            </form>
          </Dialog>
        )
      )}
    </Dialog>
  )
}
