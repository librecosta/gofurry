import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useHydrated } from '@tanstack/react-router'
import { Dialog } from '@base-ui/react/dialog'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { PlayIcon } from '@phosphor-icons/react/dist/ssr/Play'
import { Button, IconButton, Link } from '../main/ui/actions'
import { BrandLoader } from '../main/ui/feedback'
import type { Locale } from '../locale-path'
import { profileCopy } from './profile-copy'
import type { PublicGameGallery, PublicGameMediaImage, PublicGameMovie } from './profile-data'
import { ImageControls } from './movie-controls'
import { PublishedMoviePlayer } from './profile-movie'
import { revealItem, ThumbnailScroll } from './profile-scroll'
import styles from './profile.module.scss'

type Picture = { id: string; label: string; thumbnail?: string; full?: string }
type Entry = Picture & { role?: PublicGameMediaImage['asset_type']; movie?: PublicGameMovie }

const artworkLabels: Record<PublicGameMediaImage['asset_type'], [string, string]> = {
  header: ['Store header', '商店横幅'], header_2x: ['Store header · 2×', '商店横幅 · 2×'],
  capsule: ['Store capsule', '商店封面'], capsule_v5: ['Store capsule · V5', '商店封面 · V5'],
  main_capsule: ['Main capsule', '主商店封面'], main_capsule_2x: ['Main capsule · 2×', '主商店封面 · 2×'],
  small_capsule: ['Small capsule', '小尺寸商店封面'], small_capsule_2x: ['Small capsule · 2×', '小尺寸商店封面 · 2×'],
  hero_capsule: ['Hero capsule', '商店焦点封面'], hero_capsule_2x: ['Hero capsule · 2×', '商店焦点封面 · 2×'],
  background: ['Store background', '商店背景'], background_raw: ['Original store background', '商店原始背景'],
  page_background: ['Store page background', '商店页面背景'],
  page_background_raw: ['Original store page background', '商店页面原始背景'],
  community_icon: ['Community icon', '社区图标'],
  library_capsule: ['Library capsule', '库竖版封面'], library_capsule_2x: ['Library capsule · 2×', '库竖版封面 · 2×'],
  library_hero: ['Library hero', '库横幅'], library_hero_2x: ['Library hero · 2×', '库横幅 · 2×'],
  library_logo: ['Library logo', '库标志'], library_logo_2x: ['Library logo · 2×', '库标志 · 2×'],
}

function publishedEntries(galleries: PublicGameGallery[], locale: Locale): Entry[] {
  const positions = new Map<string, number>()
  const items: Entry[] = []
  let screenshot = 0
  let trailer = 0
  const m = profileCopy[locale]
  for (const item of galleries.flatMap(page => page.items)) {
    const role = item.role === 'screenshot' ? undefined : item.role
    const baseRole = role?.replace(/_2x$/, '') as Entry['role']
    const full = item.full_url
    // Merge only explicitly paired artwork roles and matching original URLs.
    const high = role !== baseRole
    const asset = high ? full?.replace(/(?:_2x|@2x)(?=\.[a-z0-9]+$)/i, '') : full
    const group = baseRole && asset ? baseRole + '/' + asset : undefined
    const entry = { id: item.movie ? 'movie/' + item.movie.movie_id : 'image/' + item.position, role: baseRole, movie: item.movie,
      label: item.movie ? item.movie.name || m.video + ' ' + (++trailer) :
        baseRole ? artworkLabels[baseRole][locale === 'en' ? 0 : 1] : m.screenshot + ' ' + (++screenshot),
      thumbnail: item.thumbnail_url ?? item.movie?.thumbnail_url, full }
    const previous = group === undefined ? undefined : positions.get(group)
    if (previous === undefined) {
      if (group !== undefined) positions.set(group, items.length)
      items.push(entry)
    } else {
      const first = items[previous]
      items[previous] = { ...first, full: high ? full : first.full,
        thumbnail: high ? first.thumbnail ?? entry.thumbnail : entry.thumbnail ?? first.thumbnail }
    }
  }
  return items
}

function Picture({ item, messages }: { item: Picture; messages?: typeof profileCopy[Locale] }) {
  const full = !!messages
  const [loaded, setLoaded] = useState<string>()
  const preferred = full ? item.full : item.thumbnail
  const alternate = full ? item.thumbnail : item.full
  const [failed, setFailed] = useState<string[]>([])
  const url = [preferred, alternate].find(source => source && !failed.includes(source))
  const fail = useCallback(() => {
    if (url) setFailed(current => current.includes(url) ? current : [...current, url])
  }, [url])
  const checkCached = useCallback((image: HTMLImageElement | null) => {
    if (!image?.complete) return
    if (!image.naturalWidth) fail()
    else if (full) setLoaded(url)
  }, [fail, full, url])
  return url
    ? <>
      {messages && url !== loaded && <BrandLoader label={messages.loading} className={styles.mediaLoader} />}
      <img key={url} ref={checkCached} src={url} alt={full ? item.label : ''} loading={full ? 'eager' : 'lazy'} decoding="async"
        referrerPolicy="no-referrer" onLoad={full ? () => setLoaded(url) : undefined} onError={fail} />
    </>
    : messages ? <div className={styles.mediaFailed}>
        <span role="status">{messages.mediaFailed}</span>
        {(preferred || alternate) && <Button type="button" variant="secondary" size="compact" onClick={() => setFailed([])}>{messages.retry}</Button>}
      </div>
      : <ImageIcon size={24} aria-hidden="true" />
}

export function GameMediaBrowser({ title, ordered, loadPage, locale }: {
  title: string; ordered: PublicGameGallery; locale: Locale
  loadPage: (cursor: string, signal: AbortSignal) => Promise<PublicGameGallery | null>
}) {
  const m = profileCopy[locale]
  const hydrated = useHydrated()
  const [selectedID, setSelectedID] = useState<string>()
  const stage = useRef<HTMLDivElement>(null)
  const viewer = useRef<HTMLDialogElement>(null)
  const [cinema, setCinema] = useState(false)
  const [web, setWeb] = useState(false)
  const restore = useRef<{ target: HTMLElement; top: number } | null>(null)
  const cinemaTitle = title + (locale === 'zh' ? ' · 宣传片和截图' : ' · Trailers and screenshots')
  const [open, setOpen] = useState(false)
  const [pages, setPages] = useState<PublicGameGallery[]>([])
  const [failed, setFailed] = useState(false)
  const stripID = useId()
  const strip = useRef<HTMLUListElement>(null)
  const opener = useRef<HTMLElement>(null)
  const finger = useRef<{ x: number; y: number }>(null)
  const reduce = useReducedMotion()
  const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 },
    transition: { duration: reduce ? 0 : .18 } }
  const more = (pages[pages.length - 1] ?? ordered).next
  const published = publishedEntries([ordered, ...pages], locale)
  const highlights = published.filter(item => item.movie || !item.role)
  const items = highlights.length ? highlights : published
  const index = Math.max(0, items.findIndex(item => item.id === selectedID))
  const photos = items.flatMap((item, position) => item.movie ? [] : [position])
  const selected = items[index]
  const modal = cinema || web
  useLayoutEffect(() => {
    // After changing media the opener may be gone. Wait for the strip to be visible again.
    const saved = restore.current
    if (modal || !saved) return
    restore.current = null
    const target = saved.target.isConnected ? saved.target : strip.current?.querySelector<HTMLElement>('[aria-current]')
    target?.focus({ preventScroll: true })
    window.scrollTo({ top: saved.top, behavior: 'instant' })
  }, [modal])

  function showViewer(theater: boolean, fullscreen: boolean) {
    const dialog = viewer.current!
    if (!theater && !fullscreen) {
      dialog.close()
      dialog.open = true
    } else if (!modal) {
      // Move the existing player to the top layer without replacing the video.
      const target = document.activeElement as HTMLElement
      restore.current = { target, top: window.scrollY }
      dialog.open = false
      dialog.showModal()
      target.focus({ preventScroll: true })
    }
    setCinema(theater)
    setWeb(fullscreen)
  }

  function toggleWeb() {
    showViewer(cinema, !web)
  }

  function toggleCinema() {
    showViewer(web || !cinema, false)
  }

  // Fetch only the remaining published metadata. Thumbnails stay lazy and only the selected movie mounts.
  const fetchPage = useEffectEvent(loadPage)
  useEffect(() => {
    if (!more || failed) return
    const controller = new AbortController()
    void fetchPage(more, controller.signal).then(page => {
      if (controller.signal.aborted) return
      if (!page || page.locale !== ordered.locale || page.next && (page.next === ordered.next || pages.some(p => p.next === page.next))) {
        setFailed(true)
      } else setPages(current => [...current, page])
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [more, failed, ordered, pages])

  function choose(position: number, focus = false) {
    setSelectedID(items[position]?.id)
    const rail = strip.current
    const button = rail?.querySelectorAll('button')[position]
    if (!rail || !button) return
    if (focus) button.focus({ preventScroll: true })
    revealItem(rail, button)
  }

  function step(delta: number, gallery = false, focus = false) {
    if (!gallery) choose((index + delta + items.length) % items.length, focus)
    else choose(photos[(photos.indexOf(index) + delta + photos.length) % photos.length])
  }

  function arrows(event: KeyboardEvent, gallery = false) {
    if (event.defaultPrevented || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    if ((gallery ? photos.length : items.length) < 2) return
    event.preventDefault()
    const delta = event.key === 'ArrowLeft' ? -1 : 1
    if (event.currentTarget === viewer.current) {
      // The active player can unmount on a step. Keep keyboard focus inside the viewer.
      const direction = delta < 0 ? styles.previous : styles.next
      stage.current?.querySelector<HTMLButtonElement>('.' + direction)?.focus({ preventScroll: true })
    }
    step(delta, gallery, event.currentTarget === strip.current)
  }

  const modes = { stage, active: cinema, toggle: toggleCinema, web, toggleWeb }
  const retry = failed && <Button type="button" variant="secondary" size="compact" onClick={() => setFailed(false)}>{m.mediaFailed} {m.retry}</Button>
  if (!selected) return retry || (more ? <div className={styles.stage}><BrandLoader label={m.loading} /></div> : null)
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <section aria-label={m.media} className={styles.mediaBrowser} data-game-media data-cinema={modal || undefined} data-web={web || undefined}>
      <dialog ref={viewer} open role={modal ? 'dialog' : 'presentation'} className={styles.viewer}
        aria-label={modal ? cinemaTitle : undefined} onCancel={event => {
          event.preventDefault()
          if (web) toggleWeb()
          else if (cinema) toggleCinema()
        }}
        onKeyDown={event => {
          if ((modal || document.fullscreenElement === stage.current) && !(event.target as Element).closest('input,select,[role=menu]')) arrows(event)
        }}>
        {cinema && !web && <div className={styles.cinemaHeader}>
          <span>{cinemaTitle}</span>
          <button type="button" aria-label={m.close} onClick={toggleCinema}><XIcon weight="bold" /></button>
        </div>}
        <div ref={stage} className={styles.stage} onPointerDown={event => {
          finger.current = event.pointerType === 'touch' && !selected.movie && !(event.target as Element).closest('button')
            ? { x: event.clientX, y: event.clientY } : null
        }} onPointerUp={event => {
          const origin = finger.current
          finger.current = null
          if (origin && Math.abs(origin.x - event.clientX) > Math.max(45, Math.abs(origin.y - event.clientY) * 1.5)) {
            step(origin.x > event.clientX ? 1 : -1)
          }
        }} onPointerCancel={() => { finger.current = null }}>
          {selected.movie?.watch_url ? <Link variant="footer" externalIcon href={selected.movie.watch_url} target="_blank">
            {m.watch} {selected.label}</Link>
            : selected.movie ? <PublishedMoviePlayer key={selected.id} movie={selected.movie} label={selected.label} locale={locale} cinema={modes} />
            : <Picture key={selected.id} item={selected} messages={m} />}
          {(!selected.movie || selected.movie.watch_url) && hydrated && <ImageControls locale={locale} cinema={modes} fallback={selected.movie || modal ? undefined : () => {
            opener.current = document.activeElement as HTMLElement
            setOpen(true)
          }} />}
          {hydrated && items.length > 1 && <>
            <button type="button" className={styles.previous} aria-label={m.previous} onClick={() => step(-1)}><CaretLeftIcon weight="bold" /></button>
            <button type="button" className={styles.next} aria-label={m.next} onClick={() => step(1)}><CaretRightIcon weight="bold" /></button>
          </>}
        </div>
        {cinema && !web && <div className={styles.cinemaCount} aria-live="polite">{index + 1} / {items.length}</div>}
      </dialog>
      <ul id={stripID} aria-label={m.media} ref={strip} className={styles.thumbs} onKeyDown={event => arrows(event)}>
        {items.map((item, position) => <li key={item.id + '/' + position}>
          <button type="button" aria-label={item.label} title={item.label} aria-current={position === index || undefined}
            data-logo={item.role === 'library_logo' || undefined} onClick={() => choose(position)}>
            <Picture item={item} />
            {item.movie && <PlayIcon className={styles.playMark} weight="fill" size={18} aria-hidden="true" />}
          </button>
        </li>)}
      </ul>
      {hydrated && <ThumbnailScroll count={items.length} step={step} rail={strip} id={stripID} locale={locale} />}
      {retry}
      <noscript><ul>{items.map(item => {
        const href = item.full || item.movie?.watch_url || item.movie?.sources.mp4_max || item.movie?.sources.webm_max
        return href ? <li key={item.id}><a href={href}>{item.label}</a></li> : null
      })}</ul></noscript>
    </section>
    <AnimatePresence>{open && !selected.movie && <Dialog.Portal keepMounted>
      <Dialog.Backdrop className={styles.backdrop} render={<motion.div {...fade} />} />
      <Dialog.Popup className={styles.lightbox} finalFocus={() => opener.current ?? true} onKeyDown={event => arrows(event, true)}
        render={<motion.div {...fade} />}>
        <header><Dialog.Title>{selected.label}</Dialog.Title><Dialog.Close render={<Button variant="secondary" size="compact" />}>{m.close}</Dialog.Close></header>
        <div className={styles.lightboxImage}><Picture key={selected.id} item={selected} messages={m} /></div>
        {photos.length > 1 && <div className={styles.galleryControls}>
          <IconButton onClick={() => step(-1, true)} aria-label={m.previous}><ArrowLeftIcon /></IconButton>
          <span aria-live="polite">{photos.indexOf(index) + 1} / {photos.length}</span>
          <IconButton onClick={() => step(1, true)} aria-label={m.next}><ArrowRightIcon /></IconButton>
        </div>}
      </Dialog.Popup>
    </Dialog.Portal>}</AnimatePresence>
  </Dialog.Root>
}
