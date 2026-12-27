import { Button as BaseButton } from '@base-ui/react/button'
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { Locale } from '../../i18n/preferences'
import { ScrollArea } from '../components/ScrollArea'
import { Popover, PopoverClose } from '../floating/Popover'
import { Tooltip, TooltipProvider } from '../floating/Tooltip'
import { useClippedLabel } from '../navigation/useClippedLabel'
import { Avatar, avatarSizes, type AvatarProps, type AvatarSize } from './Avatar'
import styles from './Avatar.module.scss'

export type AvatarMember = Pick<AvatarProps, 'avatar' | 'anonymous'> & {
  id: string
  name: string
  subtitle?: string
}

export type AvatarGroupProps = {
  members: readonly AvatarMember[]
  label: string
  size?: AvatarSize
  maxVisible?: number
  locale?: Locale
  onMemberClick?: (member: AvatarMember) => void
  className?: string
}

function MemberRow({
  member,
  onMemberClick,
}: {
  member: AvatarMember
  onMemberClick?: AvatarGroupProps['onMemberClick']
}) {
  const [caption, clipped] = useClippedLabel(member.name)
  const content = (
    <>
      <Avatar avatar={member.avatar} anonymous={member.anonymous} />
      <span className={styles.identity}>
        <span className={styles.name} ref={caption} dir="auto">
          {member.name}
        </span>
        {member.subtitle && (
          <span className={styles.subtitle} dir="auto">
            {member.subtitle}
          </span>
        )}
      </span>
    </>
  )
  return (
    <Tooltip label={member.name} disabled={!clipped}>
      {onMemberClick ? (
        <PopoverClose
          aria-label={member.name}
          aria-description={member.subtitle}
          className={styles.row}
          onClick={() => onMemberClick(member)}
        >
          {content}
        </PopoverClose>
      ) : (
        <div className={styles.row}>{content}</div>
      )}
    </Tooltip>
  )
}

export function AvatarGroup({
  members,
  label,
  size = 'md',
  maxVisible = members.length,
  locale = 'en',
  onMemberClick,
  className,
}: AvatarGroupProps) {
  const group = useRef<HTMLDivElement>(null)
  const focused = useRef<HTMLElement | null>(null)
  const limit = Math.max(1, Math.floor(maxVisible))
  const rest = members.slice(limit)
  const zh = locale === 'zh'
  const title = zh ? '其余成员' : 'More members'
  const count = rest.length.toLocaleString(locale)
  const more = zh
    ? '查看其余 ' + count + ' 位成员'
    : 'Show ' + count + (rest.length === 1 ? ' more member' : ' more members')

  // A changing member list can remove a focused member or retire the +N trigger.
  useLayoutEffect(() => {
    if (!focused.current || focused.current.isConnected) return
    focused.current = null
    if (document.activeElement === document.body && group.current) {
      const target = group.current.querySelector('button:last-of-type') ?? group.current
      if (target instanceof HTMLElement) target.focus({ preventScroll: true })
    }
  })
  if (!members.length) return null
  return (
    <TooltipProvider>
      <div
        role="group"
        aria-label={label}
        ref={group}
        className={[styles.group, className].filter(Boolean).join(' ')}
        data-size={size}
        style={{ '--diameter': avatarSizes[size] + 'px' } as CSSProperties}
        tabIndex={-1}
        onFocus={event => {
          focused.current = event.target
        }}
        onBlur={event => {
          if (event.relatedTarget) focused.current = null
        }}
      >
        {members.slice(0, limit).map(member => {
          const image = <Avatar size={size} avatar={member.avatar} anonymous={member.anonymous} />
          return (
            <Tooltip label={member.name} key={member.id}>
              {onMemberClick ? (
                <BaseButton
                  type="button"
                  className={styles.face}
                  aria-label={member.name}
                  onClick={() => onMemberClick(member)}
                >
                  {image}
                </BaseButton>
              ) : (
                <span role="img" className={styles.face} aria-label={member.name}>
                  {image}
                </span>
              )}
            </Tooltip>
          )
        })}
        {rest.length > 0 && (
          <Popover
            title={title}
            closeLabel={zh ? '关闭' : 'Close'}
            trigger={
              <BaseButton type="button" aria-label={more} className={styles.face + ' ' + styles.more}>
                <span>{rest.length > 99 ? '99+' : '+' + rest.length}</span>
              </BaseButton>
            }
          >
            <ScrollArea label={title} className={styles.scroll}>
              <div className={styles.members}>
                {rest.map(member => (
                  <MemberRow key={member.id} member={member} onMemberClick={onMemberClick} />
                ))}
              </div>
            </ScrollArea>
          </Popover>
        )}
      </div>
    </TooltipProvider>
  )
}
