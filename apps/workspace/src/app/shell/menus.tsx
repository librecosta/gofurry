import { QuestionIcon } from '@phosphor-icons/react/dist/csr/Question'
import { useAccountShortcuts } from '@gofurry/account/notifications'
import '@gofurry/account/notifications.css'
import { useId, useState } from 'react'
import type { useCurrentAccount } from '@gofurry/account'
import { write } from '@gofurry/account/client'
import { accountText, displayName } from '@gofurry/account/profile'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/csr/WarningCircle'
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

import { settingsPaths } from '../routes/paths'
import { follow } from '../routes/navigation'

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

export function Preferences(preferences: Settings) {
  const title = accountText[preferences.locale].preferences
  return (
    <Popover
      trigger={<Gear aria-label={title} />}
      align="end"
      width={320}
      title={title}
      closeLabel={copy[preferences.locale].close}
    >
      <GeneralFields {...preferences} />
    </Popover>
  )
}
export function GeneralFields(preferences: Settings & { className?: string }) {
  const { locale, theme, scrollBehavior, changeLocale, changeTheme, changeScrollBehavior } = preferences
  const text = copy[locale]
  const hint = useId()
  return (
    <div className={preferences.className ?? styles.settings}>
      <div>
        <span>{text.appearance}</span>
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
        <span>{text.language}</span>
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
        <span>{text.scrollBehavior}</span>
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
  )
}

type MenuProps = {
  restricted?: boolean
  session?: string
  preferences: Settings
  name: string
  avatar?: AvatarProps['avatar']
  uid: number
  href: string
  pending?: boolean
  onLogout: () => void
}

export function AccountMenu({
  restricted,
  session,
  preferences,
  name,
  avatar,
  uid,
  href,
  pending,
  onLogout,
}: MenuProps) {
  const { locale } = preferences
  const text = accountText[locale]
  const shortcuts = useAccountShortcuts(locale, session)
  const [copied, setCopied] = useState<'copied' | 'failed'>()
  const CopyStatus = copied === 'copied' ? CheckIcon : copied === 'failed' ? WarningCircleIcon : CopyIcon
  return (
    <Menu
      label={text.menu}
      align="end"
      className={styles.menu}
      onOpenChange={open => {
        if (open) {
          setCopied(undefined)
          shortcuts.refresh()
        }
      }}
      trigger={
        <Button variant="ghost" aria-label={text.menu} className={styles.account}>
          <span className={styles.profile}>
            <Avatar avatar={avatar} />
            <bdi>{name}</bdi>
            <CaretDownIcon aria-hidden="true" />
          </span>
        </Button>
      }
    >
      <div className={styles.identity}>
        <Avatar size="lg" avatar={avatar} />
        <div>
          <bdi>{name}</bdi>
          <div className={styles.uid}>
            <small>
              {copy[locale].uid} {uid}
            </small>
            <MenuItem
              label={text.copy}
              icon={<CopyStatus />}
              closeOnClick={false}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(String(uid))
                  setCopied('copied')
                } catch {
                  setCopied('failed')
                }
              }}
            />
            <span role="status">{copied && text[copied]}</span>
          </div>
        </div>
      </div>
      <MenuSeparator />
      <div className={styles.shortcuts}>
        {shortcuts.items.map(({ label, icon, description, href }) =>
          href ? (
            <MenuLinkItem
              key={label}
              label={label}
              icon={icon}
              aria-label={description}
              href={href}
              onClick={href === '/workspace/' ? follow : undefined}
            />
          ) : (
            <MenuItem key={label} label={label} icon={icon} disabled />
          ),
        )}
      </div>
      <MenuSeparator />
      <MenuLinkItem
        label={locale === 'zh' ? '帮助与反馈' : 'Help & feedback'}
        icon={<QuestionIcon />}
        href={(locale === 'zh' ? '/zh' : '') + '/support?from=' + encodeURIComponent(location.pathname)}
      />
      {restricted && (
        <MenuLinkItem
          label={locale === 'zh' ? 'Workspace 受限 · 查看状态' : 'Workspace restricted · View status'}
          icon={<UserIcon />}
          href={(locale === 'zh' ? '/zh' : '') + '/account/security'}
        />
      )}
      <MenuLinkItem label={text.account} icon={<UserIcon />} href={href} />
      <MenuLinkItem
        icon={<GearIcon />}
        label={copy[locale].settings}
        href={settingsPaths.general}
        onClick={follow}
      />
      <MenuSeparator />
      <MenuItem disabled={pending} icon={<SignOutIcon />} label={copy[locale].logout} onClick={onLogout} />
    </Menu>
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
    <>
      <AccountMenu
        key={profile.session_tag}
        session={profile.session_tag}
        preferences={preferences}
        name={displayName(profile, locale)}
        restricted={!!profile.services && profile.services.workspace !== 'active'}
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
    </>
  )
}
