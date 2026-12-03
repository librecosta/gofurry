import { createFileRoute, lazyRouteComponent, notFound } from '@tanstack/react-router'

export const Route = createFileRoute('/lab/ui')({
  beforeLoad: () => { if (!import.meta.env.DEV) throw notFound() },
  head: () => ({ meta: [{ title: 'UI Gallery · GoFurry' }, { name: 'robots', content: 'noindex' }] }),
  component: import.meta.env.DEV ? lazyRouteComponent(() => import('../lab/ui/layout'), 'GalleryLayout') : undefined,
})
