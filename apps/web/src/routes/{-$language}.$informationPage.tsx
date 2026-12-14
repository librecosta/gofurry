import { withCampaign } from '../catalog/campaign'
import type { ComponentType } from 'react'
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { websiteMetadata } from '../catalog/metadata'
import { isLoopbackHostname, pageContext } from '../catalog/public-origin.server'
import { About, aboutDescription } from '../information/about'
import { AdvertisingPage, advertisingDescription } from '../information/advertising'
import { Contact, contactDescription } from '../information/contact'
import { InformationLayout } from '../information/layout'
import { Legal } from '../information/legal'
import { Privacy } from '../information/privacy'
import { Terms } from '../information/terms'
import { localizedPath, type Locale } from '../locale-path'
import { footerInformationGroups } from '../main/destinations'
import { Prose } from '../main/ui/reading'

const pages = footerInformationGroups.flatMap(group => group.pages.map(page => ({ ...page, indexable: group.indexable })))
type InformationDocument = {
  Content: ComponentType<{ locale: Locale }>
  metadata?: (locale: Locale) => { title: string; description: string; keywords: string[] }
}
const documents: Record<(typeof pages)[number]['path'], InformationDocument> = {
  '/about': { Content: About, metadata: locale => ({
    title: locale === 'zh' ? '关于 GoFurry' : 'About GoFurry', description: aboutDescription[locale], keywords: ['GoFurry', 'LibreCosta'],
  }) },
  '/advertising': { Content: AdvertisingPage, metadata: locale => ({
    title: locale === 'zh' ? '广告与赞助合作 · GoFurry' : 'Advertising and Sponsorships · GoFurry',
    description: advertisingDescription[locale],
    keywords: locale === 'zh' ? ['GoFurry', '广告合作', '赞助'] : ['GoFurry', 'advertising', 'sponsorships'],
  }) },
  '/contact': { Content: Contact, metadata: locale => ({
    title: locale === 'zh' ? '联系 GoFurry' : 'Contact GoFurry', description: contactDescription[locale],
    keywords: ['GoFurry', locale === 'zh' ? '官方联系' : 'contact'],
  }) },
  '/terms': { Content: Terms },
  '/privacy': { Content: Privacy },
  '/legal': { Content: Legal },
}

const pendingReview = { en: 'Pending formal legal review.', zh: '待正式法律审阅。' }
const readInformationOrigin = createServerFn({ method: 'GET' }).handler(() => {
  const context = pageContext()
  return { ...context, loopback: isLoopbackHostname(new URL(context.origin).hostname) }
})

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

    const { locale } = context.preferences
    const path = localizedPath(page.path, locale)
    if (location.pathname !== path) throw redirect({ href: withCampaign(path, location.searchStr), statusCode: 301 })
    const { origin, mode, loopback } = await readInformationOrigin({ signal: abortController.signal })
    return { title: page.label[locale], path: page.path, locale, origin, mode, indexable: page.indexable, visible: page.indexable || loopback }
  },
  headers: ({ loaderData }) => loaderData?.indexable ? undefined : { 'X-Robots-Tag': 'noindex' },
  head: ({ loaderData: page }) => {
    if (!page) return {}
    const { path, locale, mode, origin } = page
    const metadata = documents[path].metadata?.(locale)
    if (!page.indexable || !metadata) return { meta: [{ title: page.title + ' · GoFurry' }, { name: 'robots', content: 'noindex' }] }
    return websiteMetadata({ ...metadata, locale, mode, url: new URL(localizedPath(path, locale), origin).href })
  },
  component: InformationPage,
})

function InformationPage() {
  const { title, locale, path, visible } = Route.useLoaderData()
  const { Content } = documents[path]
  return <InformationLayout title={title} locale={locale}>
    {visible ? <Content locale={locale} /> : <Prose><p>{pendingReview[locale]}</p></Prose>}
  </InformationLayout>
}
