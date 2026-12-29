import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { Support } from '../main/support'

export const Route = createFileRoute('/{-$language}/support/tickets/')({
  loader: ({ params }) => {
    if (params.language && params.language !== 'zh' && params.language !== 'en') throw notFound()

    if (params.language === 'en') throw redirect({ href: '/support/tickets', statusCode: 301 })
    return params.language === 'zh' ? '我的工单' : 'My tickets'
  },
  headers: () => ({
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex',
    'Referrer-Policy': 'no-referrer',
  }),
  head: ({ loaderData }) => excludedHead(pageTitle(loaderData ?? 'Support')),
  component: () => <Support mode="list" />,
})
