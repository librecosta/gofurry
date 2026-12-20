import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ImageSquareIcon } from '@phosphor-icons/react/dist/ssr/ImageSquare'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/ssr/ArrowCounterClockwise'
import type { Locale } from '../../../locale-path'
import { Button } from '../actions'
import { Slider, Switch } from '../choices'
import { editorText, errors } from './copy'
import { center, draw, fill, fit, maximum, minimum, transform } from './crop'
import { useCropGestures } from './gestures'
import { encodeAvatar, issueOf, openAvatar, type AvatarFiles, type ImageIssue } from './image'
import styles from './editor.module.scss'

type Props = {
  locale: Locale
  initialFile?: Blob
  submitLabel: string
  onComplete: (files: AvatarFiles) => void
  onCancel: () => void
}

export function AvatarEditor({ locale, initialFile, submitLabel, onComplete, onCancel }: Props) {
  const t = editorText[locale]
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState(initialFile)
  const [bitmap, setBitmap] = useState<ImageBitmap>()
  const [error, setError] = useState<ImageIssue>()
  const [busy, setBusy] = useState(false)
  const current = useRef<AbortController | null>(null)
  const decoding = useRef(Promise.resolve())

  useEffect(() => {
    if (!file) return
    const controller = new AbortController()
    current.current = controller
    const { signal } = controller
    let source: ImageBitmap | undefined
    // Native decode cannot be interrupted. Serialize rapid selections and close stale bitmaps.
    decoding.current = decoding.current.then(async () => {
      if (signal.aborted) return
      try {
        source = await openAvatar(file, signal)
        if (signal.aborted) source.close()
        else setBitmap(source)
      } catch (err) {
        if (!signal.aborted) setError(issueOf(err, 'corrupt'))
      }
    })
    return () => {
      controller.abort()
      source?.close()
    }
  }, [file])

  function select(next?: File) {
    current.current?.abort()
    setFile(next)
    setBitmap(undefined)
    setBusy(false)
    setError(undefined)
  }

  const choose = <Button variant={bitmap ? 'secondary' : 'primary'} icon={<ImageSquareIcon />}
    onClick={() => input.current?.click()}>{bitmap ? t.change : t.choose}</Button>
  const cancel = <Button variant="ghost" onClick={() => { select(); onCancel() }}>{t.cancel}</Button>

  return <div className={styles.editor}>
    <input type="file" ref={input} accept="image/jpeg,image/png,image/webp" hidden onChange={e => {
      const next = e.currentTarget.files?.[0]
      e.currentTarget.value = ''
      if (next) select(next)
    }} />
    {!bitmap ? <div className={styles.empty}>
      {file && !error ? <span role="status">{t.loading}</span> : <span>{t.rules}</span>}
      {error && <span className={styles.error} role="alert">{errors[locale][error]}</span>}
      <div className={styles.buttons}>{choose}{file && cancel}</div>
    </div> : <>
      <div className={styles.toolbar}>
        <span>{bitmap.width} × {bitmap.height} px</span>
        {choose}
      </div>
      {Math.min(bitmap.width, bitmap.height) < 512 && <p className={styles.low}>{t.low}</p>}
      <Composer source={bitmap} locale={locale} busy={busy} submitLabel={submitLabel}
        cancel={cancel} error={error} save={async (crop, background) => {
          const { signal } = current.current!
          if (busy || signal.aborted) return
          setBusy(true)
          setError(undefined)
          try {
            const result = await encodeAvatar(bitmap, crop, background, signal)
            if (signal.aborted) return
            select()
            onComplete(result)
          } catch (err) {
            if (!signal.aborted) { setBusy(false); setError(issueOf(err, 'encode')) }
          }
        }} />
    </>}
  </div>
}

function Composer({ source, locale, busy, submitLabel, cancel, error, save }: {
  source: ImageBitmap; locale: Locale; busy: boolean; submitLabel: string; cancel: React.ReactNode
  error?: ImageIssue; save: (crop: typeof fill, background: string) => void
}) {
  const t = editorText[locale]
  const view = useRef<HTMLCanvasElement>(null)
  const previews = useRef<HTMLDivElement>(null)
  const [guide, setGuide] = useState(true)
  const [background, setBackground] = useState('')
  const [custom, setCustom] = useState('#8fc9be')
  const [crop, setCrop] = useState(fill)
  const { latest, move } = useCropGestures(view, source, busy, setCrop)
  const percent = Math.round(crop.zoom * 1000) / 10 + '%'
  const presets = [['', t.transparent], ['#ffffff', t.white], ['#30343b', t.charcoal]]

  useLayoutEffect(() => {
    const canvas = view.current!
    draw(canvas, source, crop, background)
    for (const mini of previews.current!.querySelectorAll('canvas')) {
      const ctx = mini.getContext('2d')!
      ctx.clearRect(0, 0, mini.width, mini.height)
      ctx.drawImage(canvas, 0, 0, mini.width, mini.height)
    }
  }, [source, crop, background])

  return <div className={styles.composer}>
    <div className={styles.left}>
      <div className={styles.stage} data-guide={guide}>
        <canvas ref={view} width={768} height={768} tabIndex={busy ? -1 : 0} role="img" aria-label={t.keys} />
      </div>
      <span className={styles.hint}>{t.hint}</span>
      <div className={styles.buttons}>
        <Button disabled={busy} variant="secondary" onClick={() => move(fill)}>{t.fill}</Button>
        <Button disabled={busy} variant="secondary" onClick={() => move({ ...center, zoom: fit(source) })}>{t.fit}</Button>
        <Button disabled={busy} variant="ghost" icon={<ArrowCounterClockwiseIcon />}
          onClick={() => { move(fill); setBackground(''); setGuide(true) }}>{t.reset}</Button>
      </div>
      <div className={styles.zoom}>
        <Slider disabled={busy} label={t.zoom} min={Math.floor(Math.log2(minimum(source)) * 100)}
          max={Math.ceil(Math.log2(maximum) * 100)} value={Math.round(Math.log2(crop.zoom) * 100)}
          showValue={false} getAriaValueText={() => percent}
          onValueChange={level => move(transform(source, latest.current, 2 ** (level / 100)))} />
        <span>{percent}</span>
      </div>
      <Switch label={t.guide} checked={guide} onCheckedChange={setGuide} />
    </div>
    <div className={styles.side}>
      <div ref={previews} className={styles.previews}>
        <strong>{t.preview}</strong>
        {['square', 'soft-square', 'circle'].map((shape, i) => <div key={shape} className={styles.column}>
          <span>{t.shapes[i]}</span>
          {[112, 64, 32].map(size => <canvas key={size} width={size * 2} height={size * 2}
            style={{ width: size, maxWidth: '100%' }} data-shape={shape}
            aria-label={t.shapes[i] + ' ' + size + 'px'} />)}
        </div>)}
      </div>
      <fieldset className={styles.background} disabled={busy}>
        <legend>{t.background}</legend>
        {presets.map(([color, label]) => <button key={color} type="button" aria-label={label} title={label}
          aria-pressed={background === color} style={{ backgroundColor: color || undefined }}
          onClick={() => setBackground(color)} />)}
        <label title={t.custom} data-current={background === custom && !presets.some(([c]) => c === custom)}
          style={{ backgroundColor: custom }}>
          <input type="color" aria-label={t.custom} value={custom} onClick={() => setBackground(custom)}
            onChange={e => { setCustom(e.target.value); setBackground(e.target.value) }} />
        </label>
        <span>{background ? background.toUpperCase() : t.transparent}</span>
      </fieldset>
      {error && <span role="alert" className={styles.error}>{errors[locale][error]}</span>}
      <div className={styles.buttons}>
        {cancel}
        <Button loading={busy} onClick={() => save(latest.current, background)}>{busy ? t.saving : submitLabel}</Button>
      </div>
    </div>
  </div>
}
