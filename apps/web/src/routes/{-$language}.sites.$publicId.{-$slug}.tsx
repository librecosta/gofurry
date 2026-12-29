import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { detailHead, detailHeaders, loadSiteDetail, MissingDetail } from '../catalog/detail'
import { SiteProfile } from '../catalog/site-profile'

export const Route = createFileRoute('/{-$language}/sites/$publicId/{-$slug}')({
  ...publicPage(15, 60),
  loader: ({ params, location, abortController }) => loadSiteDetail(params, location.pathname, location.searchStr, abortController.signal),
  head: ({ loaderData }) => detailHead(loaderData),
  headers: ({ loaderData }) => detailHeaders(loaderData),
  notFoundComponent: MissingDetail,
  component: () => <SiteProfile data={Route.useLoaderData()} />,
})
