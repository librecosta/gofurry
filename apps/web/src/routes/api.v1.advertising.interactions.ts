import { createFileRoute } from '@tanstack/react-router'
import { relayInteraction } from '../catalog/interaction-relay.server'

export const Route = createFileRoute('/api/v1/advertising/interactions')({
  server: { handlers: { POST: ({ request }) => relayInteraction(request) } },
})
