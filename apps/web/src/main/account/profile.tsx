import { ProfileFields } from '../profile/bio'
import { date, MembershipBadge } from './membership'
import { Overview } from './overview'
import { useRef, useState, type RefObject } from 'react'
import { CameraIcon } from '@phosphor-icons/react/dist/ssr/Camera'
import { ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/ssr/ArrowCounterClockwise'
import { displayName, type Profile } from '../../account/profile'
import { AccountUID } from '../../account/menu'
import type { Locale } from '../../locale-path'

import { Button } from '../ui/actions'
import { Avatar } from '../../account/avatar'
import { AvatarEditor } from '../ui/avatar/editor'
import type { AvatarFiles } from '../ui/avatar/image'
import { isImeKey, TextField } from '../ui/fields'
import { DropdownMenu, MenuItem } from '../ui/overlays'
import { normalizeName } from './name'
import { centreText } from './text'
import styles from './centre.module.scss'

export type ProfileEdits = {
  onRename: (name: string) => Promise<void>
  onAvatar: (files: AvatarFiles, signal: AbortSignal) => Promise<void>
}

export function ProfileCard({
  overview,
  profile,
  locale,
  onRename,
  onAvatar,
  onRestore,
  avatar,
}: ProfileEdits & {
  locale: Locale
  overview: boolean
  profile: Profile
  onRestore: () => void
  avatar: RefObject<HTMLButtonElement | null>
}) {
  const m = centreText[locale]
  const zh = locale === 'zh'
  const name = displayName(profile, locale)
  const input = useRef<HTMLInputElement>(null)
  const pencil = useRef<HTMLButtonElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [draft, setDraft] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const composing = useRef(false)
  const editing = draft !== undefined && profile.can_change_display_name
  const next = profile.next_display_name_change_at
  const normalized = editing ? normalizeName(draft) : null
  const changed = normalized && normalized !== name
  const locked = !profile.can_change_display_name
  const editLabel = locked && next ? m.next + ' ' + date(next, locale, true) : m.edit
  function finish() {
    composing.current = false
    setDraft(undefined)
    setFailed(false)
    requestAnimationFrame(() => pencil.current?.focus())
  }
  async function save() {
    if (busy || !changed || !profile.can_change_display_name) return
    setBusy(true)
    try {
      await onRename(normalized)
      finish()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const select = profile.avatar || profile.services?.avatar_hidden ? undefined : () => input.current?.click()
  const trigger = overview ? (
    <button type="button" aria-label={m.change} ref={avatar} className={styles.photo} onClick={select}>
      <Avatar size={96} avatar={profile.avatar} shape="soft-square" />
      <span className={styles.camera}>
        <CameraIcon size={18} aria-hidden />
      </span>
    </button>
  ) : (
    <Button ref={avatar} size="compact" variant="secondary" onClick={select}>
      {m.change}
    </Button>
  )
  const photo =
    profile.avatar || profile.services?.avatar_hidden ? (
      <DropdownMenu trigger={trigger} align="start">
        <MenuItem icon={<ImageIcon />} onClick={() => input.current?.click()}>
          {m.upload}
        </MenuItem>
        <MenuItem icon={<ArrowCounterClockwiseIcon />} onClick={onRestore}>
          {m.restore}
        </MenuItem>
      </DropdownMenu>
    ) : (
      trigger
    )
  return (
    <>
      <input
        hidden
        type="file"
        ref={input}
        accept="image/png,image/jpeg,image/webp"
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          if (file) setFile(file)
          event.currentTarget.value = ''
        }}
      />
      {overview ? (
        <Overview photo={photo} />
      ) : (
        <div className={styles.fields}>
          <div>
            <span>{zh ? '头像' : 'Avatar'}</span>
            <Avatar size={80} avatar={profile.avatar} shape="soft-square" />
            {photo}
          </div>
          <div data-editing={editing || undefined}>
            <span>{m.name}</span>
            {editing ? (
              <div className={styles.editor}>
                <TextField
                  label={m.name}
                  hideLabel
                  autoFocus
                  autoComplete="off"
                  value={draft}
                  readOnly={busy}
                  aria-invalid={!normalized || failed}
                  aria-describedby="name-feedback"
                  onFocus={event => event.target.select()}
                  onChange={event => {
                    setDraft(event.target.value)
                    setFailed(false)
                  }}
                  onCompositionStart={() => {
                    composing.current = true
                  }}
                  onCompositionEnd={() => {
                    composing.current = false
                  }}
                  onKeyDown={event => {
                    if (isImeKey(event, composing.current) || busy) return
                    if (event.key === 'Escape') finish()
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void save()
                    }
                  }}
                />
                <Button size="compact" variant="ghost" onClick={finish} disabled={busy}>
                  {m.cancel}
                </Button>
                <Button size="compact" onClick={save} disabled={!changed} loading={busy}>
                  {m.save}
                </Button>
                <span id="name-feedback" role="status" data-error={!normalized || failed || undefined}>
                  {failed ? m.failed : !normalized ? m.invalid : m.hint}
                </span>
              </div>
            ) : (
              <>
                <bdi>{name}</bdi>
                {locked ? (
                  <small>{editLabel}</small>
                ) : (
                  <Button
                    ref={pencil}
                    size="compact"
                    variant="secondary"
                    aria-label={m.edit}
                    onClick={() => setDraft(name)}
                  >
                    {zh ? '编辑' : 'Edit'}
                  </Button>
                )}
              </>
            )}
          </div>
          <ProfileFields />
          <div>
            <span>UID</span>
            <AccountUID locale={locale} uid={profile.uid} row />
          </div>
          <div>
            <span>{zh ? '会员身份' : 'Membership'}</span>
            <MembershipBadge tier={profile.membership.effective_tier} />
          </div>
          <div>
            <span>{zh ? '加入时间' : 'Joined'}</span>
            <time dateTime={profile.created_at}>{date(profile.created_at, locale)}</time>
          </div>
        </div>
      )}
      <AvatarEditor
        locale={locale}
        file={file}
        onSave={onAvatar}
        onClose={() => setFile(null)}
        finalFocus={avatar}
      />
    </>
  )
}
