import { createFileRoute } from '@tanstack/react-router'
import { isPublicID } from '../catalog/detail-server'
import { relayInteraction } from '../catalog/interaction-relay.server'

export const Route = createFileRoute('/api/v1/$subject/$publicId/interactions')({
  server: { handlers: { POST: ({ request, params }) =>
    (params.subject === 'sites' || params.subject === 'games') && isPublicID(params.publicId)
      ? relayInteraction(request) : new Response(null, { status: 404 }) } },
})
