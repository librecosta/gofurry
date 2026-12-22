import paletteRegistry from '../../../../services/api/internal/catalog/game_genre_palette.json'
import type { CategoricalPalette } from '../main/ui/categorical-colors'

export const genrePalettes = paletteRegistry as Record<keyof typeof paletteRegistry, CategoricalPalette>

export function genrePalette(code: string): CategoricalPalette | undefined {
  if (Object.prototype.hasOwnProperty.call(genrePalettes, code)) return genrePalettes[code as keyof typeof genrePalettes]
}
