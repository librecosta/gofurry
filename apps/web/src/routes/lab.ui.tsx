import { excludedHead } from '../catalog/metadata'
import { createFileRoute, lazyRouteComponent, notFound } from '@tanstack/react-router'

export const Route = createFileRoute('/lab/ui')({
  beforeLoad: () => { if (!import.meta.env.DEV) throw notFound() },
  head: () => excludedHead('UI Gallery - GoFurry'),
  component: import.meta.env.DEV ? lazyRouteComponent(() => import('../lab/ui/layout'), 'GalleryLayout') : undefined,
})
