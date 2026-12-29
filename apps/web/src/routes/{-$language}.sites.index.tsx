import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { SitesFailure } from '../navigation/pages'
import { SitesOverview } from '../navigation/overview'
import { loadSites, sitesHead, sitesHeaders } from '../navigation/load'

export const Route = createFileRoute('/{-$language}/sites/')({
  ...publicPage(10),
  loader: ({ params, location, context, abortController }) =>
    loadSites('home', params.language, location.pathname, location.searchStr, undefined, abortController.signal),
  head: ({ loaderData }) => sitesHead(loaderData),
  headers: ({ loaderData }) => sitesHeaders(loaderData),
  component: Sites,
})

function Sites() {
  const page = Route.useLoaderData()
  return page.state === 'ready' && 'featured' in page.data
    ? <SitesOverview page={page} home={page.data} />
    : <SitesFailure page={page} />
}
