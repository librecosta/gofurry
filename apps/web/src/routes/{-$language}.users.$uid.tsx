import { excludedHead, pageTitle } from '../catalog/metadata'
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { PersonalPage } from '../main/profile/public-page'
export const Route = createFileRoute('/{-$language}/users/$uid')({
  beforeLoad: ({ params, location }) => {
    if (params.language !== undefined && params.language !== 'zh' && params.language !== 'en')
      throw notFound()
    if (params.language === 'en')
      throw redirect({ href: location.pathname.slice(3) + location.searchStr, statusCode: 301 })
    if (!/^[1-9][0-9]{0,8}$/.test(params.uid)) throw notFound()
  },
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  head: ({params}) => excludedHead(pageTitle(params.language==='zh'?'个人主页':'Profile')),
  component: () => <PersonalPage uid={Number(Route.useParams().uid)} />,
})
