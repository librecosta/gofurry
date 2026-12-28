import { createFileRoute } from '@tanstack/react-router'
import { Shared } from '../main/Shared'
export const Route = createFileRoute('/s/$slug')({
  head: () => ({
    meta: [
      { name: 'robots', content: 'noindex, nofollow, noarchive' },
      { name: 'referrer', content: 'no-referrer' },
    ],
  }),
  component: Page,
})
function Page() {
  const { slug } = Route.useParams()
  return <Shared key={slug} slug={slug} />
}
