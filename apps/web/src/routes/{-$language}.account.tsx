import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { defaultLocale } from '../locale-path'
import { accountText } from '../account/profile'
import { AccountPage } from '../main/account/page'

export const Route = createFileRoute('/{-$language}/account')({
  loader: ({ params, location }) => {
    const language = params.language
    if (language !== undefined && language !== 'zh' && language !== 'en') throw notFound()
    if (language === defaultLocale()) throw redirect({ href: '/account' + location.searchStr, statusCode: 301 })
    return language ?? defaultLocale()
  },
  headers: () => ({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' }),
  head: ({ loaderData }) => ({ meta: [
    { title: accountText[loaderData ?? 'en'].account + ' · GoFurry' },
    { name: 'robots', content: 'noindex' },
  ] }),
  component: AccountPage,
})
