import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { errorHead, pageTitle, websiteMetadata } from '../catalog/metadata'
import { defaultLocale } from '../locale-path'
import { publicPage } from '../main/navigation-cache'
import { chartQuery, chartSize, rankingPath, readChart } from '../games/ranking-data'
import { RankingsPage } from '../games/steam-rankings'
import { MissingGamePage } from '../games/pages'

export const Route = createFileRoute('/{-$language}/games/rankings')({
  ...publicPage(0),
  loaderDeps: ({ search }) => chartQuery(search),
  loader: async ({ params, deps, location, abortController }) => {
    const locale = params.language ?? defaultLocale()
    if (locale !== 'zh' && locale !== 'en') throw notFound()
    const path = rankingPath(locale)
    if (location.pathname !== path) throw redirect({ href: path + location.searchStr, statusCode: 301 })
    const result = await readChart({ data: { locale, ...deps }, signal: abortController.signal })
    if (result.chart && deps.page > 1 && !result.chart.items.length) {
      const last = Math.max(1, Math.ceil(result.chart.total / chartSize))
      throw redirect({ to: path, search: { view: deps.view, page: last, q: deps.q || undefined }, replace: true })
    }
    return result
  },
  head: ({ loaderData: data }) => {
    if (!data) return {}
    if (!data.chart) return errorHead(data.locale, 'unavailable')
    const zh = data.locale === 'zh'
    return websiteMetadata({ locale: data.locale, title: pageTitle(zh ? '游戏排行' : 'Game Rankings'),
      url: new URL(rankingPath(data.locale), data.origin).href, collection: true, filtered: !!data.q || data.page !== 1,
      description: zh ? '按玩家观测、折扣和发行时间查看已收录游戏的排行。' : 'Browse catalog games by observed players, discounts, release date and player growth.',
      keywords: zh ? ['游戏排行'] : ['game rankings'] })
  },
  headers: () => ({ 'Cache-Control': 'private, no-store', Vary: 'Cookie' }),
  notFoundComponent: MissingGamePage,
  component: () => {
    const data = Route.useLoaderData()
    return <RankingsPage key={data.locale + data.view + data.q} {...data} />
  },
})
