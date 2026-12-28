import { libreCostaOrigin } from '../external-url'
import { localizedPath, type Locale } from '../locale-path'

type Page = {
  locale: Locale
  url: string
  languages?: Locale[]
  filtered?: boolean
  title: string
  description: string
  keywords: string[]
  cover?: string
  coverAlt?: string
  collection?: boolean
  entity?: { '@type': 'WebSite' | 'VideoGame'; name: string; url?: string; gamePlatform?: string[] }
  breadcrumbs?: { label: string; href: string }[]
}

export function pageTitle(name: string) {
  return name + ' - GoFurry'
}

export function excludedHead(title: string) {
  return { meta: [{ title }, { name: 'robots', content: 'noindex, follow' }] }
}

// Only published summaries belong in the head. Never fall back to rich text or gallery data.
export function publicSummary(summary: string | undefined, fallback: string) {
  return summary?.replace(/<[^>]+>/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|`)(.+?)\1/g, '$2').replace(/\s+/g, ' ').trim() || fallback
}

export function errorHead(locale: Locale, state: 'invalid' | 'unavailable') {
  const title = state === 'invalid'
    ? (locale === 'zh' ? '请求无效' : 'Invalid request')
    : (locale === 'zh' ? '暂时无法访问' : 'Temporarily unavailable')
  return { meta: [{ title: pageTitle(title) }] }
}

function structuredData(page: Page, root: string) {
  const { url, locale, title, description, breadcrumbs, entity, cover } = page
  const organization = { '@id': root + '#organization' }
  const website = { '@id': root + '#website' }
  const breadcrumb = breadcrumbs && {
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbs.map(({ label, href }, index) => ({
      '@type': 'ListItem', position: index + 1, name: label, item: new URL(href, root).href,
    })),
  }
  const home = url === new URL(localizedPath('/', locale), root).href
  return {
    '@context': 'https://schema.org',
    '@graph': [
      ...(home ? [
        { '@type': 'Organization', ...organization, name: 'LibreCosta', url: libreCostaOrigin },
        { '@type': 'WebSite', ...website, name: 'GoFurry', url: root, creator: organization, publisher: organization },
      ] : []),
      {
        '@type': page.collection ? 'CollectionPage' : 'WebPage',
        '@id': url + '#webpage', url, name: title, description, inLanguage: locale, isPartOf: website,
        breadcrumb, mainEntity: entity && { ...entity, image: cover },
      },
    ],
  }
}

export function websiteMetadata(page: Page) {
  const { locale, url, languages = ['en', 'zh'], filtered, title, description, keywords, cover, entity } = page
  if (filtered) return { ...excludedHead(title), links: [] }

  const { origin, pathname } = new URL(url)
  const alternates = [...new Set(languages)].map(hrefLang => ({
    rel: 'alternate', hrefLang, href: new URL(localizedPath(pathname, hrefLang), origin).href,
  }))
  const links = [{ rel: 'canonical', href: url }, ...alternates]
  if (!languages.includes(locale)) return { ...excludedHead(title), links: alternates }

  const image = cover || origin + '/brand/gofurry-og.png'
  const alt = cover && page.coverAlt ? page.coverAlt : cover && entity ? (locale === 'zh' ? entity.name + ' 封面' : entity.name + ' cover')
    : locale === 'zh' ? 'GoFurry 图标与字标' : 'GoFurry symbol and wordmark'
  return {
    meta: [
      { title },
      { name: 'description', content: description },
      { name: 'keywords', content: [...new Set(keywords)].join(', ') },
      { name: 'publisher', content: 'LibreCosta' },
      { name: 'robots', content: 'index, follow, max-image-preview:large' },
      { property: 'og:type', content: 'website' },
      { property: 'og:locale', content: locale === 'zh' ? 'zh_CN' : 'en_US' },
      { property: 'og:site_name', content: 'GoFurry' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { property: 'og:image', content: image },
      { property: 'og:image:alt', content: alt },
      ...(!cover ? [
        { property: 'og:image:type', content: 'image/png' },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
      ] : []),
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: image },
      { name: 'twitter:image:alt', content: alt },
      // HeadContent serializes and escapes the object, including embedded script end tags.
      { 'script:ld+json': structuredData(page, origin + '/') },
    ],
    links,
  }
}
