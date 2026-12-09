import { createFileRoute } from '@tanstack/react-router'
import { CollectionsPage } from '../games/collections'
import { gameHead, gameHeaders, loadGames } from '../games/load'
import { MissingGamePage } from '../games/pages'

export const Route = createFileRoute('/{-$language}/games/collections/')({
  loaderDeps: ({ search }) => search,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params, location, context, abortController }) =>
      loadGames('collections', params, location.pathname, location.searchStr, context.preferences.region, abortController.signal),
  },
  head: ({ loaderData }) => gameHead(loaderData),
  headers: ({ loaderData }) => gameHeaders(loaderData),
  notFoundComponent: MissingGamePage,
  component: () => <CollectionsPage page={Route.useLoaderData()} />,
})
