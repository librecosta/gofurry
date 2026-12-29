import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { CollectionsPage } from '../games/collections'
import { gameHead, gameHeaders, loadGames } from '../games/load'
import { MissingGamePage } from '../games/pages'

export const Route = createFileRoute('/{-$language}/games/collections/')({
  ...publicPage(15, 60),
  loaderDeps: ({ search }) => search,
  loader: ({ params, location, context, abortController }) =>
    loadGames('collections', params, location.pathname, location.searchStr, abortController.signal),
  head: ({ loaderData }) => gameHead(loaderData),
  headers: ({ loaderData }) => gameHeaders(loaderData),
  notFoundComponent: MissingGamePage,
  component: () => <CollectionsPage page={Route.useLoaderData()} />,
})
