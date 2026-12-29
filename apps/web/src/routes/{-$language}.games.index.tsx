import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { gameHead, gameHeaders, loadGames } from '../games/load'
import { GameOverview } from '../games/overview'
import { GameChannelPage, MissingGamePage } from '../games/pages'

export const Route = createFileRoute('/{-$language}/games/')({
  ...publicPage(5),
  loaderDeps: ({ search }) => search,
  loader: ({ params, location, context, abortController }) =>
    loadGames('home', params, location.pathname, location.searchStr, abortController.signal),
  head: ({ loaderData }) => gameHead(loaderData),
  headers: ({ loaderData }) => gameHeaders(loaderData),
  notFoundComponent: MissingGamePage,
  component: () => {
    const page = Route.useLoaderData()
    return <GameChannelPage page={page}>
      {page.state === 'ready' && 'trending' in page.data && <GameOverview key={page.locale + page.contentMode} page={page} home={page.data} />}
    </GameChannelPage>
  },
})
