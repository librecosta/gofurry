export const startColorThemes = ['original', 'amber', 'glacier', 'dusk', 'rose', 'lagoon'] as const

export type StartColorTheme = (typeof startColorThemes)[number]

export function readStartColorTheme(value: unknown): StartColorTheme {
  return startColorThemes.find(theme => theme === value) ?? 'original'
}
