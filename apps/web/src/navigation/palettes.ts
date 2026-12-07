import type { CategoricalPalette } from '../main/ui/categorical-colors'
import type { CategoryCode } from './data'

export const categoryPalettes = {
  community: 'blue', gallery: 'rose', literature: 'olive', resources: 'teal',
  marketplace: 'terracotta', knowledge: 'indigo', gaming: 'violet', events: 'amber',
} satisfies Record<CategoryCode, CategoricalPalette>

export const tagPalettes: Partial<Record<string, CategoricalPalette>> = {
  forum: 'blue', portfolio: 'rose', fursuit: 'terracotta', tutorial: 'teal', wiki: 'indigo', directory: 'indigo',
  podcast: 'blue', webcomic: 'rose', roleplay: 'violet', modding: 'violet', convention: 'amber',
}
