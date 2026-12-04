import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'
import { mainSections, validateGallerySearch, type GallerySearchInput } from '../lab/ui/sections'

export const Route = createFileRoute('/lab/ui/main')({
  validateSearch: (search: GallerySearchInput) => validateGallerySearch(mainSections, search),
  head: () => ({ meta: [{ title: 'Main Site UI Gallery · GoFurry' }] }),
  component: import.meta.env.DEV ? lazyRouteComponent(() => import('../lab/ui/main'), 'MainGallery') : undefined,
})
