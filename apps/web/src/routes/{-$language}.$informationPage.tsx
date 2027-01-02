import { publicPage } from '../main/navigation-cache'
import { withCampaign } from '../catalog/campaign'
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { pageTitle, websiteMetadata } from '../catalog/metadata'
import { publicOrigin } from '../catalog/public-origin.server'
import { About } from '../information/about'
import { Contact } from '../information/contact'
import { InformationLayout } from '../information/layout'
import { Legal } from '../information/legal-copy'
import { Privacy } from '../information/privacy-copy'
import { Terms } from '../information/terms-copy'
import { localizedPath, type Locale } from '../locale-path'
import { footerInformationGroups } from '../main/destinations'

const pages = footerInformationGroups.flatMap(group => [...group.pages]).filter(page => page.path !== '/announcements' && page.path !== '/support')
type InformationDocument = {
  description: Record<Locale, string>
  keywords?: Record<Locale, string[]>
  legal?: boolean
}
const documents: Record<(typeof pages)[number]['path'], InformationDocument> = {
  '/about': { description: {
    en: 'Learn about GoFurry, a discovery and services platform for the furry community that documents how its websites and games change over time.',
    zh: '了解 GoFurry。我们为 Furry 社群提供内容发现与服务，记录兽圈网站与游戏随时间发生的变化。',
  } },
  '/contact': { description: {
    zh: '联系 GoFurry，咨询商务合作、推荐或纠正收录内容、反馈技术问题，以及咨询版权和隐私事项。查看官方邮箱和社区入口。',
    en: 'Contact GoFurry about partnerships, listings and corrections, technical feedback, copyright, or privacy. Find our official email and community links.',
  }, keywords: { zh: ['官方联系'], en: ['contact'] } },
  '/terms': {
    legal: true, description: {
      en: 'These Terms of Service govern your access to and use of GoFurry, including its website, content, features, and related services.',
      zh: '本服务条款适用于您对 GoFurry 网站及其提供的内容、功能和相关服务的访问与使用。',
    },
  },
  '/privacy': {
    legal: true, description: {
      en: 'We value your privacy and want you to understand how GoFurry processes your personal information and what choices are available to you.',
      zh: '我们重视您的隐私，并希望您能够清楚地了解 GoFurry 如何处理您的个人信息，以及您可以作出的选择。',
    },
  },
  '/legal': {
    legal: true, description: {
      en: 'GoFurry website operator, intellectual property, third-party sources, open source licenses and rights notices.',
      zh: 'GoFurry 的网站运营主体、知识产权、第三方数据来源、开源许可及权利通知。',
    },
  },
}

const readInformationOrigin = createServerFn({ method: 'GET' }).handler(() => publicOrigin())

function findPage(slug: string) {
  return pages.find(page => page.path === '/' + slug)
}

export const Route = createFileRoute('/{-$language}/$informationPage')({
  ...publicPage(30, 60),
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
    const origin = await readInformationOrigin({ signal: abortController.signal })
    return { title: page.label[locale], path: page.path, locale, origin }
  },
  head: ({ loaderData: page }) => {
    if (!page) return {}
    const { path, locale, origin, title } = page
    const { description, keywords } = documents[path]
    return websiteMetadata({
      locale, url: new URL(localizedPath(path, locale), origin).href,
      title: pageTitle(title), description: description[locale],
      keywords: ['GoFurry', ...(keywords?.[locale] ?? ['LibreCosta', title])],
    })
  },
  component: InformationPage,
})

function InformationPage() {
  const { title, locale, path } = Route.useLoaderData()
  const { legal } = documents[path]
  const Content = { '/about': About, '/contact': Contact, '/privacy': Privacy, '/legal': Legal, '/terms': Terms }[path]
  return <InformationLayout title={legal ? 'GoFurry ' + title : title} locale={locale}>
    <Content locale={locale} />
  </InformationLayout>
}
