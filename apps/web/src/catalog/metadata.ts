export function websiteMetadata(title: string, description?: string, canonical?: string) {
  return [
    { title },
    { property: 'og:type', content: 'website' },
    { property: 'og:title', content: title },
    ...(description ? [{ name: 'description', content: description }, { property: 'og:description', content: description }] : []),
    ...(canonical ? [{ property: 'og:url', content: canonical }] : []),
  ]
}
