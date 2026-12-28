import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { NotificationCenter } from '../main/inbox'

export const Route = createFileRoute('/{-$language}/notifications/$id')({
  loader: ({ params }) => {
    if (
      (params.language && params.language !== 'zh' && params.language !== 'en') ||
      !/^[a-f0-9-]{36}$/.test(params.id)
    )
      throw notFound()
    if (params.language === 'en')
      throw redirect({ href: '/notifications' + '/' + params.id, statusCode: 301 })
    return params.language === 'zh' ? '通知中心' : 'Notification center'
  },
  headers: () => ({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' }),
  head: ({ loaderData }) => excludedHead(pageTitle(loaderData ?? 'Notifications')),
  component: () => <NotificationCenter id={Route.useParams().id} />,
})
