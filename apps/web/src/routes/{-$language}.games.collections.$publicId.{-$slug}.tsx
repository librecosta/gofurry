import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { gameHead, gameHeaders, loadGames } from '../games/load'
import { CollectionDetailPage, CollectionDetailPending } from '../games/collection-detail'
import { MissingGamePage } from '../games/pages'

export const Route = createFileRoute('/{-$language}/games/collections/$publicId/{-$slug}')({
  ...publicPage(15, 60),
  loaderDeps: ({ search }) => search,
  loader: ({ params, location, context, abortController }) =>
    loadGames('members', params, location.pathname, location.searchStr, abortController.signal),
  head: ({ loaderData }) => gameHead(loaderData),
  headers: ({ loaderData }) => gameHeaders(loaderData),
  notFoundComponent: MissingGamePage,
  pendingComponent: CollectionDetailPending,
  component: () => <CollectionDetailPage page={Route.useLoaderData()} />,
})
