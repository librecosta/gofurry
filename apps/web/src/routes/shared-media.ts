import { createFileRoute } from '@tanstack/react-router'
import { devDelivery } from '../shared.server'
export const Route = createFileRoute('/shared-media')({
  server: { handlers: { POST: ({ request }) => devDelivery(request) } },
})
