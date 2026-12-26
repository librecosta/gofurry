import type { ReactNode } from 'react'
import styles from './Gallery.module.scss'
const semantics = [
  'canvas surface sidebar elevated overlay',
  'text text-secondary text-muted text-disabled text-inverse link',
  'border border-subtle divider focus',
  'control-border control-hover-border control-focus-border drop-target drop-invalid',
  'hover active selected disabled accent accent-foreground',
  'danger warning success info',
]

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.group}>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

export function LegacyColors({ zh }: { zh: boolean }) {
  const labels = zh
    ? ['背景与表面', '文字', '边界与焦点', '控件与拖放', '交互状态', '反馈']
    : ['Surfaces', 'Text', 'Borders & focus', 'Controls & drop targets', 'Interaction', 'Feedback']
  return semantics.map((line, i) => (
    <Group key={line} title={labels[i]}>
      <div className={styles.swatches}>
        {line.split(' ').map(name => (
          <div key={name}>
            <div className={styles.swatch} style={{ background: 'var(--' + name + ')' }} />
            <code>--{name}</code>
          </div>
        ))}
      </div>
    </Group>
  ))
}
