import type { Locale } from '../locale-path'
import { Status } from '../main/ui/data-display'
import type { OperatingStatus } from './contracts'

export const operatingCopy = {
  en: {
    label: 'Operating status', available: 'Available', all: 'All sites',
    active: 'Active', suspended: 'Suspended', read_only: 'Read-only archive', closed: 'Closed',
    visitArchive: 'Visit archive', viewProfile: 'View profile', effective: 'Effective',
    historical: 'Historical observations',
  },
  zh: {
    label: '运营状态', available: '可用网站', all: '全部网站',
    active: '正常运营', suspended: '暂停运营', read_only: '只读存档', closed: '已闭站',
    visitArchive: '访问存档', viewProfile: '查看档案', effective: '生效于',
    historical: '历史观测',
  },
}

const tones = { suspended: 'warning', read_only: 'info', closed: 'neutral' } as const

export function SiteOperatingBadge({ status, locale, compact }: { status?: OperatingStatus; locale: Locale; compact?: boolean }) {
  if (!status || status === 'active') return null
  return <Status tone={tones[status]} variant={compact ? 'text' : 'soft'}>
    {compact && locale === 'en' && status === 'read_only' ? 'Read-only' : operatingCopy[locale][status]}
  </Status>
}
