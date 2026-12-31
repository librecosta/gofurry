import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { AccountShell } from '../main/account/shell'
import { accountHref, sectionFor, ticketPattern } from '../main/account/location'

export const Route = createFileRoute('/{-$language}/account')({
  beforeLoad: ({ params, location }) => {
    const lang = params.language
    if (lang && lang !== 'zh' && lang !== 'en') throw notFound()
    const area = sectionFor(location.pathname)
    const id = area === 'detail' ? location.pathname.split('/').at(-1) : undefined
    if (area === 'detail' && !ticketPattern.test(id ?? '')) throw notFound()
    const href = accountHref(lang === 'zh' ? 'zh' : 'en', area, location.searchStr, location.hash, id)
    if (href !== location.pathname + location.searchStr + (location.hash ? '#' + location.hash : ''))
      throw redirect({ href, replace: true })
  },
  headers: () => ({
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex',
    'Referrer-Policy': 'no-referrer',
  }),
  component: AccountShell,
})
