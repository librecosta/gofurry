import { OptionalPanel } from '../page-error'
import { cx } from '../styles/classes'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useStartMotion } from './ui/motion'
import { HouseIcon } from '@phosphor-icons/react/dist/ssr/House'
import { CompassIcon } from '@phosphor-icons/react/dist/ssr/Compass'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { UserCircleIcon } from '@phosphor-icons/react/dist/ssr/UserCircle'
import { Popover } from '@base-ui/react/popover'
import styles from './chrome.module.scss'
import overlay from './ui/overlays.module.scss'
import { StartIconButton } from './ui/controls'
import { AccountMenu } from '../account/menu'
import { type AccountEntry, accountText, entryLabel } from '../account/profile'
import { StartTooltip } from './ui/overlays'
import { useStartPreferences } from './preferences'
import controls from './ui/controls.module.scss'
import { useStartMessages } from './messages'
import { localizedPath } from '../locale-path'
import { StartSettings } from './settings'
import { StartWeather } from './weather'
import { HomepageGuide } from './homepage-guide'

type HeaderPanel = 'homepage' | 'weather' | 'settings' | 'account'

export function StartHeader({ account }: { account?: AccountEntry }) {
  const { locale, showHomepageEntry } = useStartPreferences()
  const m = useStartMessages()
  const home = localizedPath('/', locale)
  const [brandOpen, setBrandOpen] = useState(false)
  const avatar = useRef<HTMLButtonElement>(null)
  const [panel, setPanel] = useState<HeaderPanel | null>(null)
  useEffect(() => {
    setPanel(current => current === 'account' || current === 'settings' ? null : current)
  }, [account?.profile?.uid])
  const changePanel = (target: HeaderPanel, open: boolean) => setPanel(current => open ? target : current === target ? null : current)
  const brandPopup = useRef<HTMLDivElement>(null)
  const transition = useStartMotion()
  // Keep text on its final pixel grid throughout the fade, including scaled displays.
  const animation = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition }
  return <header className={styles.header}>
    <Popover.Root open={brandOpen} onOpenChange={setBrandOpen}>
      <Popover.Trigger aria-label={m.brand} className={styles.brandTrigger}>
        <span role="img" aria-label="GoFurry" data-start-logo className={styles.logo} />
      </Popover.Trigger>
      <AnimatePresence>{brandOpen && <Popover.Portal keepMounted>
        <Popover.Positioner positionMethod="fixed" align="start" sideOffset={8} collisionPadding={16} className={styles.menuPositioner}>
          <Popover.Popup ref={brandPopup} data-start-brand initialFocus={type => type === 'keyboard' ? true : brandPopup.current}
            className={cx(overlay.menu, styles.brandPopup)} render={<motion.div {...animation} />}>
            <Popover.Title className={styles.srOnly}>{m.navigation}</Popover.Title>
            <nav aria-label={m.navigation}>
              <Popover.Close nativeButton={false} role="link" render={<Link to={home} reloadDocument />} className={styles.navItem}><HouseIcon size={17} aria-hidden="true" />{m.home}</Popover.Close>
              <Popover.Close nativeButton={false} role="link" render={<Link to={localizedPath('/sites', locale)} reloadDocument />} className={styles.navItem}><CompassIcon size={17} aria-hidden="true" />{m.sites}</Popover.Close>
              <Popover.Close nativeButton={false} role="link" render={<Link to={localizedPath('/games', locale)} reloadDocument />} className={styles.navItem}><GameControllerIcon size={17} aria-hidden="true" />{m.games}</Popover.Close>
            </nav>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>}</AnimatePresence>
    </Popover.Root>
    <div data-start-actions className={styles.actions}>
      {showHomepageEntry && <HomepageGuide open={panel === 'homepage'} blocked={panel !== null && panel !== 'homepage'}
        setOpen={value => changePanel('homepage', value)} />}
      <OptionalPanel><StartWeather open={panel === 'weather'} setOpen={value => changePanel('weather', value)} skipExit={panel === 'homepage'} /></OptionalPanel>
      <StartSettings open={panel === 'settings'} setOpen={value => changePanel('settings', value)}
        anchor={account?.profile ? avatar : undefined} />
      {account?.profile ? <AccountMenu locale={locale} profile={account.profile} trigger={avatar}
        triggerClass={cx(styles.action, styles.avatar)} popupClass={cx(overlay.menu, styles.account)}
        open={panel === 'account'} onOpenChange={value => {
          if (value) setBrandOpen(false)
          changePanel('account', value)
        }}
        onAccount={account.onAccount} onPreferences={() => setPanel('settings')} />
        : account?.checking ? <span role="status" aria-label={accountText[locale].checking} className={styles.action} />
        : account && <StartTooltip side="bottom" trigger={<StartIconButton tone="header" className={styles.action}
          aria-label={entryLabel(account, locale)} onClick={account.onSignIn}><UserCircleIcon size={21} aria-hidden="true" /></StartIconButton>}>
          {entryLabel(account, locale)}
        </StartTooltip>}
    </div>
  </header>
}
