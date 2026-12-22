import { useRef, useState } from 'react'
import { useCurrentAccount } from '@gofurry/account'
import { write } from '@gofurry/account/client'
import { StartHeader } from './chrome'
import { useStartPreferences } from './preferences'
import { mainLink } from './navigation'
import { useStartToast } from './ui/toast'
import documentStyles from './styles/document.module.scss'
import styles from './App.module.scss'

export function App() {
  const { locale } = useStartPreferences()
  const account = useCurrentAccount(() => window.open(mainLink('/account', locale), '_blank', 'noopener,noreferrer'))
  const busy = useRef(false)
  const [pending, setPending] = useState(false)
  const notify = useStartToast()

  async function logout() {
    if (busy.current || !account.self?.authenticated) return
    busy.current = true
    setPending(true)
    try {
      await write<void>(account.self.session_tag, 'auth/logout', 'POST')
      account.commit({ authenticated: false })
    } catch {
      // Reconcile an uncertain write without replaying it.
      const current = await account.refresh()
      if (!current || current.authenticated) notify(locale === 'zh' ? '暂时无法确认退出状态' : 'Could not confirm sign-out', 'error')
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  return <>
    <div aria-hidden="true" data-page-dots className={documentStyles.dots} />
    <div data-start-page className={styles.canvas}>
      <StartHeader account={account.entry} onLogout={logout} signingOut={pending} />
      <main />
    </div>
  </>
}
