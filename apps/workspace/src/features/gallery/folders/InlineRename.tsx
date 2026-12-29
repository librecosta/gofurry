import { useId, useLayoutEffect, useRef, useState } from 'react'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import type { Locale } from '../../../i18n/preferences'
import { TextField } from '../../../ui/fields/TextField'
import { IconButton } from '../../../ui/actions/Actions'
import { galleryText } from './gallery-text'
import styles from './Folders.module.scss'

type Props = {
  locale: Locale
  name?: string
  saving: boolean
  error?: string
  onCancel: (restore: boolean) => void
  onSave: (value: string) => Promise<void>
}
export function InlineRename({ name = '', locale, saving, error, onCancel, onSave }: Props) {
  const text = galleryText[locale]
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const composing = useRef(false)
  const done = useRef(false)
  const [value, setValue] = useState(name)
  const [invalid, setInvalid] = useState(false)
  const message = invalid ? text.invalid_folder_name : error

  useLayoutEffect(() => {
    const el = field.current!
    el.focus({ preventScroll: true })
    el.select()
    el.scrollIntoView({ block: 'nearest' })
  }, [])
  function cancel(restore = true) {
    if (done.current || saving) return
    done.current = true
    onCancel(restore)
  }
  async function commit(blur = false) {
    if (composing.current || done.current || saving) return
    const next = value.trim().normalize()
    if ((next === name && name) || (!next && blur)) return cancel(!blur)
    if (!next || Array.from(next).length > 64 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(next)) {
      setInvalid(true)
      field.current?.focus()
      return
    }
    done.current = true
    try {
      await onSave(next)
    } finally {
      done.current = false
      field.current?.focus({ preventScroll: true })
    }
  }
  return (
    <form
      className={styles.edit}
      data-workspace-design=""
      aria-busy={saving}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          if (composing.current || e.nativeEvent.isComposing) return
          e.preventDefault()
          cancel()
        }
      }}
      onSubmit={e => {
        e.preventDefault()
        void commit()
      }}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget)) void commit(true)
      }}
    >
      <FolderIcon aria-hidden="true" />
      <TextField
        size="sm"
        ref={field}
        label={text.newName}
        hideLabel
        value={value}
        readOnly={saving}
        autoComplete="off"
        aria-invalid={!!message}
        aria-describedby={message ? id : undefined}
        onChange={e => {
          setValue(e.target.value)
          setInvalid(false)
        }}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={() => {
          composing.current = false
        }}
        onKeyDown={e => {
          if (e.key !== 'Enter') return
          e.stopPropagation()
          if (e.nativeEvent.isComposing || composing.current || e.keyCode === 229) return
          e.preventDefault()
          void commit()
        }}
      />
      <IconButton
        size="xs"
        disabled={saving}
        aria-label={name ? text.save : text.confirm}
        type="submit"
        onMouseDown={e => e.preventDefault()}
      >
        <CheckIcon />
      </IconButton>
      <IconButton
        size="xs"
        disabled={saving}
        aria-label={text.cancel}
        onClick={() => cancel()}
        onMouseDown={e => e.preventDefault()}
      >
        <XIcon />
      </IconButton>
      {message && (
        <small role="alert" id={id}>
          {message}
        </small>
      )}
    </form>
  )
}
