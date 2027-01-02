import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { loadYearbook, yearbookHead, yearbookHeaders } from '../yearbook/load'
import { MissingYearbook, YearbookView } from '../yearbook/page'

export const Route = createFileRoute('/{-$language}/sites/$publicId/$slug/yearbook/$year')({
  ...publicPage(30, 60),
  loader: ({ params, location, abortController }) => loadYearbook(params, location.pathname, location.searchStr, abortController.signal),
  head: ({ loaderData }) => yearbookHead(loaderData),
  headers: ({ loaderData }) => yearbookHeaders(loaderData),
  notFoundComponent: MissingYearbook,
  component: () => <YearbookView data={Route.useLoaderData()} />,
})
