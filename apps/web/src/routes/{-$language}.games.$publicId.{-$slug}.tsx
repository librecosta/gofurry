import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { MainNotFound } from '../main/main-site-shell'
import { loadGameProfile, profileHead, profileHeaders } from '../games/profile-load'
import { GameProfileView } from '../games/profile'

export const Route = createFileRoute('/{-$language}/games/$publicId/{-$slug}')({
  ...publicPage(10, 60),
  loaderDeps: ({ search }) => ({ article: 'article' in search ? search.article : undefined }),
  loader: ({ params, location, context, abortController }) =>
    loadGameProfile(params, location.pathname, abortController.signal, location.searchStr),
  head: ({ loaderData }) => profileHead(loaderData),
  headers: ({ loaderData }) => profileHeaders(loaderData),
  notFoundComponent: MainNotFound,
  component: () => {
    const page = Route.useLoaderData()
    return <GameProfileView key={page.id + '/' + page.locale} page={page} />
  },
})
