import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { Support } from '../main/support'

export const Route = createFileRoute('/{-$language}/support/tickets/$id')({
  loader: ({ params,location }) => {
    if (params.language && params.language !== 'zh' && params.language !== 'en') throw notFound()
    if (!/^[0-9a-hjkmnp-tv-z]{16}$/.test(params.id)) throw notFound()
    if (params.language === 'en') throw redirect({ href: '/support/tickets/' + params.id + location.searchStr, statusCode: 301 })
    return params.language === 'zh' ? '我的工单' : 'My tickets'
  },
  headers: () => ({
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex',
    'Referrer-Policy': 'no-referrer',
  }),
  head: ({ loaderData }) => excludedHead(pageTitle(loaderData ?? 'Support')),
  component: () => <Support mode="detail" id={Route.useParams().id} />,
})
