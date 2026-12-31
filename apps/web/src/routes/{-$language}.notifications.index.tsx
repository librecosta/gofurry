import { createFileRoute, notFound, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/{-$language}/notifications/')({
  loader: ({ params, location }) => {
    if (params.language && params.language !== 'zh' && params.language !== 'en') throw notFound()
    throw redirect({ href: (params.language === 'zh' ? '/zh' : '') + '/messages' + location.searchStr, statusCode: 301 })
  },
})
