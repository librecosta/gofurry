import { createFileRoute } from '@tanstack/react-router'
import { guestAccess } from '../shared.server'
export const Route = createFileRoute('/shared-access')({
  server: { handlers: { POST: ({ request }) => guestAccess(request) } },
})
