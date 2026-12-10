import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { publicOrigin } from '../catalog/public-origin.server'
import { About, aboutDescription } from '../information/about'
import { InformationLayout } from '../information/layout'
import { localizedPath } from '../locale-path'
import { footerInformationGroups } from '../main/destinations'
import { Prose } from '../main/ui/reading'

const pages = footerInformationGroups.flatMap(({ pages }) => [...pages])
const preparing = { en: 'This page is being prepared.', zh: '此页面的内容正在准备中。' }
const readAboutOrigin = createServerFn({ method: 'GET' }).handler(() => publicOrigin())

function findPage(slug: string) {
  return pages.find(page => page.path === '/' + slug)
}

export const Route = createFileRoute('/{-$language}/$informationPage')({
  params: {
    parse: params => {
      const { language, informationPage } = params
      return (language === undefined || language === 'en' || language === 'zh') && findPage(informationPage) ? params : false
    },
  },
  loader: async ({ params, context, location, abortController }) => {
    const page = findPage(params.informationPage)
    if (!page) throw notFound()

    const { locale, region } = context.preferences
    const path = localizedPath(page.path, locale, region)
    if (location.pathname !== path) throw redirect({ href: path, statusCode: 301 })
    const origin = page.path === '/about' ? await readAboutOrigin({ signal: abortController.signal }) : undefined
    return { title: page.label[locale], locale, region, origin }
  },
  headers: ({ loaderData }) => loaderData?.origin ? undefined : { 'X-Robots-Tag': 'noindex' },
  head: ({ loaderData: page }) => {
    const title = page ? `${page.title} · GoFurry` : 'GoFurry'
    if (!page?.origin) return { meta: [{ title }, { name: 'robots', content: 'noindex' }] }

    const alternates = (['en', 'zh'] as const).map(locale => ({
      rel: 'alternate', hrefLang: locale, href: new URL(localizedPath('/about', locale, page.region), page.origin).href,
    }))
    return {
      meta: [{ title }, { name: 'description', content: aboutDescription[page.locale] }],
      links: [
        { rel: 'canonical', href: new URL(localizedPath('/about', page.locale, page.region), page.origin).href },
        ...alternates,
      ],
    }
  },
  component: InformationPage,
})

function InformationPage() {
  const { title, locale, region, origin } = Route.useLoaderData()
  return <InformationLayout title={title} locale={locale} region={region}>
    {origin ? <About locale={locale} region={region} /> : <Prose><p>{preparing[locale]}</p></Prose>}
  </InformationLayout>
}
