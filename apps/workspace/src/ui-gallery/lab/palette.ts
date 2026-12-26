import type { CSSProperties } from 'react'

// Neutral Graphite. Feedback pairs follow Main. These values only enter the lab subtree.
const graphite = {
  dark: {
    canvas: '#202124',
    shell: '#1C1D20',
    surface: '#26272B',
    field: '#242529',
    elevated: '#2C2E32',
    hover: '#303237',
    active: '#37393F',
    selected: '#383B41',
    'text-strong': '#E5E6E8',
    'text-primary': '#D6D7DA',
    'text-secondary': '#B4B7BE',
    'text-muted': '#999DA5',
    'text-disabled': '#666A72',
    'text-inverse': '#202124',
    'divider-subtle': '#2E3035',
    divider: '#36383E',
    'control-border': '#45484F',
    'control-hover-border': '#5B5F68',
    primary: '#DADCE0',
    'primary-hover': '#E6E8EB',
    'primary-active': '#C5C8CE',
    'primary-foreground': '#202124',
    brand: '#E8A36F',
    'brand-hover': '#F0B484',
    'brand-soft': '#392F28',
    link: '#9ABCF2',
    success: '#8AD5A5',
    'success-surface': '#253A2E',
    warning: '#EBC174',
    'warning-surface': '#3B3224',
    danger: '#F2A0A5',
    'danger-surface': '#402A2D',
    info: '#9ABCF2',
    'info-surface': '#26364B',
  },
  light: {
    canvas: '#FFFFFF',
    shell: '#FAFAFB',
    surface: '#F5F5F6',
    field: '#FFFFFF',
    elevated: '#FFFFFF',
    hover: '#F0F1F3',
    active: '#E7E8EB',
    selected: '#E8EAED',
    'text-strong': '#202124',
    'text-primary': '#303238',
    'text-secondary': '#555960',
    'text-muted': '#70757D',
    'text-disabled': '#A0A4AC',
    'text-inverse': '#FFFFFF',
    'divider-subtle': '#EDEEF0',
    divider: '#E1E3E6',
    'control-border': '#D5D8DD',
    'control-hover-border': '#B3B8C0',
    primary: '#292B30',
    'primary-hover': '#373A40',
    'primary-active': '#1F2125',
    'primary-foreground': '#FFFFFF',
    brand: '#A64E1D',
    'brand-hover': '#914015',
    'brand-soft': '#FFF3E9',
    link: '#315F9C',
    success: '#23734A',
    'success-surface': '#E8F4EB',
    warning: '#82570B',
    'warning-surface': '#FBF1DC',
    danger: '#AC343B',
    'danger-surface': '#FCEBEC',
    info: '#315F9C',
    'info-surface': '#EAF1FC',
  },
} as const
export type Theme = keyof typeof graphite
export function palette(theme: Theme) {
  const base = graphite[theme]
  return { ...base, 'control-border-strong': base['text-muted'], 'focus-indicator': base.brand }
}
export type Palette = ReturnType<typeof palette>
export type Token = keyof Palette

export function colors(theme: Theme): CSSProperties {
  const values = palette(theme)
  return {
    colorScheme: theme,
    ...Object.fromEntries(Object.entries(values).map(([key, value]) => ['--' + key, value])),
  }
}
