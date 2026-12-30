import { IdentityDetails } from './overview'
import { useRef, useState, type RefObject } from 'react'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/ssr/PencilSimple'
import { CameraIcon } from '@phosphor-icons/react/dist/ssr/Camera'
import { ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/ssr/ArrowCounterClockwise'
import { accountText, displayName, type AccountState, type Profile } from '../../account/profile'
import { AccountUID } from '../../account/menu'
import type { Locale } from '../../locale-path'

import { Button, IconButton } from '../ui/actions'
import { Avatar } from '../../account/avatar'
import { AvatarEditor } from '../ui/avatar/editor'
import type { AvatarFiles } from '../ui/avatar/image'
import { Dialog, DialogClose } from '../ui/dialogs'
import { Alert, ErrorState, Skeleton } from '../ui/feedback'
import { isImeKey, TextField } from '../ui/fields'
import { DropdownMenu, MenuItem } from '../ui/overlays'
import { normalizeName } from './name'
import { centreText } from './text'
import styles from './centre.module.scss'

type Action = 'restore' | 'logout' | 'remove' | 'recover'
type Props = {
  part?: 'profile' | 'security' | 'gate'
  locale: Locale
  state: AccountState
  onLogin?: () => void
  onIdentity: () => void
  onRetry: () => void
  onRename: (name: string) => Promise<void>
  onAvatar: (files: AvatarFiles, signal: AbortSignal) => Promise<void>
  onConfirm: (action: Action) => Promise<'reauthentication_required' | void>
  onVerify: () => void
}

function date(value: string, locale: Locale, precise = false) {
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en', {
    dateStyle: 'long', timeStyle: precise ? 'short' : undefined,
  }).format(new Date(value))
}

export function PersonalCentre(props: Props) {
  const { locale, state, onIdentity, onRetry, part } = props
  const m = centreText[locale]
  const avatar = useRef<HTMLButtonElement>(null)
  const [action, setAction] = useState<Action>()
  const trigger = useRef<HTMLButtonElement>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<'verify' | 'error'>()
  const account = accountText[locale]
  function ask(choice: Action, button: HTMLButtonElement | null) {
    trigger.current = button
    setFeedback(undefined)
    setAction(choice)
  }
  async function confirm() {
    if (!action || busy) return
    if (feedback === 'verify') {
      setAction(undefined)
      props.onVerify()
      return
    }
    setBusy(true)
    try {
      if (await props.onConfirm(action) === 'reauthentication_required') setFeedback('verify')
      else setAction(undefined)
    } catch { setFeedback('error') }
    finally { setBusy(false) }
  }
  const dialog = {
    restore: [m.resetTitle, m.resetBody], logout: [m.logoutTitle, m.logoutBody],
    remove: [m.removeTitle, m.removeBody], recover: [m.recoverTitle, m.recoverBody],
  }[action ?? 'logout']

  return <section className={styles.centre} data-part={part}>
    {(!part || part === 'gate') && <div className={styles.heading}>
      <h1 tabIndex={-1} id="account-title">{account.account}</h1>
      {state.kind === 'signed' && <Button variant="ghost" size="compact" className={styles.identity} onClick={onIdentity}>
        {m.identity} <ArrowUpRightIcon size={15} aria-hidden="true" />
      </Button>}
    </div>}
    {state.kind === 'checking' && <Skeleton className={styles.loading} />}
    {state.kind === 'error' && <ErrorState title={state.reason ? m[state.reason] : m.readFailed} action={<Button variant="secondary" onClick={onRetry}>{m.retry}</Button>} />}
    {(state.kind === 'guest' || state.kind === 'expired') && <div className={styles.guest}>
      <p role="status">{m[state.kind]}</p>
      {props.onLogin && <Button onClick={props.onLogin}>{account.login}</Button>}
    </div>}
    {state.kind === 'recover' && <div className={styles.recover}>
      <p>{m.pending} <time dateTime={state.closureAt}>{date(state.closureAt, locale, true)}</time></p>
      <Button onClick={event => ask('recover', event.currentTarget)}>{m.recover}</Button>
    </div>}
    {state.kind === 'signed' && <>
      {(!part || part === 'profile') && <ProfileCard key={state.profile.uid} profile={state.profile} locale={locale} onRename={props.onRename}
        avatar={avatar} onAvatar={props.onAvatar} onRestore={() => ask('restore', avatar.current)} />}
      {part === 'security' && <div className={styles.security}>
       <IdentityDetails profile={state.profile} locale={locale} />
       <div>
        <Button variant="secondary" onClick={onIdentity}>{m.identity}<ArrowUpRightIcon size={16}/></Button>
        <p>{locale==='zh'?'前往 LibreCosta 管理密码、安全验证和登录设备。':'Manage your password, verification and devices at LibreCosta.'}</p>
       </div>
      </div>}
      {part!=='profile' && <div className={styles.actions}>
        <Button variant="secondary" onClick={event => ask('logout', event.currentTarget)}>{part ? (locale==='zh'?'退出 GoFurry':'Sign out of GoFurry') : m.logout}</Button>
        {part && <p>{m.logoutBody}</p>}
        <div className={styles.danger}>
        <Button variant="ghost" className={styles.remove} onClick={event => ask('remove', event.currentTarget)}>{m.remove}</Button>
        {part && <p>{locale==='zh'?'仅注销 GoFurry 账户。30 天内可重新登录并取消注销，LibreCosta 账号和其他产品不受影响。':'Close only your GoFurry account. Sign back in within 30 days to cancel. Your LibreCosta account and other products are unaffected.'}</p>}
        </div>
      </div>}
    </>}
    <Dialog title={dialog[0]} description={feedback === 'verify' ? m.verifyBody : dialog[1]} closeLabel={m.close}
      control={{ open: !!action, onOpenChange: open => { if (!open && !busy) setAction(undefined) } }} finalFocus={action === 'restore' ? avatar : trigger}
      footer={<>
        <DialogClose render={<Button variant="secondary" disabled={busy} />}>{m.cancel}</DialogClose>
        <Button variant={action === 'remove' && feedback !== 'verify' ? 'danger' : 'primary'} loading={busy} onClick={confirm}>
          {feedback === 'verify' ? m.verify : m[action ?? 'logout']}
        </Button>
      </>}>
      {feedback === 'error' ? <Alert tone="danger" live="assertive">{m.failed}</Alert> : null}
    </Dialog>
  </section>
}

function ProfileCard({ profile, locale, onRename, onAvatar, onRestore, avatar }: Pick<Props, 'locale' | 'onRename' | 'onAvatar'> & {
  profile: Profile; onRestore: () => void; avatar: RefObject<HTMLButtonElement | null>
}) {
  const m = centreText[locale]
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
    try { await onRename(normalized); finish() }
    catch { setFailed(true) }
    finally { setBusy(false) }
  }
  const photo = <button type="button" aria-label={m.change} ref={avatar} className={styles.photo}
    onClick={profile.avatar ? undefined : () => input.current?.click()}>
    <Avatar size={112} avatar={profile.avatar} shape="soft-square" />
    <span className={styles.camera}><CameraIcon size={18} aria-hidden="true" /></span>
  </button>
  return <>
    <div className={styles.card} data-editing={editing || undefined}>
      <input hidden type="file" ref={input} accept="image/png,image/jpeg,image/webp"
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          if (file) setFile(file)
          event.currentTarget.value = ''
        }} />
      {profile.avatar ? <DropdownMenu trigger={photo} align="start">
        <MenuItem icon={<ImageIcon />} onClick={() => input.current?.click()}>{m.upload}</MenuItem>
        <MenuItem icon={<ArrowCounterClockwiseIcon />} onClick={onRestore}>{m.restore}</MenuItem>
      </DropdownMenu> : photo}
      {editing ? <div className={styles.editor}>
        <TextField label={m.name} hideLabel autoFocus autoComplete="off" value={draft} readOnly={busy}
          onFocus={event => event.target.select()} onChange={event => { setDraft(event.target.value); setFailed(false) }}
          onCompositionStart={() => { composing.current = true }} onCompositionEnd={() => { composing.current = false }}
          onKeyDown={event => {
            if (isImeKey(event, composing.current) || busy) return
            if (event.key === 'Escape') finish()
            if (event.key === 'Enter') { event.preventDefault(); void save() }
          }} />
        <Button onClick={save} disabled={!changed} loading={busy}>{m.save}</Button>
        <Button variant="ghost" onClick={finish} disabled={busy}>{m.cancel}</Button>
        <span role="status" data-error={!normalized || failed || undefined}>
          {failed ? m.failed : !normalized ? m.invalid : m.hint}
        </span>
      </div> : <div className={styles.name}>
        <bdi>{name}</bdi>
        <IconButton aria-label={editLabel} ref={pencil} data-locked={locked || undefined}
          onClick={() => locked ? pencil.current?.focus() : setDraft(name)}>
          <PencilSimpleIcon />
        </IconButton>
        {locked && next && <span role="tooltip">{editLabel}</span>}
      </div>}
      <div className={styles.details}>
        <AccountUID locale={locale} uid={profile.uid} />
        <time dateTime={profile.created_at}>{m.joined} {date(profile.created_at, locale)}</time>
      </div>
    </div>
    <AvatarEditor locale={locale} file={file} onSave={onAvatar} onClose={() => setFile(null)} finalFocus={avatar} />
  </>
}
