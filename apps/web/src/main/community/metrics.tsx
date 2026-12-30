import { Link } from '@tanstack/react-router'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import type { ChatTextIcon } from '@phosphor-icons/react/dist/ssr/ChatText'
import { usePreferences } from '../../preferences'
import s from './community.module.scss'

type Metric = { Icon: typeof ChatTextIcon; name: string; value: number; to?: string; detail?: string }
export function MetricCards({
  items,
  variant,
}: {
  items: Metric[]
  variant: 'reviews' | 'contributions' | 'overview'
}) {
  const { locale } = usePreferences()
  return (
    <div
      className={s.metrics}
      data-overview={variant === 'overview' || undefined}
      data-reviews={variant === 'reviews' || undefined}
    >
      {items.map(({ Icon, name, value, to, detail }) => {
        const body = (
          <>
            <Icon size={21} aria-hidden />
            <span>{name}</span>
            {to && <CaretRightIcon size={15} aria-hidden />}
            <strong>{value.toLocaleString(locale)}</strong>
            {detail && <small>{detail}</small>}
          </>
        )
        return to ? (
          <Link key={name} to={to}>
            {body}
          </Link>
        ) : (
          <div key={name}>{body}</div>
        )
      })}
    </div>
  )
}
