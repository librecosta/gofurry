import type { ReactNode } from 'react'
import { Tabs } from '@base-ui/react/tabs'
import { motion } from 'motion/react'
import { useStartMotion } from './motion'
import styles from './tabs.module.scss'

export function StartTabsList({ label, value, items }: {
  label: string; value: string; items: readonly { value: string; label: ReactNode; disabled?: boolean }[]
}) {
  const transition = useStartMotion(0.3)
  const selected = items.findIndex(item => item.value === value)
  return <Tabs.List aria-label={label} activateOnFocus className={styles.tabs}
    style={{ gridTemplateColumns: 'repeat(' + items.length + ', minmax(0, 1fr))' }}>
    {selected >= 0 && <motion.span aria-hidden="true" className={styles.tabSelection} initial={false}
      style={{ width: 'calc((100% - 4px) / ' + items.length + ')' }}
      animate={{ x: selected * 100 + '%' }} transition={transition} />}
    {items.map(item => <Tabs.Tab key={item.value} value={item.value} disabled={item.disabled} className={styles.tab}>{item.label}</Tabs.Tab>)}
  </Tabs.List>
}
