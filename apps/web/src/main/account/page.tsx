import { useContext } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { AccountError, uploadAvatar, write, type Signed } from '../../account/client'
import { CurrentAccount, signIn } from '../../account/current'
import { localizedPath } from '../../locale-path'
import { usePreferences } from '../../preferences'
import { PersonalCentre } from './centre'

export function AccountPage({part='gate'}:{part?:'overview'|'profile'|'security'|'gate'}) {
  const { locale } = usePreferences()
  const navigate = useNavigate()
  const { state, self, refresh, commit } = useContext(CurrentAccount)!
  const tag = self?.session_tag

  async function change<T>(operation: (tag: string) => Promise<T>) {
    if (!tag) throw new Error('sign_in_required')
    try {
      return await operation(tag)
    } catch (error) {
      if (error instanceof AccountError && error.message !== 'reauthentication_required' &&
          ([401, 403].includes(error.status) || ['session_changed', 'display_name_cooldown'].includes(error.message))) {
        await refresh()
      }
      throw error
    }
  }

  return <PersonalCentre part={part} key={tag} locale={locale} state={state}
    onLogin={() => signIn()} onRetry={refresh} onVerify={() => signIn(true)}
    onIdentity={() => {
      if (self?.authenticated) window.open(self.identity_account_url, '_blank', 'noopener,noreferrer')
    }}
    onRename={async name => {
      commit(await change(key => write<Signed>(key, 'me/display-name', 'PATCH', { display_name: name })))
    }}
    onAvatar={async (files, signal) => {
      const result = await change(key => uploadAvatar(key, files, signal, refresh))
      commit(result)
    }}
    onConfirm={async action => {
      if (action === 'restore') {
        await change(key => write(key, 'me/avatar', 'DELETE'))
        commit({ avatar: null })
        return
      }
      if (action === 'logout') {
        await change(key => write(key, 'auth/logout', 'POST'))
      } else {
        try {
          const result = await change(key => write<Signed | { authenticated: false }>(key, 'me/closure', 'POST',
            { action: action === 'remove' ? 'request' : 'cancel', confirm: true }))
          if (result.authenticated) {
            commit(result)
            return
          }
        } catch (error) {
          if (error instanceof AccountError && error.message === 'reauthentication_required') return 'reauthentication_required'
          throw error
        }
      }
      if (commit({ authenticated: false })) await navigate({ to: localizedPath('/', locale), replace: true })
    }} />
}
