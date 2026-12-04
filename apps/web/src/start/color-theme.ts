export const startColorThemes = [
  { value: 'original', label: 'Original' },
  { value: 'amber', label: 'Amber' },
  { value: 'glacier', label: 'Glacier' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'rose', label: 'Rose' },
  { value: 'lagoon', label: 'Lagoon' },
] as const

export type StartColorTheme = (typeof startColorThemes)[number]['value']

export function readStartColorTheme(value: unknown): StartColorTheme {
  return startColorThemes.find(theme => theme.value === value)?.value ?? 'original'
}
