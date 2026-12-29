import { CookieNotice } from '../../cookie-notice'
import { SunIcon } from '@phosphor-icons/react/dist/ssr/Sun'
import { MoonIcon } from '@phosphor-icons/react/dist/ssr/Moon'
import { EyeIcon } from '@phosphor-icons/react/dist/ssr/Eye'
import { EyeSlashIcon } from '@phosphor-icons/react/dist/ssr/EyeSlash'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/ssr/LockSimple'
import { ClockIcon } from '@phosphor-icons/react/dist/ssr/Clock'
import { PauseCircleIcon } from '@phosphor-icons/react/dist/ssr/PauseCircle'
import { LinkBreakIcon } from '@phosphor-icons/react/dist/ssr/LinkBreak'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { ShieldCheckIcon } from '@phosphor-icons/react/dist/ssr/ShieldCheck'
import '@gofurry/account/notifications.css'
import { useState, useRef } from 'react'
import { write } from '@gofurry/account/client'
import { useCurrentAccount, signIn } from '../../account/current'
import { AccountMenu } from '../../account/menu'
import { entryLabel } from '../../account/profile'
import { usePreferences } from '../../preferences'
import { Button, IconButton } from '../ui/actions'
import { TextField } from '../ui/fields'
import { Spinner } from '../ui/feedback'
import ContentUnlockDialog from '../content-confirmation'
import { mainContentEndpoint } from '../../content-preference'
import { label, stateKey } from './access'
import surface from '../ui/overlays.module.scss'
import css from '../Shared.module.scss'

export function login(slug: string, ids: string[] = []) {
  try {
    sessionStorage.setItem(stateKey, slug)
    sessionStorage.setItem('gf-save-items', JSON.stringify(ids))
  } catch {
    return false
  }
  // The account return path contains neither the unlisted ID nor the proof.
  history.replaceState(null, '', '/s/return')
  signIn()
  return true
}
export function GuestBar({ slug, z, language }: { slug: string; z: boolean; language: () => void }) {
  const [settings, configure] = useState(false)
  const { theme, setTheme } = usePreferences()
  const locale = z ? 'zh' : 'en',
    home = z ? '/zh' : ''
  const account = useCurrentAccount(() => location.assign(home + '/account'))
  const { entry } = account
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, menu] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(false)
  async function logout() {
    if (!entry.session || busy) return
    wait(true)
    try {
      await write<void>(entry.session, 'auth/logout', 'POST')
      account.commit({ authenticated: false })
      menu(false)
    } catch {
      await account.refresh()
      fail(true)
    } finally {
      wait(false)
    }
  }
  const appearance = theme === 'dark' ? (z ? '切换浅色' : 'Light mode') : z ? '切换深色' : 'Dark mode'
  return (
    <>
      <header className={css.top}>
        <a href={home || '/'}>
          <img width={126} height={32} src="/brand/gofurry-horizontal.svg" alt="GoFurry" />
        </a>
        <Button variant="ghost" size="compact" onClick={language}>
          {z ? 'English' : '中文'}
        </Button>
        <IconButton
          title={appearance}
          aria-label={appearance}
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </IconButton>
        {entry.profile ? (
          <AccountMenu
            session={entry.session}
            profile={entry.profile}
            locale={locale}
            open={open}
            onOpenChange={v => {
              menu(v)
              if (!v) configure(false)
            }}
            trigger={trigger}
            triggerClass={css.avatar}
            popupClass={surface.surface}
            onAccount={entry.onAccount}
            onPreferences={() => configure(true)}
            preferences={
              settings ? (
                <div className={css.form}>
                  <Button variant="secondary" onClick={language}>
                    {z ? 'English' : '中文'}
                  </Button>
                  <Button variant="secondary" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
                    {appearance}
                  </Button>
                  <Button variant="ghost" onClick={() => setTheme('system')}>
                    {z ? '跟随系统' : 'System theme'}
                  </Button>
                </div>
              ) : undefined
            }
            onLogout={logout}
            signingOut={busy}
          />
        ) : entry.checking ? (
          <Spinner label={z ? '登录状态' : 'Account'} />
        ) : (
          <Button
            size="compact"
            variant="secondary"
            onClick={() => {
              if (entry.recovery || entry.retry) entry.onSignIn()
              else if (!login(slug)) fail(true)
            }}
          >
            {entryLabel(entry, locale)}
          </Button>
        )}
      </header>
      <div className={css.notice}>
        <CookieNotice locale={locale} product="main" />
      </div>
      {error && <p role="alert">{label(z, 'error')}</p>}
    </>
  )
}
const states: Record<string, [string, string]> = {
  paused: ['分享者可以恢复此链接，请稍后再来查看。', 'The owner can resume access to this link.'],
  expired: ['请联系分享者获取新链接。', 'Ask the owner for a new link.'],
  revoked: ['此链接已停止使用。', 'This link is no longer active.'],
  missing: ['请检查链接，或联系分享者。', 'Check the URL or contact the owner.'],
  restricted: ['当前无法访问此分享。', 'This link is unavailable.'],
}
export function AccessState({
  gate,
  error,
  busy,
  z,
  submit,
}: {
  gate: string
  error: string
  busy: boolean
  z: boolean
  submit: (password?: string) => void
}) {
  const [pass, set] = useState(''),
    [visible, reveal] = useState(false),
    [confirm, ask] = useState(false)
  const focus = useRef<HTMLButtonElement>(null)
  const code = gate || error
  if (!code)
    return (
      <section className={css.gate}>
        <Spinner size={24} label={z ? '加载中' : 'Loading'} />
      </section>
    )
  const locked = ['wrong', 'password'].includes(gate)
  const Icon = locked
    ? LockSimpleIcon
    : gate === 'paused'
      ? PauseCircleIcon
      : gate === 'expired'
        ? ClockIcon
        : gate === 'adult'
          ? ShieldCheckIcon
          : gate
            ? LinkBreakIcon
            : WarningCircleIcon
  const toggle = visible ? (z ? '隐藏密码' : 'Hide password') : z ? '显示密码' : 'Show password'
  return (
    <section className={css.gate}>
      <div>
        <Icon size={36} aria-hidden />
        <h1>{locked ? (z ? '此分享需要密码' : 'Password protected') : label(z, gate || error)}</h1>
        {locked ? (
          <form
            className={css.form}
            onSubmit={e => {
              e.preventDefault()
              submit(pass)
            }}
          >
            <p>{z ? '输入分享者提供的访问密码。' : 'Enter the password from the owner.'}</p>
            <div className={css.password}>
              <TextField
                label={z ? '访问密码' : 'Password'}
                hideLabel
                placeholder={z ? '访问密码' : 'Password'}
                type={visible ? 'text' : 'password'}
                autoComplete="off"
                value={pass}
                required
                onChange={e => set(e.target.value)}
              />
              <IconButton aria-label={toggle} title={toggle} onClick={() => reveal(!visible)}>
                {visible ? <EyeSlashIcon /> : <EyeIcon />}
              </IconButton>
            </div>
            {error && error !== 'password' && <span role="alert">{label(z, error)}</span>}
            <Button type="submit" disabled={!pass} loading={busy}>
              {z ? '访问分享' : 'Continue'}
            </Button>
          </form>
        ) : gate === 'adult' ? (
          <>
            <Button ref={focus} onClick={() => ask(true)}>
              {z ? '确认访问' : 'Confirm access'}
            </Button>
            {confirm && (
              <ContentUnlockDialog
                locale={z ? 'zh' : 'en'}
                acceptedBefore={false}
                onClose={() => ask(false)}
                finalFocus={focus}
                onAccept={async body => {
                  const res = await fetch(mainContentEndpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ mode: 'NSFW', ...body }),
                  })
                  if (!res.ok) throw Error()
                  ask(false)
                  submit()
                }}
              />
            )}
          </>
        ) : states[code] ? (
          <>
            <p>{states[code][z ? 0 : 1]}</p>
            <a href={z ? '/zh' : '/'}>{z ? '返回 GoFurry' : 'Back to GoFurry'}</a>
          </>
        ) : (
          <Button variant="secondary" loading={busy} onClick={() => submit()}>
            {z ? '重新加载' : 'Retry'}
          </Button>
        )}
      </div>
    </section>
  )
}
