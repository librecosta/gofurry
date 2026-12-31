import { useLocation, useNavigate, redirect, notFound } from '@tanstack/react-router'
import { accountPath, type AccountSection } from '@gofurry/account/profile'
import type { Locale } from '../../locale-path'

export const labels = {
  overview: ['个人概览', 'Overview'],
  profile: ['个人资料', 'Profile'],
  reviews: ['我的评价', 'My reviews'],
  contributions: ['我的贡献', 'My contributions'],
  tickets: ['我的工单', 'My tickets'],
  preferences: ['偏好设置', 'Preferences'],
  security: ['账号管理', 'Account management'],
  detail: ['工单详情', 'Ticket details'],
} as const
export type Area = AccountSection | 'detail'
export const title = (area: Area, locale: Locale) => labels[area][locale === 'zh' ? 0 : 1]
export function sectionFor(path: string): Area {
  const [, area, id] = path.replace(/^\/(?:zh\/|en\/)?account/, '').split('/')
  return area === 'tickets' && id ? 'detail' : Object.hasOwn(labels, area ?? '') ? (area as Area) : 'overview'
}
export const ticketPattern = /^[0-9a-hjkmnp-tv-z]{16}$/
export function canonical(area: Area, raw: string) {
  const query = new URLSearchParams(raw)
  const result: Record<string, string | number> = {}
  const pick = (key: string, values: string[]) => {
    const v = query.get(key)
    if (v && values.includes(v)) result[key] = v
  }
  if (area === 'profile') pick('tab', ['public'])
  if (area === 'preferences') pick('tab', ['messages'])
  if (area === 'reviews' || area === 'contributions' || area === 'tickets') {
    pick('kind', area === 'tickets' ? ['feedback', 'submission'] : ['site', 'game'])
    if (area === 'reviews') {
      pick('attitude', ['yes', 'no'])
      const id = query.get('review')
      if (id && ticketPattern.test(id)) result.review = id
    }
    if (area === 'tickets')
      pick('status', ['open', 'in_progress', 'waiting', 'done', 'resolved', 'closed', 'cancelled'])
    const page = Number(query.get('page'))
    if (!result.review && Number.isInteger(page) && page > 1 && page <= 100000) result.page = page
  }
  return result
}
export function accountHref(locale: Locale, area: Area, search: string, hash: string, id?: string) {
  const path = accountPath(locale, area === 'detail' ? 'tickets' : area, id)
  if (area === 'overview' && hash === 'privacy') return accountPath(locale, 'profile') + '?tab=public'
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(canonical(area, search))) params.set(key, String(value))
  return (
    path +
    (params.size ? '?' + params : '') +
    (/^(?:review-[0-9a-z]{16}|[a-z][\w-]{0,36})$/i.test(hash) ? '#' + hash : '')
  )
}
export function legacy(area: AccountSection) {
  return ({
    params,
    location,
  }: {
    params: { language?: string }
    location: { searchStr: string; hash: string }
  }) => {
    if (params.language && !['zh', 'en'].includes(params.language)) throw notFound()
    throw redirect({
      href: accountHref(params.language === 'zh' ? 'zh' : 'en', area, location.searchStr, location.hash),
      replace: true,
      statusCode: 301,
    })
  }
}

export function useListLocation(area: 'tickets' | 'reviews' | 'contributions') {
  const query = canonical(area, useLocation().searchStr)
  const navigate = useNavigate()
  const page = Number(query.page ?? 1)
  function change(values: Record<string, string | number | undefined>, replace = false) {
    const search: Record<string, string | number | undefined> = {
      ...query,
      review: undefined,
      page: undefined,
      ...values,
    }
    if (search.page === 1) delete search.page
    void navigate({ to: '.', search, replace, state: true, resetScroll: false })
  }
  return {
    page,
    index: area === 'tickets' ? page : page - 1,
    query,
    change,
    go: (n: number, replace = false) => change({ page: n }, replace),
  }
}

export function useTicketOrigin(uid: number | undefined) {
  const { state, href } = useLocation()
  return { accountBack: { uid, key: state.__TSR_key, href } }
}
