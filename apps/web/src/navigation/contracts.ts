// The product owns this fixed taxonomy. The API returns counts and labels,
// while D2-B owns presentation. The catalog browser fixture verifies parity.
export const categoryCodes = [
  'community', 'gallery', 'literature', 'resources',
  'marketplace', 'knowledge', 'gaming', 'events',
] as const

export const operatingStatuses = ['active', 'read_only', 'suspended', 'closed'] as const
export type OperatingStatus = typeof operatingStatuses[number]
export const operatingFilters = ['available', 'all', ...operatingStatuses] as const
export type OperatingFilter = typeof operatingFilters[number]

export function operatingStatus(value: unknown): OperatingStatus {
  return operatingStatuses.find(status => status === value) ?? 'active'
}
