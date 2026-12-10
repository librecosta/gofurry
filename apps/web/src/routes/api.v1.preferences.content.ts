import { createFileRoute } from '@tanstack/react-router'
import { changeContentPreference, contentPreferenceResponse } from '../content-preference.server'

export const Route = createFileRoute('/api/v1/preferences/content')({
  server: { handlers: {
    GET: contentPreferenceResponse,
    POST: ({ request }) => changeContentPreference(request),
  } },
})
