import type { ComponentType } from 'react'
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { publicOrigin } from '../catalog/public-origin.server'
import { About, aboutDescription } from '../information/about'
import { AdvertisingPage, advertisingDescription } from '../information/advertising'
import { Contact, contactDescription } from '../information/contact'
import { InformationLayout } from '../information/layout'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { footerInformationGroups } from '../main/destinations'
import { Prose } from '../main/ui/reading'

const pages = footerInformationGroups.flatMap(({ pages }) => [...pages])
type PublishedPage = {
  Content: ComponentType<{ locale: Locale; region: Region }>
  description: Record<Locale, string>
}
const publishedPages: Partial<Record<(typeof pages)[number]['path'], PublishedPage>> = {
  '/about': { Content: About, description: aboutDescription },
  '/advertising': { Content: AdvertisingPage, description: advertisingDescription },
  '/contact': { Content: Contact, description: contactDescription },
}

const preparing = { en: 'This page is being prepared.', zh: '此页面的内容正在准备中。' }
const readInformationOrigin = createServerFn({ method: 'GET' }).handler(() => publicOrigin())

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
    const origin = publishedPages[page.path]
      ? await readInformationOrigin({ signal: abortController.signal }) : undefined
    return { title: page.label[locale], path: page.path, locale, region, origin }
  },
  headers: ({ loaderData }) => loaderData?.origin ? undefined : { 'X-Robots-Tag': 'noindex' },
  head: ({ loaderData: page }) => {
    const title = page ? `${page.title} · GoFurry` : 'GoFurry'
    const description = page && publishedPages[page.path]?.description
    if (!page?.origin || !description) return { meta: [{ title }, { name: 'robots', content: 'noindex' }] }

    const alternates = (['en', 'zh'] as const).map(locale => ({
      rel: 'alternate', hrefLang: locale, href: new URL(localizedPath(page.path, locale, page.region), page.origin).href,
    }))
    return {
      meta: [{ title }, { name: 'description', content: description[page.locale] }],
      links: [
        { rel: 'canonical', href: new URL(localizedPath(page.path, page.locale, page.region), page.origin).href },
        ...alternates,
      ],
    }
  },
  component: InformationPage,
})

function InformationPage() {
  const { title, locale, region, path } = Route.useLoaderData()
  const Content = publishedPages[path]?.Content
  return <InformationLayout title={title} locale={locale} region={region}>
    {Content ? <Content locale={locale} region={region} /> : <Prose><p>{preparing[locale]}</p></Prose>}
  </InformationLayout>
}
