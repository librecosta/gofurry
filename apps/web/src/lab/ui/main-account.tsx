import { useRef, useState, type ReactNode } from 'react'
import { getRouteApi, Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import type { ThemePreference } from '../../appearance'
import { ExternalLinks } from '../../external-links'
import type { Locale } from '../../locale-path'
import { GlobalHeader, type MainContentPreference } from '../../main/global-header'
import { SpecimenFooter } from './main-specimen'
import type { AccountState } from '../../account/profile'
import { PersonalCentre } from '../../main/account/centre'
import ContentUnlockDialog from '../../main/content-confirmation'
import { ExternalLinkDialog } from '../../main/ui/external-link-dialog'
import { PageContainer } from '../../main/ui/page-container'
import { SelectField } from '../../main/ui/picker-fields'
import { SegmentedControl } from '../../main/ui/choices'
import { useToast } from '../../main/ui/toast'
import type { AvatarFiles } from '../../main/ui/avatar/image'
import { cooldown, longName, sample, usePreviewAvatar } from './account-samples'
import styles from './main-account.module.scss'

const route = getRouteApi('/lab/ui/main')
const states = [
  ['default', 'Amber Wolf'], ['guest', 'Guest'], ['checking', 'Checking sign-in'], ['custom', 'Custom avatar'],
  ['broken', 'Image failed'], ['founder', 'UID 1'], ['auto', 'Default name'], ['long', 'Long name'],
  ['cooldown', 'Name cooldown'], ['error', 'Load failed'], ['expired', 'Session expired'], ['recover', 'Closure pending'],
].map(([value, label]) => ({ value, label }))
const behaviours = [
  { value: 'normal', label: 'Success' }, { value: 'slow', label: 'Slow save' },
  { value: 'failure', label: 'Fail once' }, { value: 'verify', label: 'Verify for closure' },
]

export function MainAccount({ appearancePicker, appearance, onAppearanceChange }: {
  appearancePicker: ReactNode; appearance: ThemePreference; onAppearanceChange: (appearance: ThemePreference) => void
}) {
  const initial = route.useSearch()
  const [locale, setLocale] = useState<Locale>(initial.lang ?? 'zh')
  const [mode, setMode] = useState(initial.sample ?? 'default')
  const [behaviour, setBehaviour] = useState('normal')
  const [content, setContent] = useState<MainContentPreference>('SFW')
  const [confirm, setConfirm] = useState(false)
  const anchor = useRef<HTMLElement>(null)
  const [profile, setProfile] = useState(initial.sample === 'long' ? { ...sample, display_name: longName } : sample)
  const [files, setFiles] = useState<AvatarFiles | null>(null)
  const [photo, setPhoto] = useState(initial.sample ?? 'default')
  const [pending, setPending] = useState(false)
  const avatar = usePreviewAvatar(photo, files)
  const toast = useToast()
  const revision = useRef(0)
  const title = useRef<HTMLDivElement>(null)
  const state: AccountState = mode === 'guest' || mode === 'expired' || mode === 'error' || mode === 'checking'
    ? { kind: mode } : mode === 'recover' ? { kind: mode, closureAt: '2027-01-20T08:00:00Z' }
    : { kind: 'signed', profile: { ...profile, avatar } }

  function select(next: string) {
    revision.current++
    setMode(next)
    setFiles(null)
    setPhoto(next)
    setPending(next === 'recover')
    setProfile({ ...sample, uid: next === 'founder' ? 1 : sample.uid,
      display_name: next === 'auto' ? null : next === 'long' ? longName : sample.display_name,
      ...next === 'cooldown' && cooldown })
  }
  async function save(signal?: AbortSignal) {
    const id = revision.current
    await new Promise(resolve => setTimeout(resolve, behaviour === 'slow' ? 2800 : 360))
    signal?.throwIfAborted()
    if (id !== revision.current) throw new Error('Profile changed')
    if (behaviour === 'failure') {
      setBehaviour('normal')
      throw new Error('Simulated failure')
    }
  }
  function login() {
    setMode(pending ? 'recover' : files || photo === 'custom' ? 'custom' : 'default')
  }

  return <section data-gallery-section="account" className={styles.page}>
    <PageContainer className={styles.tools}>
      <Link to="/lab/ui/main" search={{}}><ArrowLeftIcon size={15} /> Gallery</Link>
      <SelectField label="Account state" size="compact" hideLabel value={mode} options={states} onValueChange={value => value && select(value)} />
      <SelectField label="Action result" size="compact" hideLabel value={behaviour} options={behaviours} onValueChange={value => value && setBehaviour(value)} />
      <SegmentedControl label="Language" value={locale} onChange={setLocale} choices={[{ value: 'zh', label: '中文' }, { value: 'en', label: 'EN' }]} />
      {appearancePicker}
    </PageContainer>
    <div lang={locale} className={styles.stage}>
      <ExternalLinks locale={locale} dialog={ExternalLinkDialog} preview>
        <GlobalHeader locale={locale} appearance={appearance} contentPreference={content} onLocaleChange={setLocale}
          onAppearanceChange={onAppearanceChange} onContentPreferenceChange={setContent}
          onConfirmNSFW={button => { anchor.current = button; setConfirm(true) }}
          account={mode === 'error' || mode === 'recover' ? undefined : {
            profile: state.kind === 'signed' ? state.profile : null,
            checking: mode === 'checking',
            onSignIn: login, onAccount: () => {
              title.current?.scrollIntoView({ block: 'start' })
              title.current?.querySelector('h1')?.focus({ preventScroll: true })
            } }} />
        <PageContainer ref={title} className={styles.body} role="region" aria-labelledby="account-title">
          <PersonalCentre key={revision.current} locale={locale} state={state} onRetry={login}
            onIdentity={() => toast({ title: locale === 'zh' ? '预览模式下不会打开 LibreCosta。' : 'LibreCosta links are disabled in this preview.' })}
            onRename={async name => { await save(); setProfile(p => ({ ...p, display_name: name, ...cooldown })) }}
            onAvatar={async (files, signal) => {
              await save(signal)
              setFiles(files)
              if (mode === 'default' || mode === 'broken') setMode('custom')
            }}
            onConfirm={async action => {
              if (behaviour === 'verify' && (action === 'remove' || action === 'recover')) return 'reauthentication_required'
              await save()
              if (action === 'restore') {
                setFiles(null)
                setPhoto('default')
                if (mode === 'custom' || mode === 'broken') setMode('default')
              } else if (action === 'recover') { setPending(false); setMode('default') }
              else {
                revision.current++
                if (action === 'remove') toast({ title: locale === 'zh' ? '已申请注销，30 天内登录可撤销。' : 'Closure requested. Sign in within 30 days to cancel.' })
                setPending(action === 'remove')
                setMode('guest')
              }
            }}
            onVerify={() => {
              setBehaviour('normal')
              toast({ title: locale === 'zh' ? '模拟验证成功，请重新确认操作。' : 'Verification simulated. Confirm your choice again.' })
            }} />
        </PageContainer>
        <PageContainer>
          <SpecimenFooter sources={[['PersonalCentre', 'main/account/centre.tsx'], ['Account workspace', 'main/account/shell.tsx'],
            ['Header', 'main/global-header.tsx']]} usage={'<PersonalCentre locale={locale} state={state} {...actions} />'} />
        </PageContainer>
        {confirm && <ContentUnlockDialog locale={locale} acceptedBefore={false} settings finalFocus={anchor}
          onClose={() => setConfirm(false)} onAccept={async () => { setContent('NSFW'); setConfirm(false) }} />}
      </ExternalLinks>
    </div>
  </section>
}
