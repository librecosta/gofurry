import { checkDirectoryRating } from '../catalog/directory-rating'
import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { gameHead, gameHeaders, loadGames } from '../games/load'
import { GamesDirectory } from '../games/directory'
import { GameChannelPage, MissingGamePage } from '../games/pages'

export const Route = createFileRoute('/{-$language}/games/directory')({
  ...publicPage(5),
  loaderDeps: ({ search }) => search,
  loader: ({ params, location, context, abortController }) => {
    checkDirectoryRating(location.pathname, location.searchStr, context.preferences?.initialContent)
    return loadGames('directory', params, location.pathname, location.searchStr, abortController.signal)
  },
  head: ({ loaderData }) => gameHead(loaderData),
  headers: ({ loaderData }) => gameHeaders(loaderData),
  notFoundComponent: MissingGamePage,
  component: () => {
    const page = Route.useLoaderData()
    return <GameChannelPage page={page}>
      {page.state === 'ready' && 'taxonomy' in page.data && <GamesDirectory page={page} data={page.data} />}
    </GameChannelPage>
  },
})
