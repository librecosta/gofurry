import { useState } from 'react'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import styles from './Identity.module.scss'

export function Avatar({ src }: { src?: string }) {
  const [broken, setBroken] = useState<string>()
  return (
    <span className={styles.avatar}>
      {src && src !== broken ? (
        <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBroken(src)} />
      ) : (
        <UserIcon weight="fill" aria-hidden />
      )}
    </span>
  )
}
