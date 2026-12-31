import { createFileRoute } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { title } from '../main/account/location'
import { AccountContent } from '../main/account/shell'
import { SettingsPanel } from '../main/account/preferences'

export const Route = createFileRoute('/{-$language}/account/preferences')({
  head: ({ params }) => excludedHead(pageTitle(title('preferences', params.language === 'zh' ? 'zh' : 'en'))),
  component: () => (
    <AccountContent area="preferences">
      <SettingsPanel />
    </AccountContent>
  ),
})
