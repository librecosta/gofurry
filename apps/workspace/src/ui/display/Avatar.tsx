import {
  Avatar as AccountAvatar,
  AvatarFrame,
  type AvatarImages,
  type AvatarShape,
} from '@gofurry/account/avatar'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import styles from './Avatar.module.scss'

export const avatarSizes = { xs: 20, sm: 24, md: 32, lg: 40, xl: 56, '2xl': 80 } as const
export type AvatarSize = keyof typeof avatarSizes
export type AvatarProps = {
  size?: AvatarSize
  shape?: AvatarShape
  /** Omit when the owner is named alongside the avatar. */
  alt?: string
  avatar?: AvatarImages | null
  anonymous?: boolean
  /** The caller is still resolving the identity. Image loading is handled automatically. */
  loading?: boolean
}

export function Avatar({ size = 'md', shape, avatar, alt, anonymous, loading }: AvatarProps) {
  const frame = { size: avatarSizes[size], shape, alt, className: styles.avatar }
  if (loading) return <AvatarFrame {...frame} />
  if (anonymous)
    return (
      <AvatarFrame {...frame}>
        <UserIcon aria-hidden="true" />
      </AvatarFrame>
    )
  return <AccountAvatar {...frame} avatar={avatar} />
}
