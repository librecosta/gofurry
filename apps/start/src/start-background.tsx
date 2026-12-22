import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useStartMotion } from './ui/motion'
import { useWallpaper, type BackgroundResource } from './wallpaper-state'
import styles from './start-background.module.scss'

export function StartBackground() {
  const { resource, preference, setError } = useWallpaper()
  const [visible, setVisible] = useState<BackgroundResource | null>(null)
  const [stage, setStage] = useState('theme')
  const latest = useRef(resource); latest.current = resource
  const off = preference?.mode === 'off' || !resource
  const layers = off ? [] : visible && visible.key !== resource?.key ? [visible, ...(resource ? [resource] : [])] : resource ? [resource] : []
  return <div aria-hidden="true" data-start-background data-stage={off || !visible ? 'theme' : stage} className={styles.container}>
    <AnimatePresence onExitComplete={() => { if (off) setVisible(null) }}>
      {layers.map(item => <BackgroundLayer key={item.key} item={item} ready={full => {
        if (latest.current?.key !== item.key) return
        setVisible(item)
        setStage(full ? 'image' : 'preview')
      }} failed={() => {
        if (latest.current?.key === item.key) setError('file' in item ? 'local-load' : 'cdn')
      }} />)}
    </AnimatePresence>
  </div>
}
type ImageCallbacks = { ready: (full: boolean) => void; failed: () => void }

function BackgroundLayer({ item, ...callbacks }: { item: BackgroundResource } & ImageCallbacks) {
  const file = 'file' in item ? item.file : null
  const [url, setURL] = useState<string>()
  useLayoutEffect(() => {
    if (!file) return
    // Pair setup and cleanup so an effect replay gets a fresh URL. The layer
    // keeps ownership through the exit animation.
    const next = URL.createObjectURL(file)
    setURL(next)
    return () => URL.revokeObjectURL(next)
  }, [file])

  if ('file' in item) return url ? <BackgroundImages key={url} previewURL={url} imageURL={url} {...callbacks} /> : null
  return <BackgroundImages previewURL={item.preview} imageURL={item.image} {...callbacks} />
}

function BackgroundImages({ previewURL, imageURL, ready, failed }: { previewURL: string; imageURL: string } & ImageCallbacks) {
  const [preview, setPreview] = useState(false), [hd, setHD] = useState(false), [previewFailed, setPreviewFailed] = useState(false)
  const transition = useStartMotion(0.48)
  const present = useIsPresent(), active = useRef(true), callbacks = useRef({ ready, failed, present })
  callbacks.current = { ready, failed, present }
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  const single = previewURL === imageURL
  const fail = (full: boolean) => {
    if (!active.current || !callbacks.current.present) return
    if (!full) setPreviewFailed(true)
    if (full || single) callbacks.current.failed()
  }
  const decoded = (image: HTMLImageElement, hd: boolean) => { void image.decode().then(() => {
    if (!active.current || !callbacks.current.present) return
    if (hd) setHD(true); else setPreview(true)
    callbacks.current.ready(hd || single)
  }, () => fail(hd)) }
  return <motion.div className={styles.layer} exit={{ opacity: 0, transition: preview || hd ? transition : { duration: 0 } }} transition={transition}>
    <motion.img src={previewURL} alt="" draggable={false} decoding="async" fetchPriority="low" data-start-preview className={styles.image}
      onLoad={e => decoded(e.currentTarget, false)} onError={() => fail(false)} initial={{ opacity: 0 }} animate={{ opacity: preview ? 1 : 0 }} transition={transition} />
    {!single && (hd || present && (preview || previewFailed)) && <motion.img src={imageURL} alt="" draggable={false} decoding="async" fetchPriority="low" data-start-hd className={styles.image}
      onLoad={e => decoded(e.currentTarget, true)} onError={() => fail(true)} initial={{ opacity: 0 }} animate={{ opacity: hd ? 1 : 0 }} transition={transition} />}
  </motion.div>
}
