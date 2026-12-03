import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'

export const Route = createFileRoute('/lab/ui/start')({
  head: () => ({ meta: [{ title: 'Start UI Gallery · GoFurry' }] }),
  component: import.meta.env.DEV ? lazyRouteComponent(() => import('../lab/ui/start'), 'StartGallery') : undefined,
})
