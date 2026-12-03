import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'

export const Route = createFileRoute('/lab/ui/main')({
  head: () => ({ meta: [{ title: 'Main Site UI Gallery · GoFurry' }] }),
  component: import.meta.env.DEV ? lazyRouteComponent(() => import('../lab/ui/layout'), 'MainGallery') : undefined,
})
