import { QuestionIcon } from '@phosphor-icons/react/dist/csr/Question'
import { mainLink } from '../navigation'
import { restoreFocus } from '../desktop-input'
import { SignOutIcon } from '@phosphor-icons/react/dist/csr/SignOut'
import { useEffect, useRef, type ReactNode, type PointerEvent, type RefObject } from 'react'
import { Popover } from '@base-ui/react/popover'
import { AnimatePresence, motion } from 'motion/react'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { AccountShortcuts, useAccountShortcuts } from '@gofurry/account/notifications'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/csr/WarningCircle'
import { type Locale, useStartPreferences, toolbarPlacement } from '../preferences'
import { Avatar } from './avatar'
import { useCopy } from '../use-copy'
import { useMotionTiming } from '../motion'
import { cx } from '../styles/classes'
import { accountText, displayName, type Profile } from '@gofurry/account/profile'
import styles from './menu.module.scss'

export function AccountUID({ uid, locale }: { uid: number; locale: Locale }) {
  const m = accountText[locale]
  const { copy, busy, status } = useCopy(String(uid))
  const Icon = status === 'copied' ? CheckIcon : status === 'failed' ? WarningCircleIcon : CopyIcon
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
  profile: Profile
  trigger: RefObject<HTMLButtonElement | null>
  buttonIcon?: ReactNode
  buttonLabel?: string
  triggerClass: string
  popupClass: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onAccount: () => void
  onPreferences: () => void
  onLogout: () => void
  signingOut?: boolean
  sideOffset?: Popover.Positioner.Props['sideOffset']
}

export function AccountMenu({ locale, session, profile, trigger, buttonIcon, buttonLabel, triggerClass, popupClass, open, onOpenChange,
  onAccount, onPreferences, onLogout, signingOut, sideOffset = 8 }: Props) {
  const { avatarSize, avatarShape, toolbarPosition } = useStartPreferences()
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
  useEffect(() => clearLeave, [open])
  function leave(event: PointerEvent) {
    if (!open || !pressed.current || event.pointerType !== 'mouse') return
    clearLeave()
    timer.current = window.setTimeout(() => {
      if (!popup.current?.querySelector(':focus-visible')) actions.current?.close()
    }, 200)
  }

  return <Popover.Root actionsRef={actions} open={open} onOpenChange={(next, details) => {
    pressed.current = next && details.reason === 'trigger-press' && details.event.type !== 'keydown'
    if (next) shortcuts.refresh()
    onOpenChange(next)
    // Hover opens without a focus manager.
    if (!next && details.reason === 'escape-key') trigger.current?.focus()
  }}>
    <Popover.Trigger ref={trigger} aria-label={buttonLabel ?? m.menu} openOnHover delay={160} closeDelay={180}
      onPointerEnter={clearLeave} onPointerLeave={leave} className={cx(!buttonIcon && styles.trigger, triggerClass)}>
      {buttonIcon ?? <Avatar avatar={profile.avatar} size={avatarSize === 'large' ? 40 : 32} shape={avatarShape} />}
    </Popover.Trigger>
    <AnimatePresence>{open && <Popover.Portal keepMounted>
      <Popover.Positioner positionMethod="fixed" sideOffset={sideOffset} {...toolbarPlacement(toolbarPosition)} collisionPadding={12} className={styles.positioner}>
        <Popover.Popup ref={popup} lang={locale} finalFocus={() => restoreFocus(trigger.current)} initialFocus={type => type === 'keyboard' ? account.current : popup.current}
          onPointerEnter={clearLeave} onPointerLeave={leave}
          className={cx(styles.popup, popupClass)}
          render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />}>
          <Popover.Title className={styles.hidden}>{m.menu}</Popover.Title>
          <div className={styles.profile}>
            <Avatar avatar={profile.avatar} shape="soft-square" size={44} />
            <div><bdi>{name}</bdi><AccountUID key={profile.uid} uid={profile.uid} locale={locale} /></div>
          </div>
          <AccountShortcuts className={styles.item} items={shortcuts.items} external />
          {profile.services && profile.services.start !== 'active' && (
            <button className={styles.item} type="button" onClick={() => location.assign((locale === 'zh' ? '/zh' : '') + '/account/security')}>
              {locale === 'zh' ? 'Start 服务受限 · 查看状态' : 'Start restricted · View status'}
            </button>
          )}
          <button className={styles.item} type="button" ref={account} onClick={() => { onOpenChange(false); onAccount() }}>
            <UserIcon size={17} aria-hidden="true" />{m.account}
          </button>
          <a className={styles.item} href={mainLink('/support?from=/start/', locale)} target="_blank" rel="noopener noreferrer">
            <QuestionIcon size={17} aria-hidden="true" />{locale === 'zh' ? '帮助与反馈' : 'Help & feedback'}
          </a>
          <button className={styles.item} type="button" onClick={() => { popup.current?.focus(); onPreferences() }}>
            <GearIcon size={17} aria-hidden="true" />{m.preferences}
          </button>
          <button className={styles.item} type="button" disabled={signingOut} onClick={onLogout}>
            <SignOutIcon size={17} aria-hidden="true" />{locale === 'zh' ? '退出登录' : 'Sign out'}
          </button>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>}</AnimatePresence>
  </Popover.Root>
}
