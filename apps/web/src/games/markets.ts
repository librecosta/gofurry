import type { Locale } from '../locale-path'

export const countries = {
  cn: 'CNY', us: 'USD', hk: 'HKD', tw: 'TWD', jp: 'JPY',
  de: 'EUR', br: 'BRL', tr: 'USD', ru: 'RUB', ar: 'USD',
} as const
export type Country = keyof typeof countries
export type Currency = typeof countries[Country]

const names: Record<Country, Record<Locale, string>> = {
  cn: { en: 'Mainland China', zh: '中国大陆' },
  us: { en: 'United States', zh: '美国' },
  hk: { en: 'Hong Kong', zh: '香港' },
  tw: { en: 'Taiwan', zh: '台湾' },
  jp: { en: 'Japan', zh: '日本' },
  de: { en: 'Germany', zh: '德国' },
  br: { en: 'Brazil', zh: '巴西' },
  tr: { en: 'Türkiye', zh: '土耳其' },
  ru: { en: 'Russia', zh: '俄罗斯' },
  ar: { en: 'Argentina', zh: '阿根廷' },
}

// Whole store units for the directory shortcuts and ranking budget filter.
export const budgets: Record<Currency, number[]> = {
  CNY: [10, 15, 20, 25], USD: [5, 10, 15, 20], HKD: [20, 40, 60, 80],
  TWD: [100, 200, 300, 400], JPY: [500, 1000, 1500, 2000], EUR: [5, 10, 15, 20],
  BRL: [20, 40, 60, 80], RUB: [250, 500, 750, 1000],
}

export const marketOptions = (Object.keys(countries) as Country[]).map(value => {
  const currency = countries[value]
  return { value, currency, name: names[value], label: value.toUpperCase() + ' / ' + currency, caps: budgets[currency] }
})

export function isMarket(value: string | null): value is Country {
  return value !== null && Object.prototype.hasOwnProperty.call(countries, value)
}
