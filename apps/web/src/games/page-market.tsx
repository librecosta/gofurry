import { useLocation, useNavigate } from '@tanstack/react-router'
import type { Locale } from '../locale-path'
import { SelectField } from '../main/ui/picker-fields'
import { countries, isMarket, marketOptions, type Country } from './markets'

export type PageMarket = { selected?: Country; change: (market?: Country) => void }

export function usePageMarket(field: 'market' | 'ranking_market'): PageMarket {
  const location = useLocation()
  const navigate = useNavigate()
  const value = new URLSearchParams(location.searchStr).get(field)
  return {
    selected: isMarket(value) ? value : undefined,
    change: market => void navigate({
      to: '.', search: { ...location.search, [field]: market }, hash: location.hash,
      state: true, resetScroll: false, hashScrollIntoView: false,
    }),
  }
}

export function MarketField({ locale, label, market, selection, hideLabel = true }: {
  locale: Locale; label: string; market: Country; selection: PageMarket; hideLabel?: boolean
}) {
  const fallback = selection.selected
    ? locale === 'zh' ? '使用默认地区' : 'Use default'
    : (locale === 'zh' ? '默认' : 'Default') + ' · ' + market.toUpperCase() + ' / ' + countries[market]
  return <SelectField size="compact" label={label} hideLabel={hideLabel} value={selection.selected ?? 'default'}
    options={[{ value: 'default', label: fallback }, ...marketOptions]}
    onValueChange={value => {
      if (value === 'default') selection.change()
      else if (isMarket(value)) selection.change(value)
    }} />
}
