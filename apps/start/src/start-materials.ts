export const startMaterials = ['frosted', 'liquid', 'transparent', 'solid'] as const

export type StartMaterial = (typeof startMaterials)[number]

export function readStartMaterial(value: unknown): StartMaterial {
  return startMaterials.find(material => material === value) ?? 'frosted'
}

export const defaultMaterialPreferences = {
  frosted: { transparency: 50, blur: 50 },
  liquid: { transparency: 50, refraction: 50 },
  transparent: { transparency: 50 },
}
export type MaterialPreferences = typeof defaultMaterialPreferences
export type Glass = keyof MaterialPreferences

function level(value: unknown) {
  return typeof value === 'number' && value >= 0 && value <= 100 && value % 5 === 0 ? value : 50
}

export function readMaterialPreferences(value: unknown): MaterialPreferences {
  const saved = value as Partial<MaterialPreferences> | null
  return {
    frosted: { transparency: level(saved?.frosted?.transparency), blur: level(saved?.frosted?.blur) },
    liquid: { transparency: level(saved?.liquid?.transparency), refraction: level(saved?.liquid?.refraction) },
    transparent: { transparency: level(saved?.transparent?.transparency) },
  }
}

export function refractionFactor(value: number) {
  return value <= 50 ? value / 50 : 1 + (value - 50) / 100
}

// Each surface supplies its own original alpha. Below midpoint, close 80% of
// the distance to opaque. Above it, panels give up only 15% of their tint.
export function materialFactors(material: StartMaterial, values: MaterialPreferences) {
  const transparency = material === 'solid' ? 50 : values[material].transparency
  const fade = Math.max(0, (transparency - 50) / 50)
  const cover = Math.max(0, (50 - transparency) / 50) * 0.8
  const blur = material === 'frosted' ? values.frosted.blur : 50
  const blurFactor = blur <= 50 ? blur / 50 : 1 + (blur - 50) * 0.015
  // Compensate for wallpaper detail when the user dials down the blur.
  const guard = 0.62 * Math.max(0, 1 - blurFactor)
  return {
    cover, weight: 1 - cover - fade, blurFactor,
    panelCover: guard + (1 - guard) * cover,
    panelWeight: (1 - guard) * (1 - cover - fade * 0.15),
    shadow: 1 - fade,
  }
}
