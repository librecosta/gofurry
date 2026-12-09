import { createFileRoute } from '@tanstack/react-router'
import { relayOverviewRead } from '../catalog/game-overview-relay.server'

export const Route = createFileRoute('/api/v1/games/collections')({
  server: { handlers: { GET: ({ request }) => relayOverviewRead(request, 'games/collections') } },
})
