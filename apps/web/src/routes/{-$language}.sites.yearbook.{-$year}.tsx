import { createFileRoute } from '@tanstack/react-router'
import { channelYearbookHead, channelYearbookHeaders, loadChannelYearbook } from '../yearbook/channel-load'
import { ChannelYearbookMissing, ChannelYearbookPending, ChannelYearbookView } from '../yearbook/channel-page'

export const Route = createFileRoute('/{-$language}/sites/yearbook/{-$year}')({
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params, location, context, abortController }) =>
      loadChannelYearbook('sites', params, location.pathname, context.preferences.region, abortController.signal),
  },
  head: ({ loaderData }) => channelYearbookHead(loaderData),
  headers: ({ loaderData }) => channelYearbookHeaders(loaderData),
  notFoundComponent: ChannelYearbookMissing,
  pendingComponent: ChannelYearbookPending,
  component: () => <ChannelYearbookView page={Route.useLoaderData()} />,
})
