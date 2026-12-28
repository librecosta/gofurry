import { createRouter } from '@tanstack/react-router'
import { RouteFailure } from './page-error'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  return createRouter({
    routeTree,
    // Shared photos use in-page history and restore the grid after it has been measured.
    scrollRestoration: ({ location }) => !location.pathname.startsWith('/s/'),
    defaultErrorComponent: import.meta.env.PROD ? RouteFailure : undefined,
    disableGlobalCatchBoundary: import.meta.env.PROD,
  })
}

declare module '@tanstack/react-router' {
  interface Register { router: ReturnType<typeof getRouter> }
}
