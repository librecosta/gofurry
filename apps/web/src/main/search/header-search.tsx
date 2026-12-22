import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowElbowDownLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowElbowDownLeft'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import type { Locale } from '../../locale-path'
import { IconButton } from '../ui/actions'
import { SearchField } from '../ui/fields'
import { channelSearchHref, normalizeSearchQuery, searchChannels, searchCopy, searchHref, type CatalogSearch, type SearchUpdate } from './model'
import { siteQueryInputLimit } from './query'
import { SearchResultLink } from './results'
import styles from './search.module.scss'

const unavailable = { sites: { error: true }, games: { error: true } } as const

export function HeaderSearch({ locale, open, onOpenChange }: {
  locale: Locale; open: boolean; onOpenChange: (open: boolean) => void
}) {
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const [activeHref, setActiveHref] = useState<string>()
  const [response, setResponse] = useState<{ key: string; results: Partial<CatalogSearch> }>()
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const copy = searchCopy[locale]
  const q = normalizeSearchQuery(query)
  const key = locale + ':' + q
  const all = searchHref(q, locale)
  const expanded = open && q.length > 0
  const results = response?.key === key ? response.results : undefined
  const groups = searchChannels.map(channel => {
    const group = results?.[channel]
    return {
      channel, directory: channelSearchHref(channel, q, locale),
      items: group && 'items' in group ? group.items : [],
      status: !group ? copy.loading : 'error' in group ? copy.failed : group.items.length === 0 ? copy.empty : undefined,
    }
  })
  const options = groups.flatMap(group => [group.directory, ...group.items.map(item => item.href)]).concat(all)
  const active = expanded ? options.indexOf(activeHref ?? '') : -1
  const optionId = (href: string) => id + '-option-' + options.indexOf(href)

  useEffect(() => {
    if (!expanded) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      const results: Partial<CatalogSearch> = {}
      try {
        const url = '/search/suggestions?' + new URLSearchParams({ locale, q })
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok || !response.body) throw new Error('Search unavailable')
        let buffer = ''
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        try {
          for (;;) {
            const { value, done } = await reader.read()
            buffer += decoder.decode(value, { stream: !done })
            const lines = buffer.split('\n')
            buffer = done ? '' : lines.pop() ?? ''
            for (const line of lines) {
              if (!line) continue
              const { channel, result }: SearchUpdate = JSON.parse(line)
              results[channel] = result
            }
            if (controller.signal.aborted || done) break
            setResponse({ key, results: { ...results } })
          }
        } finally {
          await reader.cancel().catch(() => {})
          reader.releaseLock()
        }
      } catch {
        // Keep any group delivered before the connection failed.
      }
      if (!controller.signal.aborted) setResponse({ key, results: { ...unavailable, ...results } })
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [expanded, key, locale, q])

  useEffect(() => {
    if (open && window.matchMedia('(max-width: 767.98px)').matches) input.current?.focus()
  }, [open])

  useEffect(() => {
    if (active >= 0) document.getElementById(id + '-option-' + active)?.scrollIntoView({ block: 'nearest' })
  }, [active, id])

  useEffect(() => {
    if (!open) return
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setActiveHref(undefined)
        onOpenChange(false)
      }
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open, onOpenChange])

  function close() {
    setActiveHref(undefined)
    onOpenChange(false)
  }

  function optionProps(href: string) {
    return {
      role: 'option', id: optionId(href), tabIndex: -1,
      'aria-selected': expanded && options[active] === href,
      // Keep virtual focus on the search field until the native link is followed.
      onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
      onClick: close,
    }
  }

  return <div className={styles.search} ref={root} onBlur={event => {
    if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close()
  }}>
    <IconButton ref={trigger} className={styles.mobileTrigger} size="default" aria-label={copy.search} data-masthead-action=""
      aria-expanded={open} aria-controls={id + '-form'} onClick={() => open ? close() : onOpenChange(true)}>
      <MagnifyingGlassIcon />
    </IconButton>
    <form id={id + '-form'} className={styles.headerForm} data-open={open || undefined} role="search"
      action={searchHref('', locale)} onSubmit={event => {
        event.preventDefault()
        if (q) {
          close()
          void navigate({ href: options[active] ?? all })
        }
      }}>
      <SearchField className={styles.mastheadField} hideLabel label={copy.search} placeholder={copy.placeholder}
        clearLabel={copy.clear} inputRef={input} value={query} name="q" maxLength={siteQueryInputLimit} autoComplete="off"
        role="combobox" aria-expanded={expanded} aria-controls={expanded ? id : undefined}
        aria-autocomplete="list" aria-activedescendant={active >= 0 ? optionId(options[active]) : undefined}
        onFocus={() => onOpenChange(true)} onClick={() => onOpenChange(true)}
        onValueChange={next => { setQuery(next); setActiveHref(undefined); onOpenChange(true) }}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) {
            event.preventDefault()
            event.stopPropagation()
            close()
            if (window.matchMedia('(max-width: 767.98px)').matches) trigger.current?.focus()
          }
          if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && q) {
            event.preventDefault()
            onOpenChange(true)
            const direction = event.key === 'ArrowDown' ? 1 : -1
            const index = active === -1 ? (direction === 1 ? 0 : options.length - 1) : (active + direction + options.length) % options.length
            setActiveHref(options[index])
          }
        }} />
      {expanded && <div id={id} className={styles.suggestions} role="listbox" aria-label={copy.title}>
        {groups.map(({ channel, directory, items, status }) => <div key={channel} role="group" aria-label={copy[channel]}
          className={styles.suggestionGroup}>
          <div className={styles.groupHeader}>
            <span className={styles.groupLabel}>{copy[channel]}</span>
            <Link className={styles.groupLink} to={directory.split('?')[0]} href={directory} {...optionProps(directory)}>
              {channel === 'sites' ? copy.allSites : copy.allGames}<ArrowRightIcon size={12} aria-hidden="true" />
            </Link>
          </div>
          {status && <p className={styles.groupStatus} role="status">{status}</p>}
          {items.map(item => <SearchResultLink key={item.href} item={item} channel={channel} locale={locale} {...optionProps(item.href)} />)}
        </div>)}
        <Link className={styles.allLink} to={searchHref('', locale)} href={all} {...optionProps(all)}>{copy.all}<ArrowElbowDownLeftIcon size={16} aria-hidden="true" /></Link>
      </div>}
    </form>
  </div>
}
