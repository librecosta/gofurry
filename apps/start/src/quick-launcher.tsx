import { restoreFocus } from './desktop-input'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { GearSixIcon } from '@phosphor-icons/react/dist/csr/GearSix'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { AcrylicInput, StartButton, StartIconButton } from './ui/controls'
import { StartSwitch } from './ui/choice'
import { StartTooltip } from './ui/overlays'
import { useStartMotion } from './ui/motion'
import { useStartSurface } from './ui/start-material'
import { useQuickAccess, type Launch } from './quick-access-data'
import { siteLimit, validFolderName, validSite, type Order, type QuickEntry, type QuickSite } from './quick-model'
import { useQuickMessages } from './quick-access-messages'
import { canCreateShortcut, shortcutID } from './shortcut-id'
import { QuickIcon, QuickTile, DragPreview, type TileAction } from './quick-tile'
import { useQuickDrag } from './quick-drag'
import { cx } from './styles/classes'
import styles from './quick-launcher.module.scss'

type Task = { kind: 'add' } | { kind: 'edit' | 'delete' | 'combine' | 'move'; id: string }

export function QuickLauncher({ close }: { close: () => void }) {
  const { launcher, settings } = useQuickAccess()
  const back = useRef<() => boolean>(() => false)
  const pendingSettings = useRef(false)
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    const screen = window.visualViewport, node = viewport
    if (!launcher || !node || !screen) return
    // Mobile keyboards can resize only the visual viewport.
    const fit = () => {
      node.style.top = screen.offsetTop + 'px'
      node.style.height = screen.height + 'px'
    }
    fit()
    screen.addEventListener('resize', fit)
    screen.addEventListener('scroll', fit)
    return () => {
      screen.removeEventListener('resize', fit)
      screen.removeEventListener('scroll', fit)
    }
  }, [launcher, viewport])
  const timing = useStartMotion(.26)

  // Keep one same-URL history entry while the launcher owns browser Back.
  useEffect(() => {
    if (!launcher) return
    const mark = () => {
      try { history.pushState({ quickLauncher: true }, '') } catch { /* Embedded browsers may restrict history. */ }
    }
    // A lazy first open mounts with launcher already set. Only register history
    // for the surviving effect when StrictMode replays that mount.
    let active = true
    queueMicrotask(() => { if (active) mark() })
    function pop() {
      if (back.current()) mark()
      else close()
    }
    window.addEventListener('popstate', pop)
    return () => {
      active = false
      window.removeEventListener('popstate', pop)
      if (history.state?.quickLauncher) history.back()
    }
  }, [launcher])

  return <Dialog.Root open={!!launcher} onOpenChange={(value, details) => {
    if (value) return
    if (details.reason === 'escape-key' && back.current()) { details.cancel(); return }
    close()
  }}>
    <AnimatePresence onExitComplete={() => {
      if (pendingSettings.current) { pendingSettings.current = false; settings.current?.() }
    }}>
      {launcher && <Dialog.Portal keepMounted>
        <Dialog.Backdrop className={styles.shade}
          render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={timing} />} />
        <Dialog.Viewport ref={setViewport} className={styles.viewport} render={<motion.div layoutRoot />}>
          <Launcher launch={launcher} back={back} close={close}
            openSettings={() => { pendingSettings.current = true; close() }} />
        </Dialog.Viewport>
      </Dialog.Portal>}
    </AnimatePresence>
  </Dialog.Root>
}

function Action({ label, onClick, children, selected, disabled }: {
  label: string; onClick: () => void; children: ReactNode; selected?: boolean; disabled?: boolean
}) {
  return <StartTooltip trigger={<StartIconButton className={styles.action} aria-label={label}
    disabled={disabled} aria-pressed={selected} onClick={onClick}>{children}</StartIconButton>}>{label}</StartTooltip>
}

function Launcher({ launch, back, close, openSettings }: {
  launch: Launch; back: RefObject<() => boolean>; close: () => void; openSettings: () => void
}) {
  const { data, entries, commit, settings } = useQuickAccess()
  const m = useQuickMessages()
  const [folderId, setFolder] = useState(launch.folder)
  const folder = data.folders.find(f => f.id === folderId)
  const [editing, setEditing] = useState(!!launch.editing)
  const [rename, setRename] = useState(!!launch.rename)
  const [task, setTask] = useState<Task | null>(launch.add ? { kind: 'add' } : launch.edit ? { kind: 'edit', id: launch.edit } : null)
  // A desktop menu can also open the root. Only a direct entry skips it on Escape.
  const direct = useRef(launch.source === 'desktop' && !!(launch.folder || launch.edit || launch.add))
  const surface = useStartSurface('launcher')
  const timing = useStartMotion(.27)
  const step = useStartMotion(.19)
  const popup = useRef<HTMLDivElement>(null), name = useRef<HTMLInputElement>(null)
  const [entry] = useState(() => {
    const rect = launch.trigger?.getBoundingClientRect()
    const fly = timing.duration && rect && launch.source !== 'settings'
    return { opacity: 0, scale: timing.duration ? fly ? .22 : .96 : 1,
      x: fly ? rect.left + rect.width / 2 - innerWidth / 2 : 0,
      y: fly ? rect.top + rect.height / 2 - innerHeight / 2 : 0 }
  })
  const scroll = useRef(0)
  const returnTo = useRef<string | null>(null)
  const scope: Order = folder ? { kind: 'folder', id: folder.id } : { kind: 'root' }
  const drag = useQuickDrag({ scope, edit: () => setEditing(true), merge, leaveFolder: root })
  const atLimit = data.sites.length >= siteLimit || (folder?.siteIds.length ?? 0) >= siteLimit
  const selected = task && 'id' in task ? data.sites.find(site => site.id === task.id) : undefined
  const compact = !!task || !!folder && folder.siteIds.length <= 4
  const title = task ? m[task.kind === 'delete' ? 'remove' : task.kind] : folder?.name ?? m.launcher

  function rememberScroll() {
    if (!folder && drag.props.ref.current) scroll.current = drag.props.ref.current.scrollTop
  }
  function root() {
    direct.current = false
    setFolder(undefined)
    setRename(false)
    setTask(null)
  }
  function enter(id: string, rename = false) {
    rememberScroll()
    returnTo.current = id
    setFolder(id)
    setTask(null)
    setRename(rename)
  }
  function add() {
    rememberScroll()
    setTask({ kind: 'add' })
  }
  function finishTask() {
    if (direct.current && (launch.edit || launch.add)) close()
    else setTask(null)
  }
  function merge(id: string, target: string) {
    const item = entries.get(target)
    if (!item) return
    if ('siteIds' in item) { commit({ type: 'move', id, folder: target }); setTask(null); return }
    const created = shortcutID()
    if (created && commit({ type: 'merge', id, target, folder: created, name: m.folder })) enter(created, true)
  }
  function action(key: TileAction, item: QuickEntry) {
    setRename(false)
    if (key === 'open' || key === 'rename') enter(item.id, key === 'rename')
    else if (key === 'out') { commit({ type: 'move', id: item.id }); root() }
    else if (key === 'dissolve') commit({ type: 'dissolve', id: item.id })
    else {
      rememberScroll()
      returnTo.current = item.id
      setTask({ kind: key, id: item.id })
    }
  }

  useLayoutEffect(() => {
    back.current = () => {
      if (rename) setRename(false)
      else if (task) {
        if (direct.current && (launch.edit || launch.add)) return false
        setTask(null)
      } else if (folder && !direct.current) root()
      else return false
      return true
    }
  })
  useLayoutEffect(() => {
    if (folderId && !folder) root()
    if (task && task.kind !== 'add' && !selected) setTask(null)
  }, [folderId, folder, selected, task])

  useLayoutEffect(() => {
    const node = drag.props.ref.current
    if (!folder && node && !task) {
      node.scrollTop = scroll.current
      const tile = Array.from(node.querySelectorAll<HTMLElement>('[data-quick-tile]')).find(el => el.dataset.quickTile === returnTo.current)
      tile?.focus({ preventScroll: true })
      returnTo.current = null
    }
    if (rename) { name.current?.focus(); name.current?.select() }
    else if (task || folder) (popup.current?.querySelector<HTMLElement>('input, [data-back]') ?? popup.current)?.focus({ preventScroll: true })
  }, [folderId, task, rename])

  const exit = launch.trigger?.isConnected ? entry : { opacity: 0 }
  return <Dialog.Popup data-quick-launcher data-compact={compact || undefined} data-folder={folder?.id} data-editing={editing || undefined}
    ref={popup} className={styles.launcher} finalFocus={() => restoreFocus(launch.trigger?.isConnected ? launch.trigger : null)}
    initialFocus={() => name.current ?? popup.current?.querySelector<HTMLInputElement>('input') ?? popup.current}
    render={<motion.div layout={!!step.duration} initial={entry} animate={{ opacity: 1, scale: 1, x: 0, y: 0 }} exit={exit} transition={{ ...timing, layout: step }} />}>
    <div {...surface.props} className={cx(styles.surface, surface.className)} aria-hidden="true" />{surface.binding}
    <header className={styles.bar} data-drag={drag.preview ? true : undefined}>
      {folder && !task && <button type="button" data-back data-quick-out aria-label={drag.preview ? m.out : m.back}
        className={styles.back} data-target={drag.preview?.out || undefined} onClick={root}>
        <ArrowLeftIcon size={19} />{drag.preview && m.out}
      </button>}
      {rename && folder ? <Rename key={folder.id} id={folder.id} original={folder.name} input={name} done={() => setRename(false)} /> :
        <Dialog.Title className={styles.title}>{folder && !task ?
          <button type="button" className={styles.rename} aria-label={m.rename + ' · ' + folder.name} onClick={() => setRename(true)}>{folder.name}</button> : title}</Dialog.Title>}
      {editing && !task && !rename && <span className={styles.count}>{data.sites.length} / {siteLimit}</span>}
      <div className={styles.actions}>
        {!task && !rename && !(folder && drag.preview) && <>
          <Action label={atLimit ? m.limit : m.add} disabled={atLimit} onClick={add}><PlusIcon /></Action>
          <Action label={editing ? m.done : m.edit} selected={editing} onClick={() => setEditing(!editing)}>
            {editing ? <CheckIcon weight="bold" /> : <PencilSimpleIcon />}
          </Action>
          {!folder && settings.current && <Action label={m.settings} onClick={openSettings}><GearSixIcon /></Action>}
        </>}
        <Action label={m.close} onClick={close}><XIcon /></Action>
      </div>
    </header>
    {task ? <div className={styles.task}>
      {task.kind === 'add' || task.kind === 'edit' ?
        <SiteForm site={selected} folder={folder?.id} desktop={launch.source === 'desktop' && !!launch.add} done={finishTask} /> :
        task.kind === 'delete' && selected ? <>
          <p>{m.confirm} <strong>{selected.name}</strong></p>
          <div className={styles.buttons}><StartButton onClick={finishTask}>{m.cancel}</StartButton>
            <StartButton className={styles.danger} onClick={() => { commit({ type: 'delete', id: selected.id }); finishTask() }}>{m.remove}</StartButton></div>
        </> : selected && <div className={styles.choices}>
          {(task.kind === 'combine' ? data.launcherOrder.filter(id => id !== selected.id).map(id => entries.get(id)!).filter(e => 'url' in e)
            : data.folders.filter(f => f.id !== folder?.id && f.siteIds.length < siteLimit)).map(item =>
            <StartButton key={item.id} onClick={() => {
              if (task.kind === 'combine') merge(selected.id, item.id)
              else { commit({ type: 'move', id: selected.id, folder: item.id }); finishTask() }
            }}><QuickIcon entry={item} />{item.name}</StartButton>)}
          <StartButton onClick={finishTask}>{m.cancel}</StartButton>
        </div>}
    </div> : !data.sites.length ? <div className={styles.empty}>
      <SquaresFourIcon size={38} weight="light" /><strong>{m.first}</strong>
      <StartButton onClick={add}><PlusIcon size={16} />{m.add}</StartButton>
    </div> :
    <motion.div key={folder?.id ?? 'root'} {...drag.props} layoutScroll className={styles.grid} data-quick-grid
      data-dragging={!!drag.preview || undefined}
      initial={{ opacity: 0, y: step.duration ? 6 : 0, scale: step.duration && folder ? .965 : 1 }}
      animate={{ opacity: 1, y: 0, scale: 1 }} transition={step}>
      {drag.order.map((id, index) => <QuickTile key={id} id={id} index={index} scope={scope}
        drag={drag.preview} editing={editing} onAction={action} />)}
    </motion.div>}
    <DragPreview drag={drag} />
  </Dialog.Popup>
}

function Rename({ id, original, input, done }: {
  id: string; original: string; input: RefObject<HTMLInputElement | null>; done: () => void
}) {
  const m = useQuickMessages()
  const { commit } = useQuickAccess()
  const [value, set] = useState(original)
  return <form noValidate className={styles.naming} data-invalid={!validFolderName(value) || undefined} onSubmit={event => {
    event.preventDefault()
    if (commit({ type: 'rename', id, name: value })) done()
  }}>
    <Dialog.Title className={styles.sr}>{m.rename}</Dialog.Title>
    <AcrylicInput ref={input} aria-label={m.rename} autoComplete="off" value={value} onChange={event => set(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault() }} />
    <Action label={m.save} disabled={!validFolderName(value)} onClick={() => { if (commit({ type: 'rename', id, name: value })) done() }}>
      <CheckIcon /></Action>
    {!validFolderName(value) && <span role="alert">{m.folderHint}</span>}
  </form>
}

function SiteForm({ site, folder, desktop, done }: { site?: QuickSite; folder?: string; desktop: boolean; done: () => void }) {
  const { data, commit } = useQuickAccess()
  const m = useQuickMessages()
  const [name, setName] = useState(site?.name ?? ''), [url, setURL] = useState(site?.url ?? '')
  const [touched, setTouched] = useState(false)
  const [pin, setPin] = useState(site ? data.desktopIds.includes(site.id) : desktop)
  const available = !!site || canCreateShortcut()
  const valid = available && validSite(data, name, url, site?.id)
  return <form noValidate className={styles.form} aria-label={site ? m.edit : m.add} onSubmit={event => {
    event.preventDefault()
    if (!valid) { setTouched(true); return }
    const id = site?.id ?? shortcutID()
    if (id && commit({ type: 'save', site: { id, name, url }, create: !site, folder, desktop: pin })) done()
  }}>
    <label>{m.name}<AcrylicInput aria-required="true" aria-invalid={touched && !name.trim() || undefined} name="site-name" autoComplete="off" value={name} maxLength={80} onChange={event => setName(event.target.value)} /></label>
    <label>{m.url}<AcrylicInput aria-required="true" aria-invalid={!!name && !!url && !valid || undefined} name="site-url" onFocus={() => setTouched(true)} autoComplete="off" inputMode="url" value={url} maxLength={2048} placeholder="https://example.com" onChange={event => setURL(event.target.value)} /></label>
    <label>{m.also}<StartSwitch checked={pin} onCheckedChange={setPin} /></label>
    {!available ? <span role="alert">{m.unavailable}</span> : (touched && !name.trim() || name && url && !valid) && <span role="alert">{m.invalid}</span>}
    <div className={styles.buttons}><StartButton onClick={done}>{m.cancel}</StartButton>
      <StartButton type="submit" disabled={!valid}>{m.save}</StartButton></div>
  </form>
}
