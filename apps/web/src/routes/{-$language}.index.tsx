import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { websiteMetadata } from '../catalog/metadata'
import { localizedPath } from '../locale-path'
import { Homepage } from '../home/homepage'
import { readHomepage } from '../home/load'

const description = {
  en: 'Discover furry websites, communities, games and creative tools.',
  zh: '发现兽圈网站、社区、游戏和创作工具。',
}

export const Route = createFileRoute('/{-$language}/')({
  loader: async ({ params, context, location, abortController }) => {
    if (params.language !== undefined && params.language !== 'en' && params.language !== 'zh') throw notFound()
    const { locale } = context.preferences
    const path = localizedPath('/', locale)
    if (location.pathname !== path) throw redirect({ href: path, statusCode: 301 })
    const content = await readHomepage({ data: locale, signal: abortController.signal })
    return { locale, ...content, canonical: new URL(path, content.origin).href }
  },
  headers: () => ({ 'Cache-Control': 'public, max-age=0, must-revalidate' }),
  head: ({ loaderData: page }) => page ? {
    meta: websiteMetadata('GoFurry', description[page.locale], page.canonical),
    links: [
      { rel: 'canonical', href: page.canonical },
      ...(['en', 'zh'] as const).map(locale => ({
        rel: 'alternate', hrefLang: locale, href: new URL(localizedPath('/', locale), page.origin).href,
      })),
    ],
  } : {},
  component: Home,
})

function Home() {
  return <Homepage page={Route.useLoaderData()} />
}
