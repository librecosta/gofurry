import { Menu } from '@base-ui/react/menu'
import { Popover } from '@base-ui/react/popover'
import { useId, useRef, useState, type RefObject } from 'react'
import type { useCurrentAccount } from '@gofurry/account'
import { write } from '@gofurry/account/client'
import { accountText, displayName } from '@gofurry/account/profile'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { SignOutIcon } from '@phosphor-icons/react/dist/csr/SignOut'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import { AccountTrigger } from '../../ui/components/Identity'
import { IconButton } from '../../ui/components/Button'
import { Tooltip } from '../../ui/components/Tooltip'
import { copy, languages, type Locale, type usePreferences } from '../../i18n/preferences'
import styles from './menus.module.scss'

type Settings = ReturnType<typeof usePreferences>

function PreferencePanel({
  preferences,
  anchor,
}: {
  preferences: Settings
  anchor?: RefObject<HTMLButtonElement | null>
}) {
  const { locale, changeLocale, theme, changeTheme } = preferences
  const text = copy[locale]
  const group = useId()
  return (
    <Popover.Portal>
      <Popover.Positioner
        anchor={anchor}
        positionMethod="fixed"
        align="end"
        sideOffset={8}
        collisionPadding={8}
        className="positioner"
      >
        <Popover.Popup finalFocus={anchor} className={styles.panel}>
          <Popover.Title>{accountText[locale].preferences}</Popover.Title>
          <fieldset role="radiogroup">
            <legend>{text.appearance}</legend>
            <div>
              {(['light', 'dark', 'system'] as const).map(value => (
                <label key={value}>
                  <input
                    type="radio"
                    name={group + 'theme'}
                    checked={theme === value}
                    onChange={() => changeTheme(value)}
                  />
                  <span>{text[value]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset role="radiogroup">
            <legend>{text.language}</legend>
            <div>
              {(Object.keys(languages) as Locale[]).map(value => (
                <label key={value} lang={value}>
                  <input
                    type="radio"
                    name={group + 'locale'}
                    checked={locale === value}
                    onChange={() => changeLocale(value)}
                  />
                  <span>{languages[value]}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  )
}

export function Preferences(preferences: Settings) {
  const label = accountText[preferences.locale].preferences
  return (
    <Popover.Root>
      <Tooltip label={label}>
        <Popover.Trigger
          render={
            <IconButton aria-label={label}>
              <GearIcon />
            </IconButton>
          }
        />
      </Tooltip>
      <PreferencePanel preferences={preferences} />
    </Popover.Root>
  )
}

type MenuProps = {
  preferences: Settings
  name: string
  avatar?: string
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
      <Menu.Root
        onOpenChangeComplete={open => {
          // Finish dismissing the menu before the preferences panel takes focus.
          if (!open && handoff.current) {
            handoff.current = false
            setSettings(true)
          }
        }}
      >
        <AccountTrigger ref={trigger} label={text.menu} name={name} avatar={avatar} />
        <Menu.Portal>
          <Menu.Positioner align="end" sideOffset={8} collisionPadding={10} className="positioner">
            <Menu.Popup aria-label={text.menu} className="popup">
              <div className={styles.identity}>
                <bdi>{name}</bdi>
                <small>
                  {copy[locale].uid} {uid}
                </small>
              </div>
              <Menu.LinkItem href={href} className="item">
                <UserIcon />
                {text.account}
              </Menu.LinkItem>
              <Menu.Item
                className="item"
                onClick={() => {
                  handoff.current = true
                }}
              >
                <GearIcon />
                {text.preferences}
              </Menu.Item>
              <Menu.Item disabled={pending} onClick={onLogout} className="item">
                <SignOutIcon />
                {copy[locale].logout}
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <Popover.Root open={settings} onOpenChange={setSettings}>
        <PreferencePanel preferences={preferences} anchor={trigger} />
      </Popover.Root>
    </>
  )
}

type Account = ReturnType<typeof useCurrentAccount>

export function SignedAccount({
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
        avatar={profile.avatar?.small}
        href={href}
        pending={pending}
        onLogout={logout}
      />
      {failed && (
        <div role="alert" className={styles.alert}>
          {copy[locale].uncertain}
        </div>
      )}
    </div>
  )
}
