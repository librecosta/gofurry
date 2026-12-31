import { SettingsPanel } from '../main/account/preferences'
import { createFileRoute, useLocation } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { title } from '../main/account/location'
import { AccountContent } from '../main/account/shell'
import { AccountPage } from '../main/account/page'

export const Route = createFileRoute('/{-$language}/account/profile')({
  head: ({ params }) => excludedHead(pageTitle(title('profile', params.language === 'zh' ? 'zh' : 'en'))),
  component: () => (
    <AccountContent area="profile">
      {new URLSearchParams(useLocation().searchStr).get('tab') === 'public' ? (
        <SettingsPanel profile />
      ) : (
        <AccountPage part="profile" />
      )}
    </AccountContent>
  ),
})
