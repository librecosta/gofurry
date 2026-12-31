import { createFileRoute } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { title } from '../main/account/location'
import { AccountContent } from '../main/account/shell'
import { AccountTickets } from '../main/support'

export const Route = createFileRoute('/{-$language}/account/tickets/$id')({
  head: ({ params }) => excludedHead(pageTitle(title('detail', params.language === 'zh' ? 'zh' : 'en'))),
  component: () => (
    <AccountContent area="detail">
      <AccountTickets id={Route.useParams().id} />
    </AccountContent>
  ),
})
