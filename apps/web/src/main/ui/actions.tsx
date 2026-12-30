import { useContext, type ComponentPropsWithRef, type ReactNode } from 'react'
import { createLink } from '@tanstack/react-router'
import { Button as BaseButton } from '@base-ui/react/button'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/ssr/CircleNotch'
import { isLocalPath } from '../../external-url'
import { ContentAccess, RestrictedActions } from '../content-context'
import { externalURL } from '../../external-url'
import { ExternalLink } from '../../external-links'
import { cx } from '../../styles/classes'
import styles from './actions.module.scss'

type ActionSize = 'compact' | 'default' | 'large'
type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: ActionSize
  icon?: ReactNode
  loading?: boolean
  hideLabelOnSmallScreens?: boolean
}

export function Button({
  variant = 'primary', size = 'default', icon, loading, hideLabelOnSmallScreens, disabled, type = 'button', className, children, ...props
}: ButtonProps) {
  return <BaseButton {...props} type={type} disabled={disabled || loading} focusableWhenDisabled={loading && !disabled}
    aria-busy={loading || undefined}
    className={cx(styles.action, styles.button, styles[size], styles[variant], hideLabelOnSmallScreens && styles.hideLabelOnSmallScreens, className)}>
    {loading ? <span className={styles.icon} aria-hidden="true"><CircleNotchIcon className={styles.spinner} /></span>
      : icon && <span className={styles.icon} aria-hidden="true">{icon}</span>}
    {hideLabelOnSmallScreens ? <span className={styles.buttonLabel}>{children}</span> : children}
  </BaseButton>
}

function ActionAnchor({ share, ...props }: ComponentPropsWithRef<'a'> & { share?: boolean }) {
  const restricted = useContext(RestrictedActions)
  const unlock = useContext(ContentAccess)
  const { href } = props
  const email = !props.target && !props.rel && href?.startsWith('mailto:')
  if (!href || share || email || isLocalPath(href) || href.startsWith('#')) return <a {...props} />
  if (restricted) {
    const destination = externalURL(href)
    if (!destination) return null
    return <button type="button" className={props.className} aria-label={props['aria-label']}
      disabled={!unlock} onClick={event => unlock?.(event.currentTarget, destination)}>{props.children}</button>
  }
  return <ExternalLink {...props} />
}

export function ButtonLink({ size = 'default', variant = 'primary', className, ...props }:
  ComponentPropsWithRef<'a'> & { href: string; size?: ActionSize; variant?: 'primary' | 'secondary' | 'ghost' }) {
  return <ActionAnchor {...props} className={cx(styles.action, styles.button, styles[size], styles[variant], className)} />
}

type IconButtonProps = ComponentPropsWithRef<'button'> & {
  'aria-label': string
  size?: ActionSize
  variant?: 'ghost' | 'soft'
  selected?: boolean
}

export function IconButton({
  variant = 'ghost', size = 'compact', selected, type = 'button', className, children, ...props
}: IconButtonProps) {
  return <BaseButton {...props} type={type} aria-pressed={selected}
    className={cx(styles.action, styles.iconButton, styles[size], variant === 'soft' ? styles.secondary : styles.ghost, className)}>
    <span className={styles.icon} aria-hidden="true">{children}</span>
  </BaseButton>
}

export function IconLink({ size = 'compact', className, children, ...props }:
  ComponentPropsWithRef<'a'> & { href: string; share?: boolean; 'aria-label': string; size?: ActionSize }) {
  return <ActionAnchor {...props} className={cx(styles.action, styles.iconButton, styles[size], styles.ghost, className)}>
    <span className={styles.icon} aria-hidden="true">{children}</span>
  </ActionAnchor>
}

export function Link({ variant = 'body', className, children, leadingIcon, externalIcon, ...props }:
  ComponentPropsWithRef<'a'> & {
    variant?: 'body' | 'section' | 'external' | 'footer'
    leadingIcon?: ReactNode
    externalIcon?: boolean
  }) {
  const animated = variant === 'section' || variant === 'footer'
  return <ActionAnchor {...props} className={cx(styles.link, variant !== 'body' && styles[variant], className)}>
    {leadingIcon}
    {animated ? <span className={styles.linkLabel}>{children}</span> : children}
    {variant === 'external' || externalIcon ? <ArrowUpRightIcon className={styles.linkIcon} aria-hidden="true" />
      : variant === 'section' && <ArrowRightIcon className={styles.linkIcon} aria-hidden="true" />}
  </ActionAnchor>
}

export const InternalLink = createLink(Link)
