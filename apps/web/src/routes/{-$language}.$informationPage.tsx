import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { localizedPath } from '../locale-path'
import { footerInformationGroups } from '../main/destinations'
import { Prose } from '../main/ui/reading'

const pages = footerInformationGroups.flatMap(({ pages }) => [...pages])
const preparing = { en: 'This page is being prepared.', zh: '此页面的内容正在准备中。' }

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
  loader: ({ params, context, location }) => {
    const page = findPage(params.informationPage)
    if (!page) throw notFound()

    const { locale, region } = context.preferences
    const path = localizedPath(page.path, locale, region)
    if (location.pathname !== path) throw redirect({ href: path, statusCode: 301 })
    return { title: page.label[locale], description: preparing[locale] }
  },
  headers: () => ({ 'X-Robots-Tag': 'noindex' }),
  head: ({ loaderData: page }) => ({
    meta: [
      ...(page ? [{ title: page.title + ' · GoFurry' }] : []),
      { name: 'robots', content: 'noindex' },
    ],
  }),
  component: InformationPage,
})

function InformationPage() {
  const { title, description } = Route.useLoaderData()
  return <Prose as="article">
    <h1>{title}</h1>
    <p>{description}</p>
  </Prose>
}
