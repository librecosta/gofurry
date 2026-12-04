import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'
import { startSections, validateGallerySearch, type GallerySearchInput } from '../lab/ui/sections'

export const Route = createFileRoute('/lab/ui/start')({
  validateSearch: (search: GallerySearchInput) => validateGallerySearch(startSections, search),
  head: () => ({ meta: [{ title: 'Start UI Gallery · GoFurry' }] }),
  component: import.meta.env.DEV ? lazyRouteComponent(() => import('../lab/ui/start'), 'StartGallery') : undefined,
})
