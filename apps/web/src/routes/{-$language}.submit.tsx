import { excludedHead, pageTitle } from '../catalog/metadata'
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { Submit } from '../main/community/submit'
export const Route = createFileRoute('/{-$language}/submit')({
  beforeLoad: ({ params, location }) => {
    if (params.language !== undefined && params.language !== 'zh' && params.language !== 'en')
      throw notFound()
    if (params.language === 'en')
      throw redirect({ href: location.pathname.slice(3) + location.searchStr, statusCode: 301 })
  },
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  head: () => excludedHead(pageTitle('Submit content')),
  component: () => <Submit />,
})
