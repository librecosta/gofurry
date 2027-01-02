import { PromotionStrip } from '../../navigation/site-promotion'
import { Specimen } from './main-specimen'

export function Advertising() {
  return <Specimen id="advertising" title="Promotion strips" surface="canvas"
    description="House placements at full and sidebar widths. Live campaigns use the same strip with an ad label."
    sources={[['PromotionStrip', 'navigation/site-promotion.tsx'], ['Product artwork', 'home/advertisements.ts']]}
    usage={'<PromotionStrip locale={locale} ad={delivery} />'}>
    <PromotionStrip locale="en" />
    <div style={{ maxInlineSize: 360, marginBlockStart: 'var(--space-16)' }}>
      <PromotionStrip locale="zh" />
    </div>
  </Specimen>
}
