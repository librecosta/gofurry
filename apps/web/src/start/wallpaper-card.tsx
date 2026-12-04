import { useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { PushPinIcon } from '@phosphor-icons/react/dist/ssr/PushPin'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { useStartMotion } from './ui/motion'
import { StartContextMenu, StartMenuItem, StartTooltip } from './ui/overlays'
import { cx } from '../styles/classes'
import styles from './wallpaper-library.module.scss'

export function WallpaperCard({ name, media, selected, pinned, previewLabel, pinLabel, onSelect, onPin }: {
  name: string; media: ReactNode; selected: boolean; pinned: boolean; previewLabel: string; pinLabel: string
  onSelect: () => void; onPin: () => void
}) {
  return <div className={styles.card} data-selected={selected}>
    <StartContextMenu label={name} trigger={<button type="button" className={styles.cardImage} aria-label={previewLabel} aria-pressed={selected} onClick={onSelect}>
      {media}<span className={styles.caption}>{name}</span>
    </button>}>
      <StartMenuItem onClick={onSelect}>{previewLabel}</StartMenuItem>
      <StartMenuItem onClick={onPin}>{pinLabel}</StartMenuItem>
    </StartContextMenu>
    <WallpaperPin pinned={pinned} label={pinLabel} onClick={onPin} />
  </div>
}

export function WallpaperPin({ pinned, onClick, label, preview = false }: { pinned: boolean; onClick: () => void; label: string; preview?: boolean }) {
  const timing = useStartMotion(0.34)
  return <StartTooltip trigger={<button type="button" className={cx(styles.pin, preview ? styles.previewPin : styles.cardPin)} data-pinned={pinned} aria-label={label} aria-pressed={pinned} onClick={onClick}>
    <motion.span aria-hidden="true" className={styles.pinGlyph} initial={false} animate={{ opacity: pinned ? 0 : 1 }} transition={timing}><PushPinIcon size={17} /></motion.span>
    <motion.span aria-hidden="true" className={styles.pinGlyph} initial={false} animate={{ opacity: pinned ? 1 : 0 }} transition={timing}><PushPinIcon size={17} weight="fill" /></motion.span>
  </button>}>{label}</StartTooltip>
}

export function LibraryImage({ src, instant = false }: { src: string; instant?: boolean }) {
  const [state, setState] = useState(instant ? 'ready' : 'loading'), timing = useStartMotion(0.2)
  return <><motion.img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" initial={false} animate={{ opacity: state === 'ready' ? 1 : 0 }} transition={timing} onLoad={e => { void e.currentTarget.decode().then(() => setState('ready'), () => setState('failed')) }} onError={() => setState('failed')} />{state === 'failed' && <span role="status"><WarningCircleIcon size={20} /></span>}</>
}
