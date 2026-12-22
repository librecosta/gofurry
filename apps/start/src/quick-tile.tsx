import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { GlobeIcon } from '@phosphor-icons/react/dist/csr/Globe'
import { PushPinIcon } from '@phosphor-icons/react/dist/csr/PushPin'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { useQuickAccess } from './quick-access-data'
import { folderLimit, orderFor, siteKey, siteLimit, siteURL, type Order, type QuickEntry } from './quick-model'
import type { useQuickDrag } from './quick-drag'
import { useQuickMessages } from './quick-access-messages'
import { canCreateShortcut } from './shortcut-id'
import { useStartMotion } from './ui/motion'
import { cx } from './styles/classes'
import { useStartSurface } from './ui/start-material'
import { StartTooltip, StartContextMenu, StartMenuItem, StartMenuSeparator } from './ui/overlays'
import styles from './quick-access.module.scss'

function Favicon({ url }: { url: string }) {
  const { preview, previewIcons, iconAttempts } = useQuickAccess()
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
  const [attempt, setAttempt] = useState(() => ({ index: iconAttempts.current.get(parsed.origin) ?? 0, loaded: false }))
  const source = preview ? (attempt.index ? undefined : previewIcons?.[hostname]) : sources[attempt.index]
  function next() {
    // A drag ghost or miniature must not restart a failed provider chain.
    if (!preview) iconAttempts.current.set(parsed.origin, attempt.index + 1)
    setAttempt(current => current.index === attempt.index ? { index: current.index + 1, loaded: false } : current)
  }
  return <>
    {!attempt.loaded && <GlobeIcon size={32} weight="light" />}
    {source && <img draggable={false} key={source} src={source} alt="" width={34} height={34} loading="lazy" decoding="async" referrerPolicy="no-referrer"
      style={{ visibility: attempt.loaded ? 'visible' : 'hidden' }} onLoad={event => {
        void event.currentTarget.decode().then(() => setAttempt(current => current.index === attempt.index ? { ...current, loaded: true } : current), next)
      }} onError={next} />}
  </>
}

export function QuickIcon({ entry, incoming, desktop = false }: { entry: QuickEntry; incoming?: string; desktop?: boolean }) {
  const { entries } = useQuickAccess()
  const glass = useStartSurface('quick-icon', desktop)
  const children = 'siteIds' in entry ? entry.siteIds : incoming ? [entry.id] : null
  const ids = children && (incoming ? [...children.slice(0, 3), incoming] : children.slice(0, 4))
  return <span {...glass.props} className={cx(styles.icon, glass.className)} data-quick-icon
    data-receiving={incoming ? true : undefined} data-quick-brand aria-hidden="true">
    {glass.binding}
    {ids ? <span className={styles.minis}>{ids.map(id => {
      const member = entries.get(id)
      return member && 'url' in member && <span key={id + member.url} data-mini={id}><Favicon url={member.url} /></span>
    })}</span> : 'url' in entry && <Favicon key={entry.url} url={entry.url} />}
  </span>
}

export function DragPreview({ drag }: { drag: ReturnType<typeof useQuickDrag> }) {
  const { entries } = useQuickAccess()
  const item = drag.preview && entries.get(drag.preview.id)
  const timing = useStartMotion(.14)
  if (!item) return null
  const receiving = !!drag.preview?.merge
  const group = drag.preview?.group
  return createPortal(<motion.div aria-hidden="true" className={styles.ghost} data-quick-drag
    style={{ x: drag.x, y: drag.y }} initial={{ scale: 1 }}
    animate={{ opacity: receiving ? 0 : 1, scale: timing.duration ? receiving ? .38 : 1.08 : 1 }} transition={timing}>
    {group && <div className={styles.stack} data-quick-group={group.length}>
      {group.filter(id => id !== item.id).slice(0, 2).map(id => <QuickIcon key={id} entry={entries.get(id)!} />)}
    </div>}
    <QuickIcon entry={item} />
    {group && <span className={styles.groupCount}>{group.length}</span>}
    <span className={styles.name}>{item.name}</span>
  </motion.div>, document.body)
}

export type TileAction = 'open' | 'edit' | 'rename' | 'delete' | 'dissolve' | 'combine' | 'move' | 'out'

export function QuickTile({ id, cell, scope, index, editing, showName = true, drag, onAction }: {
  cell?: { gridColumn: number; gridRow: number }
  id: string; scope: Order; index: number; editing?: boolean; showName?: boolean
  drag?: ReturnType<typeof useQuickDrag>['preview']
  onAction: (action: TileAction, entry: QuickEntry, trigger: HTMLElement) => void
}) {
  const { entries, data, commit } = useQuickAccess()
  const m = useQuickMessages()
  const timing = useStartMotion(.19)
  const entry = entries.get(id)!
  const desktop = scope.kind === 'desktop'
  const folder = 'siteIds' in entry
  const container = useRef<HTMLDivElement>(null)
  const trigger = () => container.current!.querySelector<HTMLElement>('[data-quick-tile]')!
  function more() {
    const node = trigger(), rect = node.getBoundingClientRect()
    node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + 24 }))
  }
  const action = (key: TileAction) => onAction(key, entry, trigger())
  const pinned = data.desktopIds.includes(id)
  const pinLabel = pinned ? m.unpin : m.pin
  const toggle = () => commit({ type: 'pin', id })
  const order = orderFor(data, scope)
  // The pinned folder always precedes its members. Step past that fixed
  // boundary when moving the group by keyboard.
  const before = desktop && data.folders.some(f => f.id === order[index - 1] && f.siteIds.includes(id))
    ? index - 2 : index - 1
  const after = index + 1 + (desktop && folder ? entry.siteIds.filter(site => data.desktopIds.includes(site)).length : 0)
  const contents = <>
    <QuickIcon entry={entry} desktop={desktop} incoming={drag?.merge === id ? drag.id : undefined} />
    {showName && <span className={styles.name}>{entry.name}</span>}
  </>
  const props = { 'data-quick-tile': id, 'aria-label': entry.name, className: styles.tile, draggable: false }
  function open() {
    if ('url' in entry) window.open(entry.url, '_blank', 'noopener,noreferrer')
    else action('open')
  }
  const tile = <div className={styles.target}>
    <StartContextMenu label={entry.name} trigger={folder || editing ?
      <button type="button" {...props} onClick={folder ? open : more}>{contents}</button> :
      <a {...props} href={entry.url} target="_blank" rel="noopener noreferrer">{contents}</a>}>
      <StartMenuItem onClick={open}>{m.open}</StartMenuItem>
      <StartMenuItem onClick={() => action(folder ? 'rename' : 'edit')}>{folder ? m.rename : m.edit}</StartMenuItem>
      <StartMenuItem onClick={toggle}>{pinLabel}</StartMenuItem>
      {!desktop && !folder && <>
        {scope.kind === 'root' && data.folders.length < folderLimit && canCreateShortcut() && order.length - data.folders.length > 1 &&
          <StartMenuItem onClick={() => action('combine')}>{m.combine}</StartMenuItem>}
        {data.folders.some(f => !f.siteIds.includes(id) && f.siteIds.length < siteLimit) &&
          <StartMenuItem onClick={() => action('move')}>{m.move}</StartMenuItem>}
        {scope.kind === 'folder' && <StartMenuItem onClick={() => action('out')}>{m.out}</StartMenuItem>}
      </>}
      {order.length > 1 && <>
        <StartMenuSeparator />
        <StartMenuItem disabled={before < 0} onClick={() => commit({ type: 'sort', scope, id, index: before })}>{m.earlier}</StartMenuItem>
        <StartMenuItem disabled={after >= order.length} onClick={() => commit({ type: 'sort', scope, id, index: after })}>{m.later}</StartMenuItem>
      </>}
      {!desktop && <>
        <StartMenuSeparator />
        <StartMenuItem tone={folder ? undefined : 'danger'} onClick={() => action(folder ? 'dissolve' : 'delete')}>
          {folder ? m.dissolve : m.remove}
        </StartMenuItem>
      </>}
    </StartContextMenu>
  </div>

  return <motion.div ref={container} style={cell} data-quick-id={id} data-quick-site={!folder || undefined} data-quick-folder={folder || undefined}
    data-site-key={folder ? undefined : siteKey(entry.url)} data-source={drag?.id === id || drag?.group?.includes(id) || undefined}
    className={styles.entry} layout="position" transition={timing}>
    {!showName || entry.name.length > 10 ? <StartTooltip trigger={tile}>{entry.name}</StartTooltip> : tile}
    {editing && <>
      <button type="button" className={styles.pin} aria-label={pinLabel + ' · ' + entry.name} aria-pressed={pinned} onClick={toggle}>
        <PushPinIcon size={16} weight={pinned ? 'fill' : 'regular'} />
      </button>
      {folder && <button type="button" className={styles.more} aria-label={m.more + ' · ' + entry.name} onClick={more}>
        <DotsThreeIcon size={18} weight="bold" />
      </button>}
    </>}
  </motion.div>
}
