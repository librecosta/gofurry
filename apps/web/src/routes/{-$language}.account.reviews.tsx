import { useReducer } from 'react'
import { QuickReview } from '../main/community/quick-review'
import { s } from '../main/community/client'
import { createFileRoute } from '@tanstack/react-router'
import { excludedHead, pageTitle } from '../catalog/metadata'
import { title } from '../main/account/location'
import { AccountContent } from '../main/account/shell'
import { PersonalList } from '../main/community/personal'

export const Route = createFileRoute('/{-$language}/account/reviews')({
  head: ({ params }) => excludedHead(pageTitle(title('reviews', params.language === 'zh' ? 'zh' : 'en'))),
  component: Reviews,
})

function Reviews() {
  const [version, refresh] = useReducer(value => value + 1, 0)
  return (
    <AccountContent area="reviews" action={<QuickReview saved={refresh} />}>
      <div className={s.stack}>
        <PersonalList version={version} />
      </div>
    </AccountContent>
  )
}
