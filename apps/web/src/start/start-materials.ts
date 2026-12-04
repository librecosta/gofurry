export const startMaterials = ['frosted', 'liquid', 'transparent', 'solid'] as const

export type StartMaterial = (typeof startMaterials)[number]

export function readStartMaterial(value: unknown): StartMaterial {
  return startMaterials.find(material => material === value) ?? 'frosted'
}
