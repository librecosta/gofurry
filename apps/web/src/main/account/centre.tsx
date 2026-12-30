import { IdentityDetails, date } from './membership'
import { ProfileCard, type ProfileEdits } from './profile'
import { useRef, useState } from 'react'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { accountText, type AccountState } from '../../account/profile'
import type { Locale } from '../../locale-path'

import { Button } from '../ui/actions'
import { Dialog, DialogClose } from '../ui/dialogs'
import { Alert, ErrorState, Skeleton } from '../ui/feedback'
import { centreText } from './text'
import styles from './centre.module.scss'

type Action = 'restore' | 'logout' | 'remove' | 'recover'
type Props = ProfileEdits & {
  part?: 'overview' | 'profile' | 'security' | 'gate'
  locale: Locale
  state: AccountState
  onLogin?: () => void
  onIdentity: () => void
  onRetry: () => void
  onConfirm: (action: Action) => Promise<'reauthentication_required' | void>
  onVerify: () => void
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
      {(!part || part === 'profile' || part === 'overview') && <ProfileCard overview={part==='overview'} key={state.profile.uid} profile={state.profile} locale={locale} onRename={props.onRename}
        avatar={avatar} onAvatar={props.onAvatar} onRestore={() => ask('restore', avatar.current)} />}
      {part === 'security' && <div className={styles.security}>
       <IdentityDetails profile={state.profile} locale={locale} />
       <div>
        <Button variant="secondary" onClick={onIdentity}>{m.identity}<ArrowUpRightIcon size={16}/></Button>
        <p>{locale==='zh'?'前往 LibreCosta 管理密码、安全验证和登录设备。':'Manage your password, verification and devices at LibreCosta.'}</p>
       </div>
      </div>}
      {(!part||part==='security') && <div className={styles.actions}>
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
