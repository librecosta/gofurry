export const categoricalPalettes = ['blue', 'rose', 'olive', 'teal', 'terracotta', 'indigo', 'violet', 'amber'] as const

export type CategoricalPalette = typeof categoricalPalettes[number]
