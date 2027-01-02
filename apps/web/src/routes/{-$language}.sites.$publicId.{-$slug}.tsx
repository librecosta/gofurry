import { publicPage } from '../main/navigation-cache'
import { createFileRoute } from '@tanstack/react-router'
import { detailHead, detailHeaders, loadSiteDetail } from '../catalog/detail'
import { MainNotFound } from '../main/main-site-shell'
import { SiteProfile } from '../catalog/site-profile'

export const Route = createFileRoute('/{-$language}/sites/$publicId/{-$slug}')({
  ...publicPage(15, 60),
  loader: ({ params, location, abortController }) => loadSiteDetail(params, location.pathname, location.searchStr, abortController.signal),
  head: ({ loaderData }) => detailHead(loaderData),
  headers: ({ loaderData }) => detailHeaders(loaderData),
  notFoundComponent: MainNotFound,
  component: () => <SiteProfile data={Route.useLoaderData()} />,
})
