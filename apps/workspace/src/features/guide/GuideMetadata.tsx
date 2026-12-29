import { defaultLocale, localizedPath, type Locale } from '@gofurry/browser/locale-path'
import { breadcrumbList, socialMetadata } from '@gofurry/browser/metadata'
import { guideTitle, introduction, products, type Article } from './registry'

export function GuideMetadata({
  article,
  locale,
  origin,
}: {
  article: Article
  locale: Locale
  origin: string
}) {
  const urlFor = (language: Locale) => new URL(localizedPath(article.href, language), origin).href
  const url = urlFor(locale)
  const title = article[locale] + ' - GoFurry Workspace'
  const description = article.description[locale]
  const product = products.find(p => p.id === article.product)!
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TechArticle',
        headline: article[locale],
        description,
        url,
        inLanguage: locale,
        dateModified: article.updatedAt,
        mainEntityOfPage: url,
      },
      breadcrumbList(
        [
          { label: guideTitle[locale], href: introduction('workspace', locale) },
          ...(!product.root ? [{ label: product[locale], href: url }] : []),
        ],
        origin,
      ),
    ],
  }
  const social = socialMetadata(
    { title, description, url, locale },
    locale === 'zh' ? 'GoFurry 图标与字标' : 'GoFurry symbol and wordmark',
    'article',
  )
  return (
    <>
      <title>{title}</title>
      <meta name="robots" content="index, follow, max-image-preview:large" />
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      {(['en', 'zh'] as const).map(language => (
        <link key={language} rel="alternate" hrefLang={language} href={urlFor(language)} />
      ))}
      <link rel="alternate" hrefLang="x-default" href={urlFor(defaultLocale())} />
      {social.map(tag => (
        <meta key={'property' in tag ? tag.property : tag.name} {...tag} />
      ))}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(graph).replaceAll('<', '\\u003c') }}
      />
    </>
  )
}
