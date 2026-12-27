import { useId, useRef, useState, type RefObject } from 'react'
import type { useCurrentAccount } from '@gofurry/account'
import { write } from '@gofurry/account/client'
import { accountText, displayName } from '@gofurry/account/profile'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { SignOutIcon } from '@phosphor-icons/react/dist/csr/SignOut'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import { MonitorIcon } from '@phosphor-icons/react/dist/csr/Monitor'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { Avatar, type AvatarProps } from '../../ui/display/Avatar'
import { Button, IconButton, type IconButtonProps } from '../../ui/actions/Actions'
import { SegmentedControl } from '../../ui/choices/SegmentedControl'
import { Menu, MenuItem, MenuLinkItem, MenuSeparator } from '../../ui/floating/Menu'
import { Popover } from '../../ui/floating/Popover'
import { Tooltip } from '../../ui/floating/Tooltip'
import { InlineNotice } from '../../ui/feedback/InlineNotice'
import { copy, languages, type usePreferences } from '../../i18n/preferences'
import styles from './menus.module.scss'

type Settings = ReturnType<typeof usePreferences>

function Gear(props: Omit<IconButtonProps, 'children'>) {
  return (
    <Tooltip
      label={props['aria-label']}
      disabled={props['aria-expanded'] === true || props['aria-expanded'] === 'true'}
    >
      <IconButton {...props}>
        <GearIcon />
      </IconButton>
    </Tooltip>
  )
}

type Handoff = {
  anchor: RefObject<HTMLButtonElement | null>
  open: boolean
  onOpenChange: (next: boolean) => void
}

export function Preferences({ handoff, ...preferences }: Settings & { handoff?: Handoff }) {
  const { locale, theme, scrollBehavior, changeLocale, changeTheme, changeScrollBehavior } = preferences
  const text = copy[locale]
  const title = accountText[locale].preferences
  const hint = useId()
  return (
    <Popover
      {...(handoff ?? { trigger: <Gear aria-label={title} /> })}
      align="end"
      width={320}
      title={title}
      closeLabel={text.close}
    >
      <div className={styles.settings}>
        <div>
          {text.appearance}
          <SegmentedControl
            layout="equal"
            className={styles.appearance}
            label={text.appearance}
            value={theme}
            onValueChange={value => value && changeTheme(value)}
            options={[
              { value: 'light', icon: <SunIcon />, label: text.light },
              { value: 'dark', icon: <MoonIcon />, label: text.dark },
              { value: 'system', icon: <MonitorIcon />, label: text.system },
            ]}
          />
        </div>
        <div>
          {text.language}
          <SegmentedControl
            layout="equal"
            label={text.language}
            value={locale}
            onValueChange={value => value && changeLocale(value)}
            options={[
              { value: 'zh', label: languages.zh },
              { value: 'en', label: languages.en },
            ]}
          />
        </div>
        <div>
          {text.scrollBehavior}
          <SegmentedControl
            layout="equal"
            label={text.scrollBehavior}
            aria-describedby={hint}
            value={scrollBehavior}
            onValueChange={value => value && changeScrollBehavior(value)}
            options={[
              { value: 'pinned', label: text.pinned },
              { value: 'compact', label: text.compact },
            ]}
          />
          <p id={hint}>{scrollBehavior === 'pinned' ? text.pinnedHint : text.compactHint}</p>
        </div>
      </div>
    </Popover>
  )
}

type MenuProps = {
  preferences: Settings
  name: string
  avatar?: AvatarProps['avatar']
  uid: number
  href: string
  pending?: boolean
  onLogout: () => void
}

export function AccountMenu({ preferences, name, avatar, uid, href, pending, onLogout }: MenuProps) {
  const { locale } = preferences
  const text = accountText[locale]
  const trigger = useRef<HTMLButtonElement>(null)
  const handoff = useRef(false)
  const [settings, setSettings] = useState(false)
  return (
    <>
      <Menu
        label={text.menu}
        align="end"
        className={styles.menu}
        trigger={
          <Button ref={trigger} variant="ghost" aria-label={text.menu} className={styles.account}>
            <span className={styles.profile}>
              <Avatar avatar={avatar} />
              <bdi>{name}</bdi>
              <CaretDownIcon aria-hidden="true" />
            </span>
          </Button>
        }
        onOpenChangeComplete={open => {
          // Let the menu finish restoring focus before opening the panel.
          if (!open && handoff.current) {
            handoff.current = false
            setSettings(true)
          }
        }}
      >
        <div className={styles.identity}>
          <Avatar size="lg" avatar={avatar} />
          <div>
            <bdi>{name}</bdi>
            <small>
              {copy[locale].uid} {uid}
            </small>
          </div>
        </div>
        <MenuSeparator />
        <MenuLinkItem label={text.account} icon={<UserIcon />} href={href} />
        <MenuItem
          icon={<GearIcon />}
          label={text.preferences}
          onClick={() => {
            handoff.current = true
          }}
        />
        <MenuSeparator />
        <MenuItem disabled={pending} icon={<SignOutIcon />} label={copy[locale].logout} onClick={onLogout} />
      </Menu>
      <Preferences
        {...preferences}
        handoff={{ anchor: trigger, open: settings, onOpenChange: setSettings }}
      />
    </>
  )
}

type Account = ReturnType<typeof useCurrentAccount>

// Keep an in-flight sign-out with the session, even when a route replaces its header.
export function useAccountMenu({
  account,
  preferences,
  href,
}: {
  account: Account
  preferences: Settings
  href: string
}) {
  const { locale } = preferences
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const profile = account.self
  if (!profile?.authenticated) return null
  async function logout() {
    if (pending || !profile?.authenticated) return
    setPending(true)
    setFailed(false)
    try {
      await write<void>(profile.session_tag, 'auth/logout', 'POST')
      account.commit({ authenticated: false })
    } catch {
      const current = await account.refresh()
      setFailed(!current || current.authenticated)
    } finally {
      setPending(false)
    }
  }
  return (
    <div>
      <AccountMenu
        preferences={preferences}
        name={displayName(profile, locale)}
        uid={profile.uid}
        avatar={profile.avatar}
        href={href}
        pending={pending}
        onLogout={logout}
      />
      {failed && (
        <div className={styles.alert} data-surface="elevated">
          <InlineNotice
            tone="error"
            live="assertive"
            close={{ label: copy[locale].close, onClick: () => setFailed(false) }}
          >
            {copy[locale].uncertain}
          </InlineNotice>
        </div>
      )}
    </div>
  )
}
