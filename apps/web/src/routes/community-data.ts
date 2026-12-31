import { createFileRoute } from '@tanstack/react-router'
import { communityData } from '../main/community.server'
export const Route = createFileRoute('/community-data')({
  server: { handlers: { POST: ({ request }) => communityData(request) } },
})
