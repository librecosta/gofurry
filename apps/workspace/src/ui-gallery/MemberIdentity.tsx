import { Avatar } from '../ui/display/Avatar'
import type { AvatarMember } from '../ui/display/AvatarGroup'
import { Popover } from '../ui/floating/Popover'
import styles from './MemberIdentity.module.scss'

export function memberIdentity(member: AvatarMember) {
  return (
    <div className={styles.summary}>
      <Avatar size="lg" avatar={member.avatar} anonymous={member.anonymous} />
      <div>
        <div dir="auto">{member.name}</div>
        {!member.anonymous && member.subtitle && <span dir="auto">{member.subtitle}</span>}
      </div>
    </div>
  )
}

export function AuthorIdentity({ member }: { member: AvatarMember }) {
  return (
    <Popover
      size="sm"
      aria-label={member.name}
      align="end"
      trigger={
        <button type="button" className={styles.author} onClick={event => event.stopPropagation()}>
          <Avatar size="sm" avatar={member.avatar} anonymous={member.anonymous} />
          <span dir="auto">{member.name}</span>
        </button>
      }
    >
      {memberIdentity(member)}
    </Popover>
  )
}
