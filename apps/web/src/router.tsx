import { installNavigationCache, type NavigationContext } from './main/navigation-cache'
import { createRouter } from '@tanstack/react-router'
import { RouteFailure } from './page-error'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const navigation: NavigationContext = {}
  const router = createRouter({
    context: { navigation },
    routeTree,
    // Shared photos use in-page history and restore the grid after it has been measured.
    scrollRestoration: ({ location }) => !location.pathname.startsWith('/s/'),
    defaultErrorComponent: import.meta.env.PROD ? RouteFailure : undefined,
    disableGlobalCatchBoundary: import.meta.env.PROD,
  })
  if (typeof window !== 'undefined') installNavigationCache(router, navigation)
  return router
}

declare module '@tanstack/react-router' {
  interface Register { router: ReturnType<typeof getRouter> }
}
