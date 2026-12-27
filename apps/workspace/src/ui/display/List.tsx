import { Button as BaseButton } from '@base-ui/react/button'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { useId, type MouseEventHandler, type ReactNode, type HTMLAttributes } from 'react'
import { IconButton } from '../actions/Actions'
import { Spinner } from '../feedback/Loading'
import { ContextMenu, Menu } from '../floating/Menu'
import { Tooltip, TooltipProvider } from '../floating/Tooltip'
import { useClippedLabel } from '../navigation/useClippedLabel'
import styles from './List.module.scss'

type Size = 'sm' | 'md' | 'lg'
export type ListProps = {
  size?: Size
  children?: ReactNode
  'aria-label'?: string
  'aria-labelledby'?: string
}

export function List({ size = 'md', children, ...labels }: ListProps) {
  return (
    <TooltipProvider>
      <ul role="list" className={styles.list} data-size={size} {...labels}>
        {children}
      </ul>
    </TooltipProvider>
  )
}

type Primary =
  | {
      href: string
      linkProps?: Omit<HTMLAttributes<HTMLAnchorElement>, 'children' | 'className' | 'role'>
      buttonProps?: never
      onClick?: never
      'aria-pressed'?: never
    }
  | { href?: never; linkProps?: never; buttonProps?: never; onClick?: never; 'aria-pressed'?: never }
  | {
      href?: never
      linkProps?: never
      buttonProps?: Omit<
        HTMLAttributes<HTMLButtonElement>,
        'onClick' | 'children' | 'className' | 'aria-pressed'
      >
      onClick: MouseEventHandler<HTMLButtonElement>
      'aria-pressed'?: boolean
    }

type End =
  { trailing?: ReactNode; menu?: never } | { menu: { label: string; children: ReactNode }; trailing?: never }

export type ListItemProps = Primary &
  End & {
    title: string
    description?: string
    size?: Size
    wrap?: boolean
    selection?: ReactNode
    leading?: ReactNode
    metadata?: ReactNode
    selected?: boolean
    disabled?: boolean
    loading?: boolean
  }

function Caption({
  text,
  wrap,
  secondary,
  id,
}: {
  text: string
  wrap?: boolean
  secondary?: boolean
  id?: string
}) {
  const [ref, clipped] = useClippedLabel(text, wrap)
  const span = (
    <span id={id} ref={ref} className={secondary ? styles.description : styles.title}>
      {text}
    </span>
  )
  return wrap ? (
    span
  ) : (
    <Tooltip label={text} disabled={!clipped}>
      {span}
    </Tooltip>
  )
}

export function ListItem({
  title,
  buttonProps,
  linkProps,
  description,
  size,
  wrap,
  leading,
  selection,
  metadata,
  trailing,
  menu,
  selected,
  disabled,
  loading,
  href,
  onClick,
  'aria-pressed': pressed,
}: ListItemProps) {
  const hint = useId()
  const interactive = href !== undefined || !!onClick
  const blocked = disabled || loading
  const content = (
    <>
      {leading && (
        <span className={styles.leading} aria-hidden="true">
          {leading}
        </span>
      )}
      <span className={styles.copy}>
        <Caption text={title} wrap={wrap} />
        {description && <Caption text={description} wrap={wrap} secondary id={hint} />}
      </span>
    </>
  )
  const main = {
    className: styles.main,
    'aria-label': title,
    'aria-describedby': description ? hint : undefined,
  }
  const body =
    href !== undefined ? (
      <a
        {...(!blocked && linkProps)}
        {...main}
        href={blocked ? undefined : href}
        role={blocked ? 'link' : undefined}
        aria-disabled={blocked || undefined}
      >
        {content}
      </a>
    ) : onClick ? (
      <BaseButton
        {...buttonProps}
        {...main}
        type="button"
        onClick={onClick}
        aria-pressed={pressed}
        disabled={blocked}
        focusableWhenDisabled={loading && !disabled}
      >
        {content}
      </BaseButton>
    ) : (
      <div className={styles.main}>{content}</div>
    )

  return (
    <li
      className={styles.item}
      data-size={size}
      data-wrap={wrap || undefined}
      data-selected={selected || undefined}
      data-interactive={(interactive && !blocked) || undefined}
      data-disabled={disabled || undefined}
      aria-busy={loading || undefined}
    >
      {selection && <div className={styles.control}>{selection}</div>}
      {menu && interactive && !blocked ? (
        <ContextMenu label={menu.label} trigger={body}>
          {menu.children}
        </ContextMenu>
      ) : (
        body
      )}
      {metadata != null && <div className={styles.meta}>{metadata}</div>}
      {loading !== undefined && <span className={styles.busy}>{loading && <Spinner />}</span>}
      {menu ? (
        <Menu
          align="end"
          label={menu.label}
          trigger={
            <IconButton size="sm" className={styles.more} aria-label={menu.label} disabled={disabled}>
              <DotsThreeIcon weight="bold" />
            </IconButton>
          }
        >
          {menu.children}
        </Menu>
      ) : (
        trailing && <div className={styles.control}>{trailing}</div>
      )}
    </li>
  )
}
