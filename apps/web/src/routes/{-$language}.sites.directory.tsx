import { checkDirectoryRating } from '../catalog/directory-rating'
import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { DirectoryPage } from '../navigation/directory'
import { normalizeCriteria } from '../navigation/data'
import { loadSites, sitesHead, sitesHeaders } from '../navigation/load'
import { SitesFailure } from '../navigation/pages'

export const Route = createFileRoute('/{-$language}/sites/directory')({
  ...publicPage(5),
  loaderDeps: ({ search }) => normalizeCriteria(search),
  loader: ({ params, location, context, deps, abortController }) => {
    checkDirectoryRating(location.pathname, location.searchStr, context.preferences?.initialContent)
    return loadSites('directory', params.language, location.pathname, location.searchStr, deps, abortController.signal)
  },
  head: ({ loaderData }) => sitesHead(loaderData),
  headers: ({ loaderData }) => sitesHeaders(loaderData),
  component: Directory,
})

function Directory() {
  const page = Route.useLoaderData()
  return page.state === 'ready' && 'items' in page.data
    ? <DirectoryPage page={page} data={page.data} />
    : <SitesFailure page={page} />
}
