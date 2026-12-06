import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { localizedPath } from '../locale-path'
import { Homepage } from '../home/homepage'
import { readHomepage } from '../home/load'

const description = {
  en: 'Discover furry websites, communities, games and creative tools.',
  zh: '发现兽圈网站、社区、游戏和创作工具。',
}

export const Route = createFileRoute('/{-$language}/')({
  validateSearch: (search: Record<string, unknown>): { ad?: 'none' } => ({
    ad: import.meta.env.DEV && search.ad === 'none' ? 'none' : undefined,
  }),
  loader: async ({ params, context, location, abortController }) => {
    if (params.language !== undefined && params.language !== 'en' && params.language !== 'zh') throw notFound()
    const { locale, region } = context.preferences
    const path = localizedPath('/', locale, region)
    if (location.pathname.replace(/\/$/, '') !== path.replace(/\/$/, '')) throw redirect({ href: path, statusCode: 301 })
    const content = await readHomepage({ data: locale, signal: abortController.signal })
    return { locale, region, ...content }
  },
  headers: () => ({ 'Cache-Control': 'public, max-age=0, must-revalidate' }),
  head: ({ loaderData: page }) => page ? {
    meta: [{ title: 'GoFurry' }, { name: 'description', content: description[page.locale] }],
    links: [
      { rel: 'canonical', href: new URL(localizedPath('/', page.locale, page.region), page.origin).href },
      ...(['en', 'zh'] as const).map(locale => ({
        rel: 'alternate', hrefLang: locale, href: new URL(localizedPath('/', locale, page.region), page.origin).href,
      })),
    ],
  } : {},
  component: Home,
})

function Home() {
  const page = Route.useLoaderData()
  const { ad } = Route.useSearch()
  return <Homepage page={page} showPreviewAd={ad !== 'none'} />
}
