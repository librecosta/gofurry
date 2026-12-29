import { lazy } from 'react'
import { createFileRoute, ErrorComponent } from '@tanstack/react-router'
import { mainSections, validateGallerySearch, type GallerySearchInput } from '../lab/ui/sections'

export const Route = createFileRoute('/lab/ui/main')({
  validateSearch: (search: GallerySearchInput) => {
    const { section } = validateGallerySearch(mainSections, search)
    const navigationPreview = section === 'feedback' && typeof search.navigationPreview === 'number' && Number.isSafeInteger(search.navigationPreview)
      ? search.navigationPreview : undefined
    const sample = section === 'account' && (search.sample === 'long' || search.sample === 'custom' || search.sample === 'guest') ? search.sample : undefined
    const compare = import.meta.env.DEV && section === 'theme-surface'
    const lang = (section === 'account' || compare) && search.lang === 'en' ? 'en' as const : undefined
    const scheme = compare ? (['a', 'b', 'c', 'd'] as const).find(id => id === search.scheme) : undefined
    const mode = compare ? (['dark', 'system'] as const).find(id => id === search.mode) : undefined
    const edge = compare ? (['line', 'shadow'] as const).find(id => id === search.edge) : undefined
    const width = compare ? (['split', 'phone'] as const).find(id => id === search.width) : undefined
    return { section, navigationPreview, sample, lang, scheme, mode, edge, width }
  },
  loaderDeps: ({ search }) => ({
    content: search.section === 'editorial' || search.section === 'media' || search.section === 'game-profile',
    profile: search.section === 'editorial' || search.section === 'game-profile',
    navigationPreview: search.navigationPreview,
  }),
  loader: import.meta.env.DEV ? async ({ deps, abortController, preload }) => {
    if (deps.navigationPreview && !preload && typeof window !== 'undefined') await waitForPreview(abortController.signal)
    if (!deps.content) return
    const { readContentSamples } = await import('../lab/ui/content-samples')
    return readContentSamples({ data: deps.profile, signal: abortController.signal })
  } : undefined,
  head: () => ({ meta: [{ title: 'Main Site UI Gallery - GoFurry' }] }),
  component: import.meta.env.DEV ? lazy(async () => ({ default: (await import('../lab/ui/main')).MainGallery })) : undefined,
  errorComponent: import.meta.env.DEV ? ErrorComponent : undefined,
})

function waitForPreview(signal: AbortSignal) {
  return new Promise<void>(resolve => {
    if (signal.aborted) { resolve(); return }
    const finish = () => {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = window.setTimeout(finish, 1200)
    signal.addEventListener('abort', finish, { once: true })
  })
}
