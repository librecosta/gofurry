import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'
import { mainSections, validateGallerySearch, type GallerySearchInput } from '../lab/ui/sections'

export const Route = createFileRoute('/lab/ui/main')({
  validateSearch: (search: GallerySearchInput) => validateGallerySearch(mainSections, search),
  loaderDeps: ({ search }) => ({ content: search.section === 'editorial' || search.section === 'media' }),
  loader: import.meta.env.DEV ? async ({ deps, abortController }) => {
    if (!deps.content) return
    const { readContentSamples } = await import('../lab/ui/content-samples')
    return readContentSamples({ signal: abortController.signal })
  } : undefined,
  head: () => ({ meta: [{ title: 'Main Site UI Gallery · GoFurry' }] }),
  component: import.meta.env.DEV ? lazyRouteComponent(() => import('../lab/ui/main'), 'MainGallery') : undefined,
})
