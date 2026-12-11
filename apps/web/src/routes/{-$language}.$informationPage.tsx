import type { ComponentType } from 'react'
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { websiteMetadata } from '../catalog/metadata'
import { isLoopbackHostname, publicOrigin } from '../catalog/public-origin.server'
import { About, aboutDescription } from '../information/about'
import { AdvertisingPage, advertisingDescription } from '../information/advertising'
import { Contact, contactDescription } from '../information/contact'
import { InformationLayout } from '../information/layout'
import { Legal, legalDescription } from '../information/legal'
import { Privacy, privacyDescription } from '../information/privacy'
import { Terms, termsDescription } from '../information/terms'
import { localizedPath, type Locale } from '../locale-path'
import { footerInformationGroups } from '../main/destinations'
import { Prose } from '../main/ui/reading'

const pages = footerInformationGroups.flatMap(group => group.pages.map(page => ({ ...page, indexable: group.indexable })))
type InformationDocument = {
  Content: ComponentType<{ locale: Locale }>
  description: Record<Locale, string>
}
const documents: Record<(typeof pages)[number]['path'], InformationDocument> = {
  '/about': { Content: About, description: aboutDescription },
  '/advertising': { Content: AdvertisingPage, description: advertisingDescription },
  '/contact': { Content: Contact, description: contactDescription },
  '/terms': { Content: Terms, description: termsDescription },
  '/privacy': { Content: Privacy, description: privacyDescription },
  '/legal': { Content: Legal, description: legalDescription },
}

const pendingReview = { en: 'Pending formal legal review.', zh: '待正式法律审阅。' }
const readInformationOrigin = createServerFn({ method: 'GET' }).handler(() => {
  const origin = publicOrigin()
  return { origin, loopback: isLoopbackHostname(new URL(origin).hostname) }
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
    if (location.pathname !== path) throw redirect({ href: path, statusCode: 301 })
    const { origin, loopback } = await readInformationOrigin({ signal: abortController.signal })
    return { title: page.label[locale], path: page.path, locale, origin, indexable: page.indexable, visible: page.indexable || loopback }
  },
  headers: ({ loaderData }) => loaderData?.indexable ? undefined : { 'X-Robots-Tag': 'noindex' },
  head: ({ loaderData: page }) => {
    const title = page ? `${page.title} · GoFurry` : 'GoFurry'
    if (!page) return { meta: [{ title }, { name: 'robots', content: 'noindex' }] }
    const description = documents[page.path].description[page.locale]
    if (!page.indexable) return { meta: [{ title }, { name: 'description', content: description }, { name: 'robots', content: 'noindex' }] }

    const canonical = new URL(localizedPath(page.path, page.locale), page.origin).href
    const alternates = (['en', 'zh'] as const).map(locale => ({
      rel: 'alternate', hrefLang: locale, href: new URL(localizedPath(page.path, locale), page.origin).href,
    }))
    return {
      meta: websiteMetadata(title, description, canonical),
      links: [{ rel: 'canonical', href: canonical }, ...alternates],
    }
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
