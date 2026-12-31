import { createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { anonymousProfile } from '../main/community.server'
import { publicOrigin } from '../catalog/public-origin.server'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { PersonalPage } from '../main/profile/public-page'
const initialProfile = createServerOnlyFn(async (uid: number, locale: string) => {
  const origin = publicOrigin()
  const profile = await anonymousProfile(getRequest(), uid, locale, origin)
  return { origin, profile }
})

export const Route = createFileRoute('/{-$language}/users/$uid')({
  beforeLoad: ({ params, location }) => {
    if (params.language !== undefined && params.language !== 'zh' && params.language !== 'en')
      throw notFound()
    if (params.language === 'en')
      throw redirect({ href: location.pathname.slice(3) + location.searchStr, statusCode: 301 })
    if (!/^[1-9][0-9]{0,8}$/.test(params.uid)) throw notFound()
  },
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  gcTime: 0,
  loader: ({ params }) =>
    import.meta.env.SSR ? initialProfile(Number(params.uid), params.language === 'zh' ? 'zh' : 'en') : null,
  head: ({ params, loaderData, match }) => {
    const zh = params.language === 'zh'
    const profile = loaderData?.profile
    const index =
      profile &&
      !profile.banned &&
      !Object.keys(match.search).length &&
      ((profile.reviews ?? 0) > 0 || (profile.contributions ?? 0) > 0)
    const path = (zh ? '/zh' : '') + '/users/' + params.uid
    const title = pageTitle(zh ? '个人主页' : 'Profile')
    return {
      ...(index ? { meta: [{ title }] } : excludedHead(title)),
      links: [
        {
          rel: 'canonical',
          href: (loaderData?.origin ?? (typeof window === 'undefined' ? '' : window.location.origin)) + path,
        },
      ],
    }
  },
  component: () => (
    <PersonalPage uid={Number(Route.useParams().uid)} initial={Route.useLoaderData()?.profile} />
  ),
})
