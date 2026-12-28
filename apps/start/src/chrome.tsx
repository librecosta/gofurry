import { NotificationBell } from '@gofurry/account/notifications'
import '@gofurry/account/notifications.css'
import { DesktopMenuOpen, restoreFocus } from './desktop-input'
import { OptionalPanel } from './optional-panel'
import { cx } from './styles/classes'
import { Fragment, useContext, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useStartMotion } from './ui/motion'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { GearSixIcon } from '@phosphor-icons/react/dist/csr/GearSix'
import type { WeatherData } from './weather-data'
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House'
import { CompassIcon } from '@phosphor-icons/react/dist/csr/Compass'
import { GameControllerIcon } from '@phosphor-icons/react/dist/csr/GameController'
import { UserCircleIcon } from '@phosphor-icons/react/dist/csr/UserCircle'
import { Popover } from '@base-ui/react/popover'
import styles from './chrome.module.scss'
import overlay from './ui/overlays.module.scss'
import { StartIconButton } from './ui/controls'
import { AccountMenu } from './account/menu'
import { type AccountEntry, accountText, entryLabel } from '@gofurry/account/profile'
import { StartSpinner } from './ui/feedback'
import { StartTooltip } from './ui/overlays'
import { toolbarPlacement, useStartPreferences } from './preferences'
import controls from './ui/controls.module.scss'
import { useStartMessages } from './messages'
import { mainLink } from './navigation'
import { StartSettings } from './settings-entry'
import { StartWeather } from './weather'
import { HomepageGuide } from './homepage-guide'

type HeaderPanel = 'brand' | 'homepage' | 'weather' | 'settings' | 'account'

export function StartHeader({ account, onLogout, signingOut, onSearch, weatherSample }: { weatherSample?: WeatherData; onSearch?: () => void; account: AccountEntry; onLogout: () => void; signingOut?: boolean }) {
  const { locale, showLogo, toolbarPosition, avatarSize, showHomepageEntry, showWeather, accountButton } = useStartPreferences()
  const { side, align } = toolbarPlacement(toolbarPosition)
  const gear = accountButton === 'settings'
  const m = useStartMessages()
  const home = mainLink('/', locale)
  const avatar = useRef<HTMLButtonElement>(null)
  const [panel, setPanel] = useState<HeaderPanel | null>(null)
  useEffect(() => {
    setPanel(current => (current === 'brand' && !showLogo || current === 'weather' && !showWeather) ? null : current)
  }, [showLogo, showWeather])
  const desktopMenu = useContext(DesktopMenuOpen)
  useEffect(() => {
    if (desktopMenu) setPanel(null)
  }, [desktopMenu])
  const uid = account.profile?.uid
  const previous = useRef(uid)
  useEffect(() => {
    if (previous.current !== uid) setPanel(current => current === 'account' ? null : current)
    previous.current = uid
  }, [uid])
  const changePanel = (target: HeaderPanel, open: boolean) => setPanel(current => open ? target : current === target ? null : current)
  const brandPopup = useRef<HTMLDivElement>(null)
  const transition = useStartMotion()
  // Keep text on its final pixel grid throughout the fade, including scaled displays.
  const animation = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition }
  // Keyed controls retain state and keyboard order when switching edges.
  const actions = [
    onSearch && <StartIconButton key="search" tone="header" className={styles.action} aria-label={m.search} data-wake-search
      onClick={() => { setPanel(null); onSearch() }}><MagnifyingGlassIcon size={21} /></StartIconButton>,
    showHomepageEntry && <HomepageGuide key="home" open={panel === 'homepage'} blocked={panel !== null && panel !== 'homepage'}
      setOpen={value => changePanel('homepage', value)} />,
    showWeather && <OptionalPanel key="weather"><StartWeather sample={weatherSample} open={panel === 'weather'} setOpen={value => changePanel('weather', value)} skipExit={panel === 'homepage'} /></OptionalPanel>,
    <StartSettings key="settings" open={panel === 'settings'} setOpen={value => changePanel('settings', value)}
      anchor={account.profile ? avatar : undefined} />,
    account.session && <NotificationBell className={cx(styles.action, controls.header)} locale={locale} key={account.session} session={account.session} external />,
    <Fragment key="account">{account.profile ? <AccountMenu locale={locale} profile={account.profile} trigger={avatar}
      buttonIcon={gear ? <GearSixIcon size={21} aria-hidden="true" /> : undefined}
      buttonLabel={gear ? m.accountMenu : undefined}
      triggerClass={cx(styles.action, gear ? controls.header : styles.avatar, !gear && avatarSize === 'large' && styles.large)} popupClass={cx(overlay.menu, styles.account)}
      open={panel === 'account'} onOpenChange={value => changePanel('account', value)}
      signingOut={signingOut} onLogout={onLogout}
      onAccount={account.onAccount} onPreferences={() => setPanel('settings')} />
      : account.checking ? <span role="status" aria-label={accountText[locale].checking} className={styles.action}><StartSpinner /></span>
      : <StartTooltip side={side} trigger={<StartIconButton tone="header" className={styles.action}
        aria-label={entryLabel(account, locale)} onClick={account.onSignIn}><UserCircleIcon size={21} aria-hidden="true" /></StartIconButton>}>
        {entryLabel(account, locale)}
      </StartTooltip>}</Fragment>,
  ]
  return <header className={styles.header}>
    {showLogo && <Popover.Root open={panel === 'brand'} onOpenChange={open => changePanel('brand', open)}>
      <Popover.Trigger aria-label={m.brand} className={styles.brandTrigger}>
        <span role="img" aria-label="GoFurry" data-start-logo className={styles.logo} />
      </Popover.Trigger>
      <AnimatePresence>{panel === 'brand' && <Popover.Portal keepMounted>
        <Popover.Positioner positionMethod="fixed" align="start" sideOffset={8} collisionPadding={16} className={styles.menuPositioner}>
          <Popover.Popup ref={brandPopup} data-start-brand finalFocus={() => restoreFocus()} initialFocus={type => type === 'keyboard' ? true : brandPopup.current}
            className={cx(overlay.menu, styles.brandPopup)} render={<motion.div {...animation} />}>
            <Popover.Title className={styles.srOnly}>{m.navigation}</Popover.Title>
            <nav aria-label={m.navigation}>
              <Popover.Close nativeButton={false} role="link" render={<a href={home} />} className={styles.navItem}><HouseIcon size={17} aria-hidden="true" />{m.home}</Popover.Close>
              <Popover.Close nativeButton={false} role="link" render={<a href={mainLink('/sites', locale)} />} className={styles.navItem}><CompassIcon size={17} aria-hidden="true" />{m.sites}</Popover.Close>
              <Popover.Close nativeButton={false} role="link" render={<a href={mainLink('/games', locale)} />} className={styles.navItem}><GameControllerIcon size={17} aria-hidden="true" />{m.games}</Popover.Close>
            </nav>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>}</AnimatePresence>
    </Popover.Root>}
    <div data-start-actions={toolbarPosition} className={styles.actions}>
      {align === 'start' ? actions.reverse() : actions}
    </div>
  </header>
}
