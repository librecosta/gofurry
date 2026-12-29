import type { Locale } from './locale-path.ts'

export function breadcrumbList(items: { label: string; href: string }[], root: string) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(({ label, href }, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: label,
      item: new URL(href, root).href,
    })),
  }
}

export function socialMetadata(
  {
    locale,
    url,
    title,
    description,
    cover,
  }: {
    locale: Locale
    url: string
    title: string
    description: string
    cover?: string
  },
  alt: string,
  type: 'website' | 'article' = 'website',
) {
  const image = cover || new URL('/brand/gofurry-og.png', url).href
  return [
    { property: 'og:type', content: type },
    { property: 'og:locale', content: locale === 'zh' ? 'zh_CN' : 'en_US' },
    { property: 'og:site_name', content: 'GoFurry' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: url },
    { property: 'og:image', content: image },
    { property: 'og:image:alt', content: alt },
    ...(!cover
      ? [
          { property: 'og:image:type', content: 'image/png' },
          { property: 'og:image:width', content: '1200' },
          { property: 'og:image:height', content: '630' },
        ]
      : []),
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: title },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: image },
    { name: 'twitter:image:alt', content: alt },
  ]
}
