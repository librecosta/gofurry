import { createFileRoute } from '@tanstack/react-router'
import { sitemapResponse } from '../catalog/sitemap.server'

export const Route = createFileRoute('/sitemap.xml')({
  server: { handlers: { GET: ({ request }) => sitemapResponse(request) } },
})
