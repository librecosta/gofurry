import { lazy, Suspense, useContext, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router'
import { CurrentAccount } from '../../account/current'
import { accountPath, accountText, guestTicketPath, type AccountSection } from '../../account/profile'
import { usePreferences } from '../../preferences'
import { ScrollArea } from '../../../../workspace/src/ui/components/ScrollArea'
import { Button, ButtonLink } from '../ui/actions'
import { DropdownMenu, MenuItem } from '../ui/overlays'
import { LoadingRegion } from '../ui/feedback'
import { Tabs } from '../ui/navigation'
import { sectionFor, title, type Area } from './location'
import { UserCircleIcon } from '@phosphor-icons/react/dist/ssr/UserCircle'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/ssr/SquaresFour'
import { UserIcon } from '@phosphor-icons/react/dist/ssr/User'
import { ThumbsUpIcon } from '@phosphor-icons/react/dist/ssr/ThumbsUp'
import { HandHeartIcon } from '@phosphor-icons/react/dist/ssr/HandHeart'
import { TicketIcon } from '@phosphor-icons/react/dist/ssr/Ticket'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/ssr/SlidersHorizontal'
import { ShieldCheckIcon } from '@phosphor-icons/react/dist/ssr/ShieldCheck'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { centreText } from './text'
import s from './shell.module.scss'

const AccountPage = lazy(() => import('./page').then(m => ({ default: m.AccountPage })))
const sections = [
  ['overview', SquaresFourIcon],
  ['profile', UserIcon],
  ['reviews', ThumbsUpIcon],
  ['contributions', HandHeartIcon],
  ['tickets', TicketIcon],
  ['preferences', SlidersHorizontalIcon],
  ['security', ShieldCheckIcon],
] as const
const tabs: Partial<Record<Area, string[][]>> = {
  profile: [
    ['', '基本资料', 'Basic profile'],
    ['public', '公开主页', 'Public profile'],
  ],
  preferences: [
    ['', '通用', 'General'],
    ['messages', '消息', 'Messages'],
  ],
  reviews: [
    ['', '全部评价', 'All reviews'],
    ['site', '网站评价', 'Sites'],
    ['game', '游戏评价', 'Games'],
  ],
  contributions: [
    ['', '全部贡献', 'All contributions'],
    ['site', '网站贡献', 'Sites'],
    ['game', '游戏贡献', 'Games'],
  ],
  tickets: [
    ['', '全部工单', 'All tickets'],
    ['feedback', '反馈', 'Feedback'],
    ['submission', '投稿', 'Submissions'],
  ],
}

// Only keep navigation offsets in this tab's memory. Never persist session tags.
const positions = new Map<string, number>()
export function AccountShell() {
  const { locale, contentPreference } = usePreferences()
  const { entry } = useContext(CurrentAccount)!
  const { pathname, hash } = useLocation()
  const area = sectionFor(pathname)
  const selected: AccountSection = area === 'detail' ? 'tickets' : area
  const navigate = useNavigate()
  const name = accountText[locale].account
  const zh = locale === 'zh'
  useLayoutEffect(() => {
    for (const key of positions.keys())
      if (!entry.session || !key.startsWith(entry.session + '|')) positions.delete(key)
  }, [entry.session])
  // A fragment on the initial request is invisible to SSR.
  useLayoutEffect(() => {
    if (area === 'overview' && hash === 'privacy')
      void navigate({ to: accountPath(locale, 'profile'), search: { tab: 'public' }, replace: true })
  }, [area, hash, locale, navigate])
  if (entry.checking)
    return (
      <div className={s.gate}>
        <LoadingRegion label={accountText[locale].checking} />
      </div>
    )
  if (!entry.session)
    return (
      <div className={s.gate}>
        <Suspense fallback={<LoadingRegion label={name} />}>
          <AccountPage />
          {area === 'detail' && !entry.recovery && (
            <ButtonLink
              variant="secondary"
              href={guestTicketPath(locale, pathname.split('/').at(-1)!)}
            >
              {zh ? '使用游客查询码' : 'Use a guest code'}
            </ButtonLink>
          )}
        </Suspense>
      </div>
    )
  const item = ([key, Icon]: (typeof sections)[number]) => (
    <Link
      key={key}
      to={accountPath(locale, key)}
      activeOptions={{ exact: key !== 'tickets', includeSearch: false }}
      aria-current={key === selected ? 'page' : undefined}
      data-selected={key === selected || undefined}
    >
      <Icon size={19} aria-hidden />
      {title(key, locale)}
    </Link>
  )
  return (
    <div className={s.workspace} key={entry.session + contentPreference}>
      <aside className={s.sidebar}>
        <div className={s.brand}>
          <UserCircleIcon size={22} aria-hidden />
          {name}
        </div>
        <ScrollArea className={s.scroll} as="nav" label={name}>
          <div className={s.links}>{sections.slice(0, 5).map(item)}</div>
        </ScrollArea>
        <nav className={s.bottom} aria-label={zh ? '设置与管理' : 'Settings and account'}>
          {sections.slice(5).map(item)}
        </nav>
      </aside>
      <div className={s.mobile}>
        <DropdownMenu
          align="start"
          trigger={
            <Button variant="ghost" size="compact" aria-label={name + ' · ' + title(selected, locale)}>
              <UserCircleIcon size={19} />
              {title(selected, locale)}
              <CaretDownIcon />
            </Button>
          }
        >
          {sections.map(([key, Icon]) => (
            <MenuItem
              key={key}
              icon={<Icon />}
              onClick={() => void navigate({ to: accountPath(locale, key) })}
            >
              {title(key, locale)}
            </MenuItem>
          ))}
        </DropdownMenu>
      </div>
      <Outlet />
    </div>
  )
}
function Reader({ children, area }: { children: ReactNode; area: Area }) {
  const ref = useRef<HTMLDivElement>(null)
  const { locale } = usePreferences()
  const location = useLocation()
  const { entry } = useContext(CurrentAccount)!
  const key = [entry.session, location.state.__TSR_key, location.href].join('|')
  useLayoutEffect(() => {
    const node = ref.current!
    const y = positions.get(key) ?? 0
    positions.set(key, y)
    if (positions.size > 60) positions.delete(positions.keys().next().value!)
    let restoring = y > 0
    function restore() {
      if (restoring && node.querySelector('[aria-busy=true]')) return
      node.scrollTop = y
      if (node.scrollTop >= y - 1) finish()
    }
    function finish() {
      restoring = false
      observer.disconnect()
    }
    const observer = new ResizeObserver(restore)
    if (restoring && node.firstElementChild) observer.observe(node.firstElementChild)
    function save() {
      if (restoring) return
      positions.set(key, node.scrollTop)
    }
    node.addEventListener('scroll', save)
    node.addEventListener('wheel', finish)
    node.addEventListener('touchstart', finish)
    restore()
    return () => {
      observer.disconnect()
      node.removeEventListener('scroll', save)
      node.removeEventListener('wheel', finish)
      node.removeEventListener('touchstart', finish)
    }
  }, [key])
  return (
    <ScrollArea ref={ref} label={title(area, locale)} className={s.scroll}>
      <div
        className={s.body}
        data-narrow={['security', 'preferences'].includes(area) || undefined}
      >
        {children}
      </div>
    </ScrollArea>
  )
}

export function AccountContent({ area, children, action }: { area: Area; children: ReactNode; action?: ReactNode }) {
  const { locale } = usePreferences()
  const location = useLocation()
  const navigate = useNavigate()
  const { entry, self } = useContext(CurrentAccount)!
  // Pending navigation can publish the next URL before the old route unmounts.
  if (sectionFor(location.pathname) !== area) return <LoadingRegion label={title(area, locale)} />
  const zh = locale === 'zh'
  const label = title(area, locale)
  const options = tabs[area]
  const field = area === 'profile' || area === 'preferences' ? 'tab' : 'kind'
  const params = new URLSearchParams(location.searchStr)
  const active = params.get(field) ?? ''
  const back = (location.state as { accountBack?: { uid: number; key: string; href: string } }).accountBack
  const canReturn =
    back?.uid === entry.profile?.uid &&
    back?.key &&
    positions.has([entry.session, back.key, back.href].join('|'))
  const goBack = () => (canReturn ? history.back() : void navigate({ to: accountPath(locale, 'tickets') }))
  const content = <Reader area={area}>{children}</Reader>
  const toolbar = (
    <div className={s.toolbar}>
      {area === 'detail' && (
        <Button variant="ghost" size="compact" onClick={goBack} aria-label={zh ? '返回' : 'Back'}>
          <ArrowLeftIcon size={18} />
        </Button>
      )}
      <h1 className={options ? s.sr : undefined}>{label}</h1>
      {options && (
        <Tabs.List aria-label={label}>
          {options.map(([v, cn, en]) => (
            <Tabs.Tab key={v} value={v}>
              {zh ? cn : en}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      )}
      {action}
      {area === 'preferences' && active === 'messages' && (
        <ButtonLink href={(zh ? '/zh' : '') + '/messages'} size="compact" variant="secondary">
          {zh ? '消息中心' : 'Message Center'}
        </ButtonLink>
      )}
      {area === 'security' && self?.authenticated && (
        <Button
          size="compact"
          variant="secondary"
          onClick={() => window.open(self.identity_account_url, '_blank', 'noopener,noreferrer')}
        >
          {centreText[locale].identity}
          <ArrowUpRightIcon size={16} aria-hidden />
        </Button>
      )}
      {area === 'contributions' && (
        <ButtonLink href={(zh ? '/zh' : '') + '/submit'} size="compact" variant="secondary">
          <PlusIcon />
          {zh ? '提交内容' : 'Submit content'}
        </ButtonLink>
      )}
      {area === 'tickets' && (
        <ButtonLink href={(zh ? '/zh' : '') + '/contribute'} size="compact" variant="secondary">
          {zh ? '投稿与反馈' : 'Submit or report'}
        </ButtonLink>
      )}
    </div>
  )
  if (!options)
    return (
      <section className={s.content}>
        {toolbar}
        {content}
      </section>
    )
  return (
    <Tabs.Root
      className={s.content}
      value={active}
      onValueChange={v => {
        const search: Record<string, unknown> = v ? { [field]: v } : {}
        if (area === 'reviews' && params.has('attitude')) search.attitude = params.get('attitude')
        if (area === 'tickets' && params.has('status')) search.status = params.get('status')
        void navigate({ to: '.', search, state: true, resetScroll: false })
      }}
    >
      {toolbar}
      <Tabs.Panel className={s.panel} value={active}>
        {content}
      </Tabs.Panel>
    </Tabs.Root>
  )
}
