import { createFileRoute } from '@tanstack/react-router'
import { relayCatalogSearch } from '../main/search/read.server'

export const Route = createFileRoute('/search/suggestions')({
  server: { handlers: { GET: ({ request }) => relayCatalogSearch(request) } },
})
