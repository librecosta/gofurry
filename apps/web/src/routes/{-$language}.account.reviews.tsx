import { s } from '../main/community/client'
import { createFileRoute } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { title } from '../main/account/location'
import { AccountContent } from '../main/account/shell'
import { PersonalList } from '../main/community/personal'

export const Route = createFileRoute('/{-$language}/account/reviews')({
  head: ({ params }) => excludedHead(pageTitle(title('reviews', params.language === 'zh' ? 'zh' : 'en'))),
  component: () => (
    <AccountContent area="reviews">
      <div className={s.stack}>
        <PersonalList />
      </div>
    </AccountContent>
  ),
})
