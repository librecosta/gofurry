import { createFileRoute } from '@tanstack/react-router'
import { relayRandomSites } from '../navigation/read.server'

export const Route = createFileRoute('/api/v1/sites/random')({
  server: { handlers: { GET: ({ request }) => relayRandomSites(request) } },
})
