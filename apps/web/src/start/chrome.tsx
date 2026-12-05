import { cx } from '../styles/classes'
import { icpFilingLookup } from '../deployment-filings'
import { Link } from '@tanstack/react-router'
import { useId, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useStartMotion } from './ui/motion'
import { HouseIcon } from '@phosphor-icons/react/dist/ssr/House'
import { CompassIcon } from '@phosphor-icons/react/dist/ssr/Compass'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { UserCircleIcon } from '@phosphor-icons/react/dist/ssr/UserCircle'
import { SignInIcon } from '@phosphor-icons/react/dist/ssr/SignIn'
import { Menu } from '@base-ui/react/menu'
import { Popover } from '@base-ui/react/popover'
import styles from './chrome.module.scss'
import overlay from './ui/overlays.module.scss'
import { StartIconButton } from './ui/controls'
import { StartMenuItem, StartMenuPopup } from './ui/overlays'
import { useStartPreferences } from './preferences'
import controls from './ui/controls.module.scss'
import { cnFiling } from './filing.config'
import { useStartMessages } from './messages'
import { localizedPath } from '../locale-path'
import { StartSettings } from './settings'
import { StartWeather } from './weather'
import { HomepageGuide } from './homepage-guide'

type HeaderPanel = 'homepage' | 'weather' | 'settings'

export function StartHeader() {
  const { locale, region, showHomepageEntry } = useStartPreferences()
  const m = useStartMessages()
  const home = localizedPath('/', locale, region)
  const [brandOpen, setBrandOpen] = useState(false)
  const [userOpen, setUserOpen] = useState(false)
  const [panel, setPanel] = useState<HeaderPanel | null>(null)
  const changePanel = (target: HeaderPanel, open: boolean) => setPanel(current => open ? target : current === target ? null : current)
  const brandPopup = useRef<HTMLDivElement>(null)
  const unavailableId = useId()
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
            <p id={unavailableId} className={styles.srOnly}>{m.unavailable}</p>
            <nav aria-label={m.navigation}>
              {home === '/' ? <Popover.Close nativeButton={false} render={<Link to="/" />} className={styles.navItem}><HouseIcon size={17} aria-hidden="true" />{m.home}</Popover.Close>
                : <button type="button" aria-disabled="true" aria-describedby={unavailableId} data-target={home} className={cx(styles.navItem, styles.pending)}><HouseIcon size={17} aria-hidden="true" />{m.home}</button>}
              <Popover.Close nativeButton={false} role="link" render={<Link to={localizedPath('/sites', locale, region)} />} className={styles.navItem}><CompassIcon size={17} aria-hidden="true" />{m.sites}</Popover.Close>
              <Popover.Close nativeButton={false} role="link" render={<Link to={localizedPath('/games', locale, region)} />} className={styles.navItem}><GameControllerIcon size={17} aria-hidden="true" />{m.games}</Popover.Close>
            </nav>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>}</AnimatePresence>
    </Popover.Root>
    <div data-start-actions className={styles.actions}>
      {showHomepageEntry && <HomepageGuide open={panel === 'homepage'} blocked={panel === 'weather' || panel === 'settings'}
        setOpen={value => changePanel('homepage', value)} />}
      <StartWeather open={panel === 'weather'} setOpen={value => changePanel('weather', value)} skipExit={panel === 'homepage'} />
      <StartSettings open={panel === 'settings'} setOpen={value => changePanel('settings', value)} />
      <Menu.Root open={userOpen} onOpenChange={setUserOpen} modal={false} highlightItemOnHover={false}>
        <Menu.Trigger aria-label={m.user} className={styles.action} render={<StartIconButton tone="header" />}><UserCircleIcon size={21} aria-hidden="true" /></Menu.Trigger>
        <AnimatePresence>{userOpen && <Menu.Portal keepMounted>
          <Menu.Positioner positionMethod="fixed" align="end" sideOffset={8} className={styles.menuPositioner}>
            <StartMenuPopup aria-label={m.user} data-start-user-menu>
              <StartMenuItem disabled closeOnClick={false} aria-label={`${m.login} (${m.unavailable})`}>
                <SignInIcon size={18} aria-hidden="true" />{m.login}
              </StartMenuItem>
            </StartMenuPopup>
          </Menu.Positioner>
        </Menu.Portal>}</AnimatePresence>
      </Menu.Root>
    </div>
  </header>
}

export function StartFooter() {
  const { region } = useStartPreferences()
  const m = useStartMessages()
  if (region !== 'CN') return null
  const hasICP = !!cnFiling.icp || cnFiling.showPending
  const hasSecurity = !!cnFiling.publicSecurity || cnFiling.showPending
  return <footer data-start-filing className={styles.footer}>
    <span className={styles.text}>{m.company}</span>
    <div className={cx(styles.text, styles.filings)}>
      {cnFiling.icp ? <a href={icpFilingLookup} target="_blank" rel="noopener noreferrer" className={styles.footerLink}>{cnFiling.icp.number}</a>
        : cnFiling.showPending && <span>{m.icpPending}</span>}
      {hasICP && hasSecurity && <span aria-hidden="true">·</span>}
      {cnFiling.publicSecurity ? <a href={cnFiling.publicSecurity.queryUrl} target="_blank" rel="noopener noreferrer" className={styles.footerLink}>
        <img src={cnFiling.publicSecurity.icon} alt={m.securityIcon} width={14} height={14} />{cnFiling.publicSecurity.number}
      </a> : cnFiling.showPending && <span>{m.securityPending}</span>}
    </div>
  </footer>
}
