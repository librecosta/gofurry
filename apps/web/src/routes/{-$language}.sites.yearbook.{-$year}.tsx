import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { channelYearbookHead, channelYearbookHeaders, loadChannelYearbook } from '../yearbook/channel-load'
import { ChannelYearbookMissing, ChannelYearbookPending, ChannelYearbookView } from '../yearbook/channel-page'

export const Route = createFileRoute('/{-$language}/sites/yearbook/{-$year}')({
  ...publicPage(30, 60),
  loader: ({ params, location, context, abortController }) =>
    loadChannelYearbook('sites', params, location.pathname, abortController.signal, location.searchStr),
  head: ({ loaderData }) => channelYearbookHead(loaderData),
  headers: ({ loaderData }) => channelYearbookHeaders(loaderData),
  notFoundComponent: ChannelYearbookMissing,
  pendingComponent: ChannelYearbookPending,
  component: () => <ChannelYearbookView page={Route.useLoaderData()} />,
})
