import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'

export const Route = createFileRoute('/lab/ui/')({
  component: import.meta.env.DEV ? lazyRouteComponent(() => import('../lab/ui/layout'), 'GalleryIndex') : undefined,
})
