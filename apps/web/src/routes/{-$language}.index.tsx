import { publicPage } from '../main/navigation-cache'
import { withCampaign } from '../catalog/campaign'
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { websiteMetadata } from '../catalog/metadata'
import { localizedPath } from '../locale-path'
import { Homepage } from '../home/homepage'
import { homeTitle, readHomepage } from '../home/load'

const description = {
  en: 'Explore furry websites, communities, games and creative resources. Follow game updates, discover market trends and explore the history of the furry world.',
  zh: '发现全球兽人（Furry）网站、社区、游戏与创作资源，了解游戏公告、价格变化及网站运行动态，探索并记录不断发展的兽人文化。',
}

export const Route = createFileRoute('/{-$language}/')({
  ...publicPage(5),
  loader: async ({ params, context, location, abortController }) => {
    if (params.language !== undefined && params.language !== 'en' && params.language !== 'zh') throw notFound()
    const { locale } = context.preferences
    const path = localizedPath('/', locale)
    if (location.pathname !== path) throw redirect({ href: withCampaign(path, location.searchStr), statusCode: 301 })
    const content = await readHomepage({ data: locale, signal: abortController.signal })
    return { locale, ...content, canonical: new URL(path, content.origin).href }
  },
  headers: () => ({ 'Cache-Control': 'public, max-age=0, must-revalidate' }),
  head: ({ loaderData: page }) => page ? websiteMetadata({
    locale: page.locale, url: page.canonical, title: homeTitle[page.locale], description: description[page.locale],
    keywords: page.locale === 'zh'
      ? ['GoFurry', '兽人', '兽人控', '福瑞', '兽圈', '兽游', '兽人导航', '兽人社区', '创作资源']
      : ['GoFurry', 'furry', 'furries', 'furry websites', 'furry navigation', 'furry community', 'furry games', 'anthro', 'kemono', 'furry resources'],
  }) : {},
  component: Home,
})

function Home() {
  return <Homepage page={Route.useLoaderData()} />
}
