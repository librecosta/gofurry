import { createFileRoute } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { title } from '../main/account/location'
import { AccountContent } from '../main/account/shell'
import { AccountTickets } from '../main/support'

export const Route = createFileRoute('/{-$language}/account/tickets/')({
  head: ({ params }) => excludedHead(pageTitle(title('tickets', params.language === 'zh' ? 'zh' : 'en'))),
  component: () => (
    <AccountContent area="tickets">
      <AccountTickets />
    </AccountContent>
  ),
})
