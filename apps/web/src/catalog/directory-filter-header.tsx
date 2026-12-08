import type { Locale } from '../locale-path'
import { Button } from '../main/ui/actions'
import styles from './directory-filter-header.module.scss'

export const directoryFilterCopy = {
  en: { filters: 'Filters', reset: 'Reset', clear: 'Clear filters' },
  zh: { filters: '筛选条件', reset: '重置', clear: '清除筛选' },
}

export function DirectoryFilterHeader({ locale, active, onReset }: { locale: Locale; active: boolean; onReset: () => void }) {
  const m = directoryFilterCopy[locale]
  return <div className={styles.header}>
    <h2>{m.filters}</h2>
    <Button size="compact" variant="ghost" disabled={!active} onClick={onReset}>{m.reset}</Button>
  </div>
}
