import { Button as BaseButton } from '@base-ui/react/button'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type CSSProperties,
  type ReactNode,
} from 'react'
import type { Locale } from '../../i18n/preferences'
import { IconButton } from '../actions/Actions'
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
  renderMemberDetails?: (member: AvatarMember) => ReactNode
}

// Pass the Popover trigger props and ref through to the same tooltip button.
function NamedFace(props: ComponentPropsWithRef<'button'> & { 'aria-label': string }) {
  return (
    <Tooltip
      label={props['aria-label']}
      disabled={props['aria-expanded'] === true || props['aria-expanded'] === 'true'}
    >
      <BaseButton {...props} />
    </Tooltip>
  )
}

function MemberRow({
  member,
  onMemberClick,
  showDetails,
}: {
  member: AvatarMember
  onMemberClick?: AvatarGroupProps['onMemberClick']
  showDetails?: (id: string) => void
}) {
  const Row = showDetails ? BaseButton : PopoverClose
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
      {onMemberClick || showDetails ? (
        <Row
          aria-label={member.name}
          aria-description={member.subtitle}
          data-member={member.id}
          className={styles.row}
          onClick={event => {
            event.stopPropagation()
            onMemberClick?.(member)
            showDetails?.(member.id)
          }}
        >
          {content}
        </Row>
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
  renderMemberDetails,
}: AvatarGroupProps) {
  const group = useRef<HTMLDivElement>(null)
  const focused = useRef<HTMLElement | null>(null)
  const limit = Math.max(1, Math.floor(maxVisible))
  const rest = members.slice(limit)
  const zh = locale === 'zh'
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
        className={styles.group}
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
          if (!onMemberClick && !renderMemberDetails)
            return (
              <Tooltip label={member.name} key={member.id}>
                <span role="img" className={styles.face} aria-label={member.name}>
                  {image}
                </span>
              </Tooltip>
            )
          const face = (
            <NamedFace
              key={member.id}
              type="button"
              className={styles.face}
              aria-label={member.name}
              onClick={event => {
                event.stopPropagation()
                onMemberClick?.(member)
              }}
            >
              {image}
            </NamedFace>
          )
          return renderMemberDetails ? (
            <Popover
              key={member.id}
              aria-label={member.name}
              trigger={face}
              size="sm"
              align="center"
              initialFocus={false}
            >
              {renderMemberDetails(member)}
            </Popover>
          ) : (
            face
          )
        })}
        {rest.length > 0 && (
          <OtherMembers
            members={rest}
            zh={zh}
            onMemberClick={onMemberClick}
            renderMemberDetails={renderMemberDetails}
          />
        )}
      </div>
    </TooltipProvider>
  )
}

function OtherMembers({
  members,
  zh,
  onMemberClick,
  renderMemberDetails,
}: Pick<AvatarGroupProps, 'members' | 'onMemberClick' | 'renderMemberDetails'> & { zh: boolean }) {
  const title = zh ? '其余成员' : 'More members'
  const close = zh ? '关闭' : 'Close'
  const back = zh ? '返回' : 'Back'
  const count = members.length.toLocaleString(zh ? 'zh' : 'en')
  const more = zh
    ? '查看其余 ' + count + ' 位成员'
    : 'Show ' + count + (members.length === 1 ? ' more member' : ' more members')
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [detailId, setDetailId] = useState<string>()
  const detail =
    renderMemberDetails && detailId !== undefined ? members.find(member => member.id === detailId) : undefined
  const details = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const previous = useRef<{ id: string; top: number } | null>(null)

  function inspect(id: string) {
    previous.current = { id, top: list.current?.scrollTop ?? 0 }
    setDetailId(id)
  }
  useLayoutEffect(() => {
    if (detail) {
      details.current?.focus({ preventScroll: true })
      return
    }
    // The member may have disappeared while its details were open.
    if (detailId !== undefined) setDetailId(undefined)
    const saved = previous.current
    const viewport = list.current
    if (!saved || !viewport) return
    previous.current = null
    viewport.scrollTop = saved.top
    const row = viewport.querySelector<HTMLButtonElement>('[data-member="' + CSS.escape(saved.id) + '"]')
    const target = row ?? viewport.closest('[role=dialog]')?.querySelector('button')
    target?.focus({ preventScroll: true })
  }, [detail?.id, detailId])

  return (
    <Popover
      open={open}
      onKeyDownCapture={event => {
        // Label hints belong to this view. Escape removes them with it, never both views.
        if (
          event.key !== 'Escape' ||
          event.nativeEvent.isComposing ||
          !(event.target instanceof Element) ||
          !event.currentTarget.contains(event.target) ||
          event.target.closest('[role=dialog]') !== event.currentTarget
        )
          return
        event.stopPropagation()
        event.preventDefault()
        if (detail) setDetailId(undefined)
        else setOpen(false)
      }}
      title={detail ? (zh ? '成员信息' : 'Member details') : title}
      headerActions={
        detail && (
          <>
            <Tooltip label={back}>
              <IconButton size="xs" aria-label={back} onClick={() => setDetailId(undefined)}>
                <ArrowLeftIcon />
              </IconButton>
            </Tooltip>
            <Tooltip label={close}>
              <PopoverClose
                aria-label={close}
                render={
                  <IconButton size="xs" aria-label={close}>
                    <XIcon />
                  </IconButton>
                }
              />
            </Tooltip>
          </>
        )
      }
      onOpenChange={next => {
        if (next) {
          previous.current = null
          setDetailId(undefined)
        }
        setOpen(next)
      }}
      onOpenChangeComplete={visible => {
        // Blank space in a ScrollArea can take focus on pointer-down. Respect other controls.
        const active = document.activeElement
        if (!visible && active?.matches('[role="region"][tabindex="-1"]') && active.contains(trigger.current))
          trigger.current?.focus({ preventScroll: true })
      }}
      closeLabel={detail ? undefined : close}
      trigger={
        <BaseButton
          type="button"
          ref={trigger}
          aria-label={more}
          className={styles.face + ' ' + styles.more}
          onClick={event => event.stopPropagation()}
        >
          <span>{members.length > 99 ? '99+' : '+' + members.length}</span>
        </BaseButton>
      }
    >
      {detail && renderMemberDetails ? (
        <div ref={details} tabIndex={-1}>
          {renderMemberDetails(detail)}
        </div>
      ) : (
        <ScrollArea ref={list} label={title} className={styles.scroll}>
          <div className={styles.members}>
            {members.map(member => (
              <MemberRow
                key={member.id}
                member={member}
                onMemberClick={onMemberClick}
                showDetails={renderMemberDetails ? inspect : undefined}
              />
            ))}
          </div>
        </ScrollArea>
      )}
    </Popover>
  )
}
