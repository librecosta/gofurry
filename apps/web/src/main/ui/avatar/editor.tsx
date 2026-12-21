import { useEffect, useRef, useState, type RefObject } from 'react'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { PaletteIcon } from '@phosphor-icons/react/dist/ssr/Palette'
import type { Locale } from '../../../locale-path'
import { Button } from '../actions'
import { ColorPicker } from '../color-picker'
import { Dialog } from '../dialogs'
import { Alert } from '../feedback'
import { editorText, errors } from './copy'
import { centered, type Crop } from './crop'
import { Selection } from './selection'
import { encodeAvatar, issueOf, openAvatar, type AvatarFiles, type ImageIssue } from './image'
import styles from './editor.module.scss'

type Props = {
  locale: Locale
  file: Blob | null
  onSave: (files: AvatarFiles, signal: AbortSignal) => void | Promise<void>
  onClose: () => void
  finalFocus?: RefObject<HTMLElement | null>
}

type OpenImage = Awaited<ReturnType<typeof openAvatar>> & { file: Blob; controller: AbortController }

export function AvatarEditor({ locale, file, onSave, onClose, finalFocus }: Props) {
  const t = editorText[locale]
  const [image, setImage] = useState<OpenImage>()
  const [crop, setCrop] = useState<Crop>()
  const [background, setBackground] = useState('')
  const [error, setError] = useState<ImageIssue | 'failed' | 'daily' | 'frequent'>()
  const [saving, setSaving] = useState(false)
  const lock = useRef(false)
  const queue = useRef(Promise.resolve())
  const selection = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setImage(undefined)
    setError(undefined)
    if (!file) return
    const controller = new AbortController()
    const { signal } = controller
    let source: ImageBitmap | undefined
    // Browser decodes cannot be interrupted. Avoid overlapping full-size bitmaps.
    queue.current = queue.current.then(async () => {
      if (signal.aborted) return
      try {
        const opened = await openAvatar(file, signal)
        source = opened.bitmap
        if (signal.aborted) { source.close(); return }
        lock.current = false
        setSaving(false)
        setCrop(centered(source))
        setBackground('')
        setImage({ ...opened, file, controller })
      } catch (err) {
        if (!signal.aborted) setError(issueOf(err, 'corrupt'))
      }
    })
    return () => {
      controller.abort()
      source?.close()
    }
  }, [file])

  function close() {
    image?.controller.abort()
    onClose()
  }

  async function save() {
    if (!image || !crop || lock.current) return
    const { signal } = image.controller
    if (signal.aborted) return
    lock.current = true
    setSaving(true)
    setError(undefined)
    let encoded = false
    try {
      const files = await encodeAvatar(image.bitmap, crop, background, signal)
      if (signal.aborted) return
      encoded = true
      await onSave(files, signal)
      if (!signal.aborted) close()
    } catch (err) {
      if (signal.aborted) return
      if (!encoded) setError(issueOf(err, 'encode'))
      else if (err instanceof Error && err.message === 'avatar_daily_limit') setError('daily')
      else if (err instanceof Error && err.message === 'avatar_upload_limit') setError('frequent')
      else setError('failed')
      setSaving(false)
      lock.current = false
    }
  }

  const ready = image && image.file === file && crop
  const alert = error && <Alert tone="danger" live="assertive">
    {error === 'failed' || error === 'daily' || error === 'frequent' ? t[error] : errors[locale][error]}
  </Alert>

  return <>
    {!image && alert}
    <Dialog control={{ open: !!ready, onOpenChange: open => { if (!open) close() } }}
      title={t.title} closeLabel={t.close} initialFocus={selection} finalFocus={finalFocus}
      footer={<div className={styles.submit}><p>{t.visibility}</p><Button className={styles.save} loading={saving} onClick={save}>{t.save}</Button></div>}>
      {ready && <div className={styles.content} data-alpha={image.transparent} data-error={!!error}>
        <Selection source={image.bitmap} crop={crop} onChange={setCrop} selection={selection}
          background={background} label={t.select} disabled={saving} />
        {image.transparent && <Background locale={locale} value={background} onChange={setBackground} disabled={saving} />}
        {alert}
      </div>}
    </Dialog>
  </>
}

function ink(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  return .299 * r + .587 * g + .114 * b > 146 ? '#202124' : '#fff'
}

function Background({ locale, value, onChange, disabled }: {
  locale: Locale; value: string; onChange: (color: string) => void; disabled: boolean
}) {
  const t = editorText[locale]
  const [custom, setCustom] = useState('#E48B47')
  const [picked, setPicked] = useState(false)
  const check = <CheckIcon size={17} weight="bold" aria-hidden="true" />
  return <div role="group" aria-label={t.background} className={styles.background}>
    <span>{t.background}</span>
    {[['', t.transparent], ['#ffffff', t.white], ['#30343b', t.dark]].map(([hex, label]) =>
      <button type="button" key={label} className={styles.swatch} title={label} aria-label={label}
        disabled={disabled} aria-pressed={!picked && value === hex}
        style={{ backgroundColor: hex || undefined, color: hex ? ink(hex) : undefined }}
        onClick={() => { setPicked(false); onChange(hex) }}>
        {!picked && value === hex && check}
      </button>)}
    <ColorPicker locale={locale} align="end" value={custom} onChange={hex => {
      setCustom(hex)
      setPicked(true)
      onChange(hex)
    }} trigger={<button type="button" className={styles.swatch} title={t.custom} aria-label={t.custom}
      disabled={disabled} aria-pressed={picked} style={picked ? { backgroundColor: custom, color: ink(custom) } : undefined}>
      {picked ? check : <PaletteIcon size={19} aria-hidden="true" />}
    </button>} />
  </div>
}
