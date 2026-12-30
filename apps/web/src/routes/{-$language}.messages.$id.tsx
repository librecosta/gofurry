import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { MessageCenter } from '../main/messages/center'

export const Route = createFileRoute('/{-$language}/messages/$id')({
  loader: ({ params, location }) => {
    if (
      (params.language && params.language !== 'zh' && params.language !== 'en') ||
      !/^[a-f0-9-]{36}$/.test(params.id)
    )
      throw notFound()
    if (params.language === 'en')
      throw redirect({ href: '/messages' + '/' + params.id + location.searchStr, statusCode: 301 })
    return params.language === 'zh' ? '消息中心' : 'Message Center'
  },
  headers: () => ({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' }),
  head: ({ loaderData }) => excludedHead(pageTitle(loaderData ?? 'Messages')),
  component: () => <MessageCenter id={Route.useParams().id} />,
})
