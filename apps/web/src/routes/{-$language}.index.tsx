import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { publicOrigin } from '../catalog/public-origin.server'
import { localizedPath } from '../locale-path'
import { InternalLink } from '../main/ui/actions'
import styles from '../main/main-site-shell.module.scss'

const readOrigin = createServerFn({ method: 'GET' }).handler(() => publicOrigin())
const copy = {
  en: { intro: 'Explore the Furry World.', sites: 'Explore websites', games: 'Explore games' },
  zh: { intro: '探索兽圈世界。', sites: '浏览网站', games: '浏览游戏' },
}

export const Route = createFileRoute('/{-$language}/')({
  loader: async ({ params, context, location }) => {
    if (params.language !== undefined && params.language !== 'en' && params.language !== 'zh') throw notFound()
    const { locale, region } = context.preferences
    const path = localizedPath('/', locale, region)
    if (location.pathname.replace(/\/$/, '') !== path.replace(/\/$/, '')) throw redirect({ href: path, statusCode: 301 })
    return { locale, region, origin: await readOrigin() }
  },
  headers: () => ({ 'Cache-Control': 'public, max-age=0, must-revalidate' }),
  head: ({ loaderData: page }) => page ? {
    meta: [{ title: 'GoFurry' }, { name: 'description', content: copy[page.locale].intro }],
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
  const { locale, region } = Route.useLoaderData()
  const text = copy[locale]
  return <section className={styles.home}>
    <h1>GoFurry</h1>
    <p>{text.intro}</p>
    <div className={styles.homeLinks}>
      <InternalLink variant="section" to={localizedPath('/sites', locale, region)}>{text.sites}</InternalLink>
      <InternalLink variant="section" to={localizedPath('/games', locale, region)}>{text.games}</InternalLink>
    </div>
  </section>
}
