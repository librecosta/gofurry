import { useState, type Ref } from 'react'
import { Menu } from '@base-ui/react/menu'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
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

export function AccountTrigger({
  label,
  name,
  avatar,
  ref,
}: {
  ref?: Ref<HTMLButtonElement>
  label: string
  name: string
  avatar?: string
}) {
  return (
    <Menu.Trigger ref={ref} aria-label={label} className={styles.trigger}>
      <Avatar src={avatar} />
      <bdi>{name}</bdi>
      <CaretDownIcon size={14} />
    </Menu.Trigger>
  )
}
