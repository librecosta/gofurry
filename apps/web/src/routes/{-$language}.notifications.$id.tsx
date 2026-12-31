import { createFileRoute, notFound, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/{-$language}/notifications/$id')({
  loader: ({ params, location }) => {
    if (
      (params.language && params.language !== 'zh' && params.language !== 'en') ||
      !/^[a-f0-9-]{36}$/.test(params.id)
    )
      throw notFound()
    throw redirect({ href: (params.language === 'zh' ? '/zh' : '') + '/messages' + '/' + params.id + location.searchStr, statusCode: 301 })
  },
})
