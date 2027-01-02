import { useState } from 'react'
import { Attitude, Filters, ReviewText } from '../../main/community/reviews'
import { s } from '../../main/community/client'
import { Specimen } from './main-specimen'

const reviews = [
  { positive: true, spoiler: false, body: 'Easy to pick up. I especially liked the short chapters.' },
  { positive: false, spoiler: true, body: 'The final chapter resets the route. I wanted to revisit the earlier locations.' },
]

export function ReviewSamples() {
  const [filter, setFilter] = useState('all')
  return <Specimen id="reviews" title="Reviews" surface="canvas"
    description="Recommendation filters and spoiler disclosure with local examples."
    sources={[['Review controls and text', 'main/community/reviews.tsx'], ['Styles', 'main/community/community.module.scss']]}
    usage={'<Filters filter={filter} set={setFilter} />\n<Attitude positive={review.positive} />\n<ReviewText review={review} collapsible />'}>
    <Filters filter={filter} set={setFilter} />
    {reviews.filter(r => filter === 'all' || r.positive === (filter === 'yes')).map(review =>
      <article key={review.body} className={s.record}>
        <Attitude positive={review.positive} />
        <ReviewText review={review} collapsible />
      </article>)}
  </Specimen>
}
