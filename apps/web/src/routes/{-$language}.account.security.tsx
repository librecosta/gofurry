import { createFileRoute } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { title } from '../main/account/location'
import { AccountContent } from '../main/account/shell'
import { AccountPage } from '../main/account/page'

export const Route = createFileRoute('/{-$language}/account/security')({
  head: ({ params }) => excludedHead(pageTitle(title('security', params.language === 'zh' ? 'zh' : 'en'))),
  component: () => (
    <AccountContent area="security">
      <AccountPage part="security" />
    </AccountContent>
  ),
})
