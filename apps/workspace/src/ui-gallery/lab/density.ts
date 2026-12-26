import type { CSSProperties } from 'react'

export const densities = ['compact', 'standard', 'comfortable'] as const
export type Density = (typeof densities)[number]
export const names = { compact: 'Compact', standard: 'Standard', comfortable: 'Comfortable' }
export const spacing = [2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64]
export const radius = { xs: 4, sm: 6, md: 8, lg: 12, full: 9999 }
export const icons = [14, 16, 18, 20, 24]

// The specimens and the interactive sample use the same role metrics.
export function typography(density: Density) {
  const compact = density === 'compact'
  return {
    'title-lg': [22, 30, 600],
    'title-md': [18, 26, 600],
    'title-sm': [16, 24, 600],
    body: compact ? [13, 20, 400] : [14, 22, 400],
    'body-sm': [13, 20, 400],
    label: [14, 20, 500],
    control: compact ? [13, 18, 500] : [14, 20, 500],
    'control-sm': [13, 18, 500],
    navigation: compact ? [13, 18, 450] : [14, 20, 450],
    caption: [12, 18, 400],
    code: [13, 20, 400],
  } as const
}

const sizes = {
  compact: {
    control: 32,
    nav: 32,
    icon: 16,
    inset: 10,
    'icon-gap': 6,
    'action-gap': 6,
    'nav-gap': 2,
    section: 16,
    page: 20,
    dialog: 16,
    field: 12,
    row: 36,
    menu: 30,
  },
  standard: {
    control: 36,
    nav: 36,
    icon: 16,
    inset: 12,
    'icon-gap': 6,
    'action-gap': 8,
    'nav-gap': 4,
    section: 20,
    page: 24,
    dialog: 20,
    field: 16,
    row: 40,
    menu: 34,
  },
  comfortable: {
    control: 40,
    nav: 40,
    icon: 18,
    inset: 14,
    'icon-gap': 8,
    'action-gap': 10,
    'nav-gap': 4,
    section: 24,
    page: 32,
    dialog: 24,
    field: 20,
    row: 44,
    menu: 38,
  },
}

export function metrics(density: Density): CSSProperties {
  const fonts = Object.entries(typography(density)).map(([role, [size, height, weight]]) => [
    '--font-' + role,
    weight + ' ' + size + 'px/' + height + 'px var(--' + (role === 'code' ? 'lab-mono' : 'lab-sans') + ')',
  ])
  return Object.fromEntries([
    ...fonts,
    ...Object.entries(sizes[density]).map(([k, v]) => ['--d-' + k, v + 'px']),
    ...Object.entries(radius).map(([k, v]) => ['--r-' + k, v + 'px']),
  ])
}
