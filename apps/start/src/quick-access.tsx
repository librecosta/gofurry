import { canCreateShortcut } from './shortcut-id'
import { AcrylicInput } from './ui/controls'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { AnimatePresence, motion, Reorder, useDragControls, type PanInfo } from 'motion/react'
import { Dialog } from '@base-ui/react/dialog'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { GlobeIcon } from '@phosphor-icons/react/dist/csr/Globe'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { useWidgets } from './widget-state'
import { useStartPreferences } from './preferences'
import { quickLayout, type WorkspaceBounds } from './quick-layout'
import { useStartMotion } from './ui/motion'
import { cx } from './styles/classes'
import { useQuickAccess, siteKey, siteURL, siteLimit, type QuickSite } from './quick-access-data'
import { useQuickMessages } from './quick-access-messages'
import { useStartSurface } from './ui/start-material'
import { StartTooltip, StartContextMenu, StartMenuItem, StartMenuSeparator } from './ui/overlays'
import { useStartToast } from './ui/toast'
import { SortableAction, SortableHandle, SortableMoves } from './ui/sortable-list'
import { moveSortableItem, type SortDirection } from './ui/sort-order'
import sortable from './ui/sortable-list.module.scss'
import settings from './ui/overlays.module.scss'
import controls from './ui/controls.module.scss'
import styles from './quick-access.module.scss'

function SiteIcon({ url }: { url: string }) {
  const glass = useStartSurface('quick-icon')
  const { preview } = useQuickAccess()
  const parsed = siteURL(url)!
  const hostname = parsed.hostname.replace(/\.$/, '')
  // Only public-looking DNS hostnames go to the third party. IP literals,
  // single-label hosts and local/reserved namespaces use the site's icon only.
  const publicHost = hostname.length <= 253 && hostname.split('.').length > 1
    && hostname.split('.').every(label => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label))
    && /\.[a-z][a-z\d-]+$/i.test(hostname)
    && !/(?:^|\.)(?:localhost|localdomain|local|internal|intranet|lan|home|corp|private|test|invalid|example|onion|alt|arpa)$/.test(hostname)
    && !/(?:^|\.)example\.(?:com|net|org)$/.test(hostname)
  const sources = [...(publicHost ? [`https://a.favicon.im/${encodeURIComponent(hostname)}?larger=true&throw-error-on-404=true`] : []), new URL('/favicon.ico', parsed).href]
  const [attempt, setAttempt] = useState({ index: 0, loaded: false })
  const source = preview ? undefined : sources[attempt.index]
  const next = () => setAttempt(current => current.index === attempt.index ? { index: current.index + 1, loaded: false } : current)
  return <span {...glass.props} className={cx(styles.icon, glass.className)} data-quick-brand={attempt.loaded || undefined} aria-hidden="true">
    {glass.binding}
    {!attempt.loaded && <GlobeIcon size={32} weight="light" />}
    {source && <img key={source} src={source} alt="" width={34} height={34} loading="lazy" decoding="async" referrerPolicy="no-referrer"
      style={{ visibility: attempt.loaded ? 'visible' : 'hidden' }} onLoad={event => {
        void event.currentTarget.decode().then(() => setAttempt(current => current.index === attempt.index ? { ...current, loaded: true } : current), next)
      }} onError={next} />}
  </span>
}

export function QuickAccess({ bounds }: { bounds: WorkspaceBounds }) {
  const prefs = useStartPreferences(), bar = useWidgets()
  const { sites } = useQuickAccess()
  const m = useQuickMessages()
  const [manager, setManager] = useState<QuickSite | null | false>(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const transition = useStartMotion(0.2)
  const add = sites.length < siteLimit && (!sites.length || prefs.showAdd)
  const count = sites.length + Number(add)
  const layout = quickLayout(bounds, prefs, bar, count)
  const { capacity, cols, rows, tileWidth, tileHeight, gap, rowGap, vertical } = layout
  const [anchor, setAnchor] = useState(0)
  const pages = Math.ceil(count / capacity)
  const page = Math.min(pages - 1, Math.floor(anchor / capacity))
  const start = page * capacity
  const dotCount = Math.min(pages, layout.inlinePager ? 3 : Math.max(3, Math.min(7, Math.floor(layout.gridWidth / 16))))
  const firstDot = Math.max(0, Math.min(page - Math.floor(dotCount / 2), pages - dotCount))
  const glass = useStartSurface('quick-icon', add && page === pages - 1)
  const container = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [direction, setDirection] = useState(1)
  const lastWheel = useRef({ time: -Infinity, direction: 0 })
  useEffect(() => { if (anchor >= count) setAnchor(start) }, [anchor, count, start])

  function go(next: number) {
    if (next < 0 || next >= pages || next === page) return
    setDirection(Math.sign(next - page))
    if (container.current?.contains(document.activeElement)) container.current.focus({ preventScroll: true })
    setAnchor(next * capacity)
  }
  useEffect(() => {
    if (pages < 2) return
    const node = container.current!
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      if (!delta) return
      const direction = Math.sign(delta), next = page + direction
      if (next < 0 || next >= pages) return
      event.preventDefault()
      const time = performance.now()
      const inertia = direction === lastWheel.current.direction && time - lastWheel.current.time < 150
      lastWheel.current = { time, direction }
      if (!inertia) go(next)
    }
    function swipe(event: TouchEvent) {
      if (!touch.current || !event.cancelable || event.touches.length !== 1) return
      const point = event.touches[0]
      // A native fling can swallow the next tap even after our page settles.
      if (Math.abs(point.clientX - touch.current.x) > Math.max(8, Math.abs(point.clientY - touch.current.y))) {
        event.preventDefault()
      }
    }
    node.addEventListener('wheel', wheel, { passive: false })
    node.addEventListener('touchmove', swipe, { passive: false })
    return () => {
      node.removeEventListener('wheel', wheel)
      node.removeEventListener('touchmove', swipe)
    }
  }, [page, pages, capacity])

  return <>
    <div ref={container} data-quick-access data-paged={pages > 1 || undefined} data-compact={layout.compact || undefined}
      data-inline-pager={layout.inlinePager || undefined} className={styles.area} role="group" aria-label={m.quick} tabIndex={-1}
      style={{ left: layout.x, top: layout.y, width: layout.gridWidth, height: layout.boxHeight,
        '--icon': prefs.quickSize + 'px', '--label': (prefs.quickSize === 36 ? 10 : prefs.quickSize === 56 ? 12 : 11) + 'px',
      } as React.CSSProperties}
      onKeyDown={event => {
        if (!event.currentTarget.contains(event.target as Node) || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented || pages < 2) return
        const keys: Record<string, number> = { ArrowLeft: page - 1, ArrowRight: page + 1, PageUp: page - 1, PageDown: page + 1, Home: 0, End: pages - 1 }
        if (Object.prototype.hasOwnProperty.call(keys, event.key)) { event.preventDefault(); go(keys[event.key]) }
      }}
      // Capture before the site context menu consumes touchstart for long press.
      onTouchStartCapture={event => {
        const { touches } = event
        touch.current = pages > 1 && touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null
      }}
      onTouchCancelCapture={() => { touch.current = null }}
      onTouchEnd={event => {
        if (!touch.current) return
        const point = event.changedTouches[0], dx = point.clientX - touch.current.x
        if (Math.abs(dx) > Math.max(36, Math.abs(point.clientY - touch.current.y))) {
          if (event.cancelable) event.preventDefault()
          go(page - Math.sign(dx))
        }
        touch.current = null
      }}>
      <motion.div key={start} className={styles.grid} data-quick-page={page + 1}
        initial={{ opacity: 0, x: direction * 10 }} animate={{ opacity: 1, x: 0 }} transition={transition}
        style={{ gridAutoFlow: vertical ? 'column' : 'row', columnGap: gap, rowGap,
          gridTemplateColumns: 'repeat(' + cols + ', ' + tileWidth + 'px)',
          gridTemplateRows: 'repeat(' + rows + ', ' + tileHeight + 'px)' }}>
        {sites.slice(start, start + capacity).map(site =>
          <SiteEntry key={site.id} site={site} edit={() => setManager(site)} showName={prefs.showNames} />)}
        {add && page === pages - 1 && <button ref={trigger} data-quick-manage type="button" aria-label={m.title}
          className={styles.tile} onClick={() => setManager(null)}>
          <span {...glass.props} className={cx(styles.icon, glass.className)}><PlusIcon size={30} weight="light" aria-hidden="true" /></span>
          {glass.binding}
        </button>}
      </motion.div>
      {pages > 1 && <div className={styles.dots}>
        {Array.from({ length: dotCount }, (_, i) => firstDot + i).map(i =>
          <button key={i} type="button" aria-label={m.page.replace('{n}', String(i + 1))}
            aria-current={page === i ? 'page' : undefined} onClick={() => go(i)} />)}
      </div>}
    </div>
    <QuickDialog open={manager !== false} close={() => setManager(false)} trigger={trigger} initial={manager || undefined} />
  </>
}

function SiteEntry({ site, edit, showName }: { site: QuickSite; edit: () => void; showName: boolean }) {
  const m = useQuickMessages()
  const { remove } = useQuickAccess()
  const toast = useStartToast()
  const content = <div data-quick-site data-site-key={siteKey(site.url)} className={styles.entry}>
    <StartContextMenu label={site.name} trigger={<a href={site.url} target="_blank" rel="noopener noreferrer" aria-label={site.name} className={styles.tile}>
      <SiteIcon key={site.url} url={site.url} />{showName && <span className={styles.name}>{site.name}</span>}
    </a>}>
      <StartMenuItem onClick={edit}><PencilSimpleIcon size={15} aria-hidden="true" />{m.edit}</StartMenuItem>
      <StartMenuSeparator />
      <StartMenuItem tone="danger" onClick={() => { remove(site.id); toast(m.removed, 'success') }}>
        <TrashIcon size={15} aria-hidden="true" />{m.remove}
      </StartMenuItem>
    </StartContextMenu>
  </div>
  return showName ? content : <StartTooltip trigger={content}>{site.name}</StartTooltip>
}

export function QuickDialog({ open, close, trigger, initial }: {
  open: boolean; close: () => void; trigger: RefObject<HTMLButtonElement | null>; initial?: QuickSite
}) {
  const m = useQuickMessages()
  const { sites } = useQuickAccess()
  const transition = useStartMotion()
  const animation = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: 4 }, transition }
  return <Dialog.Root open={open} onOpenChange={value => { if (!value) close() }}>
    <AnimatePresence>{open && <Dialog.Portal keepMounted>
      <Dialog.Backdrop className={settings.backdrop} render={<motion.div {...animation} />} />
      <Dialog.Popup data-quick-manager className={cx(settings.popup, styles.manager)} finalFocus={trigger} render={<motion.div {...animation} />}>
        <div className={settings.heading}><Dialog.Title className={settings.title}>{m.title}</Dialog.Title>
          <Dialog.Description className={styles.count}>{sites.length} / {siteLimit}</Dialog.Description>
          <Dialog.Close className={cx(controls.glass, settings.close)} aria-label={m.close}><XIcon size={18} aria-hidden="true" /></Dialog.Close></div>
        <ManagerContent initial={initial} />
      </Dialog.Popup>
    </Dialog.Portal>}</AnimatePresence>
  </Dialog.Root>
}

function ManagerContent({ initial }: { initial?: QuickSite }) {
  const { sites, canSave, save, remove, reorder } = useQuickAccess()
  const m = useQuickMessages()
  const [editing, setEditing] = useState(initial?.id)
  const [name, setName] = useState(initial?.name ?? ''), [url, setURL] = useState(initial?.url ?? '')
  const full = !editing && sites.length >= siteLimit
  const [error, setError] = useState(false)
  const nameField = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const canConfirm = canSave(name, url, editing)
  const reset = () => { setEditing(undefined); setName(''); setURL(''); setError(false) }
  const edit = (site: QuickSite) => { setEditing(site.id); setName(site.name); setURL(site.url); setError(false); requestAnimationFrame(() => nameField.current?.focus()) }
  const move = (id: string, delta: SortDirection) => {
    const site = sites.find(item => item.id === id)
    if (!site) return
    const next = moveSortableItem(sites, site, delta)
    if (next !== sites) reorder(next)
  }
  const dragEvents = useListEdgeScroll(list, move)
  return <>
    <form data-editing={!!editing} className={styles.form} aria-label={editing ? m.edit : m.add} onSubmit={event => {
      event.preventDefault()
      if (!canConfirm) return
      if (!save(name, url, editing)) { setError(true); return }
      reset(); nameField.current?.focus()
    }}>
      <label>{m.name}<AcrylicInput ref={nameField} disabled={full} name="site-name" value={name} onChange={e => setName(e.target.value)} required maxLength={80} autoComplete="off" /></label>
      <label>{m.url}<AcrylicInput disabled={full} name="site-url" value={url} onChange={e => setURL(e.target.value)} required maxLength={2048} inputMode="url" autoComplete="off" placeholder="https://example.com" /></label>
      <button type="submit" className={styles.formAction} aria-label={editing ? m.save : m.add} disabled={!canConfirm}>{editing ? <CheckIcon size={18} aria-hidden="true" /> : <PlusIcon size={18} aria-hidden="true" />}</button>
      {editing && <button type="button" className={styles.formAction} aria-label={m.cancel} onClick={reset}><XIcon size={18} aria-hidden="true" /></button>}
      {!editing && !canCreateShortcut() && <p role="status" className={styles.hint}>{m.unavailable}</p>}
      {(error || (!full && !!name && !!url && !canConfirm && canCreateShortcut())) && <p role="alert" className={styles.hint}>{m.invalid}</p>}
    </form>
    {sites.length === 0 && <p className={styles.hint}>{m.empty}</p>}
    <Reorder.Group ref={list} axis="y" values={sites} onReorder={reorder} layoutScroll className={cx(sortable.list, styles.list)} aria-label={m.quick}>
      {sites.map((site, index) => <SiteRow key={site.id} site={site} first={index === 0} last={index === sites.length - 1}
        edit={() => edit(site)} move={delta => move(site.id, delta)} list={list} dragEvents={dragEvents}
        remove={() => { remove(site.id); if (editing === site.id) reset() }} />)}
    </Reorder.Group>
  </>
}

function SiteRow({ site, first, last, edit, move, remove, list, dragEvents }: { site: QuickSite; first: boolean; last: boolean; edit: () => void; move: (delta: SortDirection) => void; remove: () => void; list: RefObject<HTMLUListElement | null>; dragEvents: ReturnType<typeof useListEdgeScroll> }) {
  const drag = useDragControls(), m = useQuickMessages(), transition = useStartMotion()
  return <Reorder.Item value={site} data-quick-id={site.id} dragListener={false} dragControls={drag} dragConstraints={list}
    onMeasureDragConstraints={bounds => {
      const element = list.current!
      // Constrain to the full list content, not just its visible scroll window.
      return { ...bounds, top: bounds.top - element.scrollTop, bottom: bounds.bottom + element.scrollHeight - element.clientHeight - element.scrollTop }
    }} dragElastic={0} dragMomentum={false} {...dragEvents} onDragStart={(event, info) => dragEvents.onDragStart(site.id, event, info)} layout="position" transition={transition} className={cx(sortable.row, styles.siteRow)}>
    <SortableHandle label={`${m.drag}: ${site.name}`} drag={drag} move={move} />
    <span className={cx(sortable.name, styles.rowName)}>{site.name}<small>{new URL(site.url).host}</small></span>
    <SortableMoves first={first} last={last} up={`${m.up}: ${site.name}`} down={`${m.down}: ${site.name}`} move={move} />
    <SortableAction aria-label={`${m.edit}: ${site.name}`} onClick={edit}><PencilSimpleIcon size={15} aria-hidden="true" /></SortableAction>
    <SortableAction aria-label={`${m.remove}: ${site.name}`} onClick={remove}><TrashIcon size={15} aria-hidden="true" /></SortableAction>
  </Reorder.Item>
}

function useListEdgeScroll(list: RefObject<HTMLUListElement | null>, move: (id: string, delta: SortDirection) => void) {
  const pointer = useRef<PanInfo['point'] | null>(null), frame = useRef<number | undefined>(undefined)
  const latestMove = useRef(move), velocity = useRef(0)
  useEffect(() => { latestMove.current = move }, [move])
  const stop = () => { pointer.current = null; if (frame.current !== undefined) cancelAnimationFrame(frame.current); frame.current = undefined }
  useEffect(() => {
    window.addEventListener('blur', stop)
    return () => { stop(); window.removeEventListener('blur', stop) }
  }, [])
  return {
    onDragStart: (id: string, _: unknown, info: PanInfo) => {
      stop(); pointer.current = info.point
      const row = Array.from(list.current!.children).find(row => (row as HTMLElement).dataset.quickId === id) as HTMLElement
      const grabOffset = row.getBoundingClientRect().top + row.offsetHeight / 2 - info.point.y
      let previous = performance.now()
      const scroll = (now: number) => {
        const element = list.current, point = pointer.current
        if (!element || !point || document.hidden) { stop(); return }
        const bounds = element.getBoundingClientRect(), elapsed = Math.min(now - previous, 32); previous = now
        if (point.x >= bounds.left && point.x <= bounds.right && element.scrollHeight > element.clientHeight) {
          const direction = point.y < bounds.top + 32 ? -Math.min(1, (bounds.top + 32 - point.y) / 32) : point.y > bounds.bottom - 32 ? Math.min(1, (point.y - bounds.bottom + 32) / 32) : 0
          const before = element.scrollTop
          element.scrollTop += direction * 360 * elapsed / 1000
          // Reorder stops comparing neighbours when pointer velocity is zero.
          // Continue one slot at a time as scrolling brings rows under the held item.
          if (element.scrollTop !== before && Math.abs(velocity.current) < 1) {
            const step = direction > 0 ? 1 : -1, neighbour = (step > 0 ? row.nextElementSibling : row.previousElementSibling) as HTMLElement | null
            if (neighbour) {
              const centre = bounds.top + neighbour.offsetTop - (element.firstElementChild as HTMLElement).offsetTop - element.scrollTop + neighbour.offsetHeight / 2
              if (step * (point.y + grabOffset - centre) > 0) latestMove.current(id, step)
            }
          }
        }
        frame.current = requestAnimationFrame(scroll)
      }
      frame.current = requestAnimationFrame(scroll)
    },
    onDrag: (_: unknown, info: PanInfo) => { pointer.current = info.point; velocity.current = info.velocity.y },
    onDragEnd: stop,
  }
}
