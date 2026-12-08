import { createFileRoute } from '@tanstack/react-router'
import { relayOverviewRead } from '../catalog/game-overview-relay.server'

export const Route = createFileRoute('/api/v1/games/rankings/$kind')({
  server: { handlers: { GET: ({ request, params }) => params.kind === 'players' || params.kind === 'market'
    ? relayOverviewRead(request, params.kind === 'players' ? 'games/rankings/players' : 'games/rankings/market') : new Response(null, { status: 404 }) } },
})
