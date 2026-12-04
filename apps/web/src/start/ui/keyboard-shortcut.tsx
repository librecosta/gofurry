import styles from './keyboard-shortcut.module.scss'

export function KeyboardShortcut({ keys }: { keys: readonly string[] }) {
  return <span className={styles.shortcut}>
    {keys.map((key, index) => <kbd key={index}>{key}</kbd>)}
  </span>
}
