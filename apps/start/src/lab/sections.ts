export const startSections = [
  ['foundation', 'Foundation'],
  ['materials', 'Materials'],
  ['account', 'Account'],
  ['minimal', 'Minimal desktop'],
  ['controls', 'Controls'],
  ['choices', 'Choices'],
  ['overlays', 'Overlays'],
  ['feedback', 'Feedback'],
  ['navigation', 'Navigation'],
  ['compositions', 'Compositions'],
  ['launcher', 'Quick Access'],
  ['widgets', 'Widgets'],
  ['catalog', 'Catalog'],
] as const

export type StartSection = (typeof startSections)[number][0]
