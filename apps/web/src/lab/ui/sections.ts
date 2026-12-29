import type { SearchSchemaInput } from '@tanstack/react-router'

export type GallerySearchInput = SearchSchemaInput & Record<string, unknown>

export const mainSections = [
  ['colors', 'Colors'],
  ...(import.meta.env.DEV ? [['theme-surface', 'Theme & Surface']] as const : []),
  ['typography', 'Typography'],
  ['spacing', 'Spacing'],
  ['radius', 'Radius'],
  ['surfaces', 'Surfaces'],
  ['scrollbars', 'Scrollbars'],
  ['actions', 'Actions'],
  ['inputs', 'Inputs'],
  ['choices', 'Choices'],
  ['navigation', 'Navigation'],
  ['overlays', 'Overlays'],
  ['feedback', 'Feedback'],
  ['avatars', 'Avatars'],
  ['account', 'Account'],
  ['editorial', 'Editorial'],
  ['game-cards', 'Game cards'],
  ['collection-cards', 'Collection cards'],
  ['timelines', 'Timelines'],
  ['game-genres', 'Game genres'],
  ['game-profile', 'Game Profile'],
  ['game-showcase', 'Game Showcase'],
  ['steam-rankings', 'Steam Rankings'],
  ['media', 'Media'],
  ['advertising', 'Advertising'],
  ['data-display', 'Data display'],
  ['archives', 'Archives'],
  ['reading', 'Reading'],
  ['layouts', 'Layouts'],
  ['components', 'Component directory'],
] as const

export type MainSection = (typeof mainSections)[number][0]

export function validateGallerySearch<Section extends string>(
  sections: readonly (readonly [Section, string])[],
  search: Record<string, unknown>,
): { section?: Section } {
  const match = sections.find(([id]) => id === search.section)
  return { section: match?.[0] }
}
