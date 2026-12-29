import { articles } from '../../../workspace/src/features/guide/registry.ts'
import { entityPath, isPublicID } from '../catalog/public-path'
import { publicOrigin } from '../catalog/public-origin.server'
import { gamePath, publicSlug } from '../games/data'
import { localizedPath, type Locale } from '../locale-path'
import { channelDestinations, footerInformationGroups } from '../main/destinations'
import { webConfig } from '../web-config.server'
import { channelYearbookPath } from '../yearbook/channel-data'
import { validYear, yearbookPath } from '../yearbook/path'

const sitemapPath = '/sitemap.xml'
const locales = ['en', 'zh'] as const
const pagePaths = [
  '/',
  ...Object.values(channelDestinations).flatMap(channel => channel.items.map(item => item.path)
    .filter(path => !path.endsWith('/yearbook'))),
  ...footerInformationGroups.flatMap(group => group.pages.map(page => page.path).filter(path => path !== '/support')),
]
const cache = 'public, max-age=0, must-revalidate'
const unavailable = () => new Response('Service unavailable\n', { status: 503, headers: { 'Cache-Control': 'no-store' } })

type Entry = { kind: string; public_id: string; slug: string; locale: Locale; year?: number; modified_at?: string }
type Publication = { kind: 'article' | 'announcement'; slug: string; languages: Locale[]; updated_at: string }
type Catalog = { publications: { items: Publication[] }; entries: Entry[]; sites_years: number[]; games_years: number[] }

function entryPath(entry: Entry) {
  if (!locales.includes(entry.locale) || typeof entry.public_id !== 'string' || !isPublicID(entry.public_id) ||
    typeof entry.slug !== 'string' || entry.slug.length > 80 || !publicSlug.test(entry.slug)) throw new Error('Invalid sitemap entry')
  switch (entry.kind) {
    case 'sites':
    case 'games':
      return entityPath(entry.kind, entry.public_id, entry.slug, entry.locale)
    case 'collections':
      return gamePath('members', entry.locale, entry)
    case 'site-yearbooks':
      if (validYear(entry.year)) return yearbookPath(entry.public_id, entry.slug, entry.year, entry.locale)
  }
  throw new Error('Invalid sitemap entry kind or year')
}

function xml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;')
}

export async function sitemapResponse(request: Request) {
  try {
    const origin = publicOrigin()
    const { api_origin: api, web_read_token: token } = webConfig()
    const upstream = await fetch(new URL('/api/v1/catalog/sitemap', api), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(6000)]),
      redirect: 'error',
    })
    if (!upstream.ok || upstream.headers.get('X-GoFurry-Content-Mode') !== 'SFW') {
      await upstream.body?.cancel()
      return unavailable()
    }
    const data: Catalog = await upstream.json()
    const entries = new Map<string, string | undefined>()
    entries.set('/start/', undefined)
    for (const article of articles) for (const locale of locales) {
      entries.set(localizedPath(article.href, locale), article.updatedAt)
    }
    for (const path of pagePaths) for (const locale of locales) entries.set(localizedPath(path, locale), undefined)
    const currentYear = new Date().getUTCFullYear()
    for (const [channel, years] of [['sites', data.sites_years], ['games', data.games_years]] as const) {
      if (!Array.isArray(years) || !years.includes(currentYear)) return unavailable()
      for (const year of years) {
        if (!Number.isInteger(year) || year < 1 || year > currentYear) return unavailable()
        for (const locale of locales) entries.set(channelYearbookPath(channel, year, locale), undefined)
      }
    }
    if (!Array.isArray(data.entries)) return unavailable()
    for (const entry of data.entries) {
      const modified = entry.modified_at ? new Date(entry.modified_at).toISOString() : undefined
      entries.set(entryPath(entry), modified)
    }
    for (const item of data.publications.items) {
      if (!publicSlug.test(item.slug) || !['article', 'announcement'].includes(item.kind)) return unavailable()
      const path = (item.kind === 'article' ? '/articles/' : '/announcements/') + item.slug
      for (const locale of item.languages) {
        if (!locales.includes(locale)) return unavailable()
        entries.set(localizedPath(path, locale), new Date(item.updated_at).toISOString())
      }
    }
    if (entries.size > 50_000) return unavailable()
    const rows = Array.from(entries, ([path, modified]) => {
      const location = xml(new URL(path, origin).href)
      return `  <url><loc>${location}</loc>${modified ? `<lastmod>${xml(modified)}</lastmod>` : ''}</url>`
    })
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`, {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': cache },
    })
  } catch {
    return unavailable()
  }
}

export function robotsResponse() {
  try {
    const sitemap = new URL(sitemapPath, publicOrigin()).href
    return new Response(`User-agent: *\nDisallow: /api/\nDisallow: /_serverFn/\nSitemap: ${sitemap}\n`, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': cache },
    })
  } catch {
    return unavailable()
  }
}

export function llmsResponse() {
  const origin = publicOrigin()
  const lines = ['# GoFurry', '', '> GoFurry provides furry-related resources and personal workspace tools.']
  for (const locale of locales) {
    lines.push('', locale === 'zh' ? '## 工作台' : '## Workspace', '')
    for (const article of articles) {
      const url = new URL(localizedPath(article.href, locale), origin)
      lines.push('- [' + article[locale] + '](' + url.href + ')')
    }
  }
  return new Response(lines.join('\n') + '\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': cache },
  })
}
