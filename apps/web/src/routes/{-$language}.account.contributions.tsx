import { s } from '../main/community/client'
import { createFileRoute } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { title } from '../main/account/location'
import { AccountContent } from '../main/account/shell'
import { Contributions } from '../main/community/personal'

export const Route = createFileRoute('/{-$language}/account/contributions')({
  head: ({ params }) =>
    excludedHead(pageTitle(title('contributions', params.language === 'zh' ? 'zh' : 'en'))),
  component: () => (
    <AccountContent area="contributions">
      <div className={s.stack}>
        <Contributions />
      </div>
    </AccountContent>
  ),
})
