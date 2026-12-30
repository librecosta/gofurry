import { Button } from '../main/ui/actions'
import { accountPath } from '@gofurry/account/profile'
import { TicketIcon } from '@phosphor-icons/react/dist/ssr/Ticket'
import { useEffect, useRef, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { Popover } from '@base-ui/react/popover'
import { AnimatePresence, motion } from 'motion/react'
import { GearIcon } from '@phosphor-icons/react/dist/ssr/Gear'
import { AccountShortcuts, useAccountShortcuts } from '@gofurry/account/notifications'
import { SignOutIcon } from '@phosphor-icons/react/dist/ssr/SignOut'
import { UserIcon } from '@phosphor-icons/react/dist/ssr/User'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { CopyIcon } from '@phosphor-icons/react/dist/ssr/Copy'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import type { Locale } from '../locale-path'
import { Avatar } from './avatar'
import { useCopy } from '../use-copy'
import { useMotionTiming } from '../motion'
import { cx } from '../styles/classes'
import { accountText, displayName, type Profile } from './profile'
import styles from './menu.module.scss'

export function AccountUID({ uid, locale, row }: { uid: number; locale: Locale; row?:boolean }) {
  const m = accountText[locale]
  const { copy, busy, status } = useCopy(String(uid))
  const Icon = status === 'copied' ? CheckIcon : status === 'failed' ? WarningCircleIcon : CopyIcon
  if(row)return <>
    <span>{uid}<span className={styles.hidden} role="status">{status && m[status]}</span></span>
    <Button size="compact" variant="secondary" aria-label={m.copy} disabled={busy} onClick={copy}>
      <Icon size={15} aria-hidden/>{status ? m[status] : locale==='zh'?'复制':'Copy'}
    </Button>
  </>
  return <span className={styles.uid}>UID {uid}
    <button type="button" aria-label={m.copy} aria-busy={busy} onClick={copy}>
      <Icon size={15} aria-hidden="true" />
    </button>
    <span className={styles.hidden} role="status">{status && m[status]}</span>
  </span>
}

type Props = {
  locale: Locale
  session?: string
  onLogout?: () => void
  signingOut?: boolean
  profile: Profile
  trigger: RefObject<HTMLButtonElement | null>
  triggerClass: string
  popupClass: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onAccount: () => void
  onPreferences: () => void
  preferences?: ReactNode
  sideOffset?: Popover.Positioner.Props['sideOffset']
}

export function AccountMenu({ locale, session, onLogout, signingOut, profile, trigger, triggerClass, popupClass, open, onOpenChange,
  onAccount, onPreferences, preferences, sideOffset = 8 }: Props) {
  const m = accountText[locale]
  const shortcuts = useAccountShortcuts(locale, session)
  const name = displayName(profile, locale)
  const popup = useRef<HTMLDivElement>(null)
  const account = useRef<HTMLButtonElement>(null)
  const transition = useMotionTiming(0.16, [0.2, 0, 0.3, 1])
  // Base UI handles hover transit. A mouse click pins the popup, so also
  // dismiss a clicked menu when the mouse leaves both surfaces.
  const actions = useRef<Popover.Root.Actions>(null)
  const pressed = useRef(false)
  const timer = useRef<number>(undefined)
  function clearLeave() { window.clearTimeout(timer.current) }
  useEffect(() => clearLeave, [open, preferences])
  function leave(event: PointerEvent) {
    if (!open || !pressed.current || preferences || event.pointerType !== 'mouse') return
    clearLeave()
    timer.current = window.setTimeout(() => {
      if (!popup.current?.querySelector(':focus-visible')) actions.current?.close()
    }, 200)
  }

  return <Popover.Root actionsRef={actions} open={open} onOpenChange={(next, details) => {
    pressed.current = next && details.reason === 'trigger-press' && details.event.type !== 'keydown'
    if (next) shortcuts.refresh()
    onOpenChange(next)
    // Hover opens without a focus manager, including when switching into preferences.
    if (!next && details.reason === 'escape-key') trigger.current?.focus()
  }}>
    <Popover.Trigger ref={trigger} aria-label={m.menu} openOnHover={!preferences} delay={160} closeDelay={180}
      onPointerEnter={clearLeave} onPointerLeave={leave} className={cx(styles.trigger, triggerClass)}>
      <Avatar avatar={profile.avatar} size={32} shape="soft-square" />
    </Popover.Trigger>
    <AnimatePresence>{open && <Popover.Portal keepMounted>
      <Popover.Positioner positionMethod="fixed" sideOffset={sideOffset} align="end" collisionPadding={8} className={styles.positioner}>
        <Popover.Popup ref={popup} lang={locale} finalFocus={trigger} initialFocus={type => type === 'keyboard' ? account.current : popup.current}
          onPointerEnter={clearLeave} onPointerLeave={leave}
          className={cx(styles.popup, popupClass)} data-preferences={!!preferences || undefined}
          render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />}>
          <Popover.Title className={preferences ? styles.title : styles.hidden}>{preferences ? m.preferences : m.menu}</Popover.Title>
          {preferences ?? <>
            <div className={styles.profile}>
              <Avatar avatar={profile.avatar} shape="soft-square" size={44} />
              <div><bdi title={name}>{name}</bdi><AccountUID key={profile.uid} uid={profile.uid} locale={locale} /></div>
            </div>
            <AccountShortcuts className={styles.item} items={shortcuts.items} />
            <button className={styles.item} type="button" ref={account} onClick={() => { onOpenChange(false); onAccount() }}>
              <UserIcon size={17} aria-hidden="true" />{m.account}
            </button>
            <a className={styles.item} href={accountPath(locale,'tickets')}>
              <TicketIcon size={17} aria-hidden="true" />{locale === 'zh' ? '我的工单' : 'My tickets'}
            </a>
            <button className={styles.item} type="button" onClick={() => { popup.current?.focus(); onPreferences() }}>
              <GearIcon size={17} aria-hidden="true" />{m.preferences}
            </button>
            {onLogout && <button className={styles.item} type="button" disabled={signingOut} onClick={onLogout}>
              <SignOutIcon size={17} aria-hidden="true" />{locale === 'zh' ? '退出登录' : 'Sign out'}
            </button>}
          </>}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>}</AnimatePresence>
  </Popover.Root>
}
