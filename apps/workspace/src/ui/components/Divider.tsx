import styles from './Divider.module.scss'

export function Divider({
  orientation = 'horizontal',
  subtle,
  decorative,
}: {
  orientation?: 'horizontal' | 'vertical'
  subtle?: boolean
  decorative?: boolean
}) {
  return (
    <hr
      className={styles.divider}
      aria-hidden={decorative || undefined}
      aria-orientation={orientation === 'vertical' ? orientation : undefined}
      data-subtle={subtle || undefined}
    />
  )
}
