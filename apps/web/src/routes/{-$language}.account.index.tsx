import { createFileRoute } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { title } from '../main/account/location'
import { AccountContent } from '../main/account/shell'
import { AccountPage } from '../main/account/page'

export const Route = createFileRoute('/{-$language}/account/')({
  head: ({ params }) => excludedHead(pageTitle(title('overview', params.language === 'zh' ? 'zh' : 'en'))),
  component: () => (
    <AccountContent area="overview">
      <AccountPage part="overview" />
    </AccountContent>
  ),
})
