import { Menu } from '@base-ui/react/menu'
import { useState, type ReactNode } from 'react'
import type { useCurrentAccount } from '@gofurry/account'
import { write } from '@gofurry/account/client'
import { accountText, displayName } from '@gofurry/account/profile'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { MonitorIcon } from '@phosphor-icons/react/dist/csr/Monitor'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import { SignOutIcon } from '@phosphor-icons/react/dist/csr/SignOut'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { TranslateIcon } from '@phosphor-icons/react/dist/csr/Translate'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import { copy, languages, type Locale, type usePreferences } from '../../i18n/preferences'

function Popup({ label, children }: { label: string; children: ReactNode }) {
  return <Menu.Portal>
    <Menu.Positioner align="end" sideOffset={8} collisionPadding={10} className="positioner">
      <Menu.Popup aria-label={label} className="popup">{children}</Menu.Popup>
    </Menu.Positioner>
  </Menu.Portal>
}

const themes = { system: MonitorIcon, light: SunIcon, dark: MoonIcon }

export function Preferences({ locale, changeLocale, theme, changeTheme }: ReturnType<typeof usePreferences>) {
  const text = copy[locale]
  const Appearance = themes[theme]
  return <>
    <Menu.Root>
      <Menu.Trigger aria-label={text.language} title={text.language}><TranslateIcon /></Menu.Trigger>
      <Popup label={text.language}>
        <Menu.RadioGroup value={locale} onValueChange={changeLocale}>
          {Object.entries(languages).map(([value, name]) =>
            <Menu.RadioItem key={value} value={value} lang={value} className="item" closeOnClick>
              {name}<Menu.RadioItemIndicator><CheckIcon /></Menu.RadioItemIndicator>
            </Menu.RadioItem>)}
        </Menu.RadioGroup>
      </Popup>
    </Menu.Root>
    <Menu.Root>
      <Menu.Trigger aria-label={text.appearance} title={text.appearance}><Appearance /></Menu.Trigger>
      <Popup label={text.appearance}>
        <Menu.RadioGroup value={theme} onValueChange={changeTheme}>
          {(Object.keys(themes) as (keyof typeof themes)[]).map(value => {
            const Icon = themes[value]
            return <Menu.RadioItem key={value} value={value} className="item" closeOnClick>
              <Icon />{text[value]}<Menu.RadioItemIndicator><CheckIcon /></Menu.RadioItemIndicator>
            </Menu.RadioItem>
          })}
        </Menu.RadioGroup>
      </Popup>
    </Menu.Root>
  </>
}

type Account = ReturnType<typeof useCurrentAccount>

export function AccountMenu({ account, locale, href }: { account: Account; locale: Locale; href: string }) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const [broken, setBroken] = useState<string>()
  const profile = account.self
  if (!profile?.authenticated) return null
  const name = displayName(profile, locale)
  const avatar = profile.avatar?.small
  const text = accountText[locale]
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
  return <div className="account">
    <Menu.Root>
      <Menu.Trigger aria-label={text.menu}>
        <span className="avatar">{avatar && avatar !== broken
          ? <img src={avatar} alt="" referrerPolicy="no-referrer" onError={() => setBroken(avatar)} />
          : <UserIcon weight="fill" />}</span>
        <bdi>{name}</bdi><CaretDownIcon size={14} />
      </Menu.Trigger>
      <Popup label={text.menu}>
        <div className="identity"><bdi>{name}</bdi><small>{copy[locale].uid} {profile.uid}</small></div>
        <Menu.LinkItem href={href} className="item"><UserIcon />{text.account}</Menu.LinkItem>
        <Menu.Item disabled={pending} onClick={logout} className="item"><SignOutIcon />{copy[locale].logout}</Menu.Item>
      </Popup>
    </Menu.Root>
    {failed && <div role="alert">{copy[locale].uncertain}</div>}
  </div>
}
