import type { CategoricalPalette } from '../main/ui/categorical-colors'

export const genrePalettes = {
  'visual-novel': 'rose',
  'interactive-fiction': 'rose',
  rpg: 'indigo',
  adventure: 'teal',
  survival: 'teal',
  action: 'terracotta',
  shooter: 'terracotta',
  fighting: 'terracotta',
  platformer: 'amber',
  racing: 'amber',
  sports: 'amber',
  simulation: 'olive',
  management: 'olive',
  sandbox: 'olive',
  strategy: 'blue',
  puzzle: 'blue',
  'card-game': 'blue',
  'board-game': 'blue',
  party: 'violet',
  idle: 'violet',
  casual: 'violet',
  rhythm: 'violet',
} as const satisfies Record<string, CategoricalPalette>

export function genrePalette(code: string): CategoricalPalette | undefined {
  if (Object.hasOwn(genrePalettes, code)) return genrePalettes[code as keyof typeof genrePalettes]
}
