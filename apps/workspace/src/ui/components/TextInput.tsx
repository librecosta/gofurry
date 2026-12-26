import type { ComponentProps } from 'react'
import styles from './TextInput.module.scss'
export function TextInput(props: ComponentProps<'input'>) {
  return <input type="text" {...props} className={styles.input} />
}
