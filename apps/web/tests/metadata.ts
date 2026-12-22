import { expect, type Page } from '@playwright/test'

// Parse the original response separately so hydration cannot hide missing SSR metadata.
export function metadata(page: Page, html?: string) {
  return page.evaluate(source => {
    const head = (source ? new DOMParser().parseFromString(source, 'text/html') : document).head
    const fields: Record<string, string> = {}
    for (const tag of head.querySelectorAll('title, meta[name], meta[property], link[rel=canonical], link[hreflang], script[type="application/ld+json"]')) {
      const key = tag.getAttribute('name') ?? tag.getAttribute('property') ?? tag.getAttribute('hreflang')
        ?? tag.getAttribute('rel') ?? tag.localName
      if (key === 'viewport') continue
      if (Object.hasOwn(fields, key)) throw new Error('Duplicate metadata: ' + key)
      fields[key] = tag.getAttribute('content') ?? tag.getAttribute('href') ?? tag.textContent ?? ''
    }
    return fields
  }, html)
}

export async function publicHead(page: Page, url: string) {
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', url)
  const fields = await metadata(page)
  expect(fields).toMatchObject({
    canonical: url, robots: 'index, follow, max-image-preview:large', publisher: 'LibreCosta',
    'og:title': fields.title, 'og:url': url, 'og:description': fields.description, 'og:site_name': 'GoFurry',
    'twitter:title': fields.title, 'twitter:description': fields.description, 'twitter:card': 'summary_large_image',
    'twitter:image': fields['og:image'], 'twitter:image:alt': fields['og:image:alt'],
  })
  expect(JSON.parse(fields.script)['@graph'].at(-1)).toMatchObject({ url, name: fields.title, description: fields.description })
  return fields
}
