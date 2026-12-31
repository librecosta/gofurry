import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { MinusIcon } from '@phosphor-icons/react/dist/ssr/Minus'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/ssr/ArrowCounterClockwise'
import { Button, IconButton } from '../ui/actions'
import { ConfirmDialog, Dialog } from '../ui/dialogs'
import { SegmentedControl, Slider, Switch } from '../ui/choices'
import { Tooltip } from '../ui/overlays'
import { LoadingRegion } from '../ui/feedback'
import { useCommunity } from '../community/client'
import { editorURL } from './banner'
import {
  clamp,
  centered,
  cropStyle,
  initial,
  move,
  ratio,
  type Device,
  type Framing,
  type Placement,
  type Size,
} from './framing'
import type { DraftImage, Presentation } from './details'
import s from './profile.module.scss'

type Point = { x: number; y: number }
function gesture(points: Point[]) {
  const [a, b] = points
  return b
    ? {
        center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        span: Math.max(0.001, Math.hypot(b.x - a.x, b.y - a.y)),
      }
    : { center: a, span: 1 }
}

function Canvas({
  source,
  src,
  device,
  frame,
  change,
  preview,
  name,
  onReady,
}: {
  source: Size
  src: string
  device: Device
  frame: Placement
  change: (fn: (prev: Placement) => Placement) => void
  preview: boolean
  name: string
  onReady: (ok: boolean) => void
}) {
  const { t } = useCommunity()
  const ref = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const [dragging, drag] = useState(false)
  useLayoutEffect(() => {
    const node = ref.current!
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const box = node.getBoundingClientRect()
      const at = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.width }
      change((p) => move(source, device, p, p.zoom * Math.exp(clamp(-e.deltaY * 0.002, -0.4, 0.4)), at))
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [device, source, change])
  function end(e: { pointerId: number }) {
    pointers.current.delete(e.pointerId)
    if (!pointers.current.size) drag(false)
  }
  return (
    <div
      className={s.canvas}
      ref={ref}
      data-dragging={dragging}
      style={{ aspectRatio: ratio[device] }}
      data-device={device}
      tabIndex={0}
      role="group"
      aria-label={t('封面构图，使用方向键移动图片', 'Cover crop, use arrow keys to move the image')}
      onKeyDown={(e) => {
        const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
        const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
        if (!dx && !dy) return
        e.preventDefault()
        change((p) => move(source, device, p, p.zoom, { x: 0, y: 0 }, { x: dx * 0.02, y: dy * 0.02 }))
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || pointers.current.size >= 2) return
        e.currentTarget.setPointerCapture(e.pointerId)
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        drag(true)
      }}
      onPointerMove={(e) => {
        const points = pointers.current
        if (!points.has(e.pointerId)) return
        const prev = gesture([...points.values()])
        points.set(e.pointerId, { x: e.clientX, y: e.clientY })
        const next = gesture([...points.values()])
        const box = e.currentTarget.getBoundingClientRect()
        const at = (p: Point) => ({ x: (p.x - box.left) / box.width, y: (p.y - box.top) / box.width })
        change((p) =>
          move(source, device, p, (p.zoom * next.span) / prev.span, at(prev.center), at(next.center)),
        )
      }}
      onLostPointerCapture={end}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <img
        className={s.image}
        alt=""
        draggable={false}
        src={src}
        style={cropStyle(source, device, frame)}
        onLoad={() => onReady(true)}
        onError={() => onReady(false)}
      />
      {preview && (
        <>
          <div className={s.shade} />
          <div aria-hidden className={s.guide}>
            <i />
            <div>
              {name}
              <b />
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export type Edit = { base: Presentation; image?: DraftImage }
export function CoverEditor({
  edit,
  uid,
  name,
  close,
  save,
  busy,
  error,
  focus,
  latest,
}: {
  edit: Edit
  uid: number
  name: string
  close: () => void
  save: (value: Framing) => void
  busy: boolean
  error: string
  focus: RefObject<HTMLButtonElement | null>
  latest: () => void
}) {
  const { t } = useCommunity()
  const [device, switchTo] = useState<Device>('desktop')
  const [preview, toggle] = useState(true)
  const [discard, ask] = useState(false)
  const [ready, setReady] = useState<boolean>()
  const source = edit.image ?? edit.base.cover!
  const [previewURL, url] = useState('')
  useEffect(() => {
    if (!edit.image) return
    // Main's image CSP permits data previews but excludes blob URLs.
    const reader = new FileReader()
    reader.onload = () => url(String(reader.result))
    reader.onerror = () => setReady(false)
    reader.readAsDataURL(edit.image.blob)
    return () => reader.abort()
  }, [edit.image])
  const src = edit.image ? previewURL : editorURL(uid, edit.base.cover!, 2560)
  const [original] = useState(() => (edit.image ? initial() : edit.base.cover!.framing))
  const [draft, set] = useState(original)
  const frame = draft[device]
  const dirty = !!edit.image || JSON.stringify(draft) !== JSON.stringify(original)
  function change(fn: (prev: Placement) => Placement) {
    if (!busy) set((prev) => ({ ...prev, [device]: fn(prev[device]) }))
  }
  const zoom = (v: number) => change((p) => move(source, device, p, v))
  const cancel = () => {
    if (!busy) {
      if (dirty) ask(true)
      else close()
    }
  }
  const closeLabel = t('关闭', 'Close')
  if (discard)
    return (
      <ConfirmDialog
        danger
        title={t('放弃未保存的修改？', 'Discard unsaved changes?')}
        control={{
          open: true,
          onOpenChange: (v) => {
            if (!v) ask(false)
          },
        }}
        finalFocus={focus}
        closeLabel={closeLabel}
        confirmLabel={t('放弃修改', 'Discard')}
        cancelLabel={t('继续编辑', 'Keep editing')}
        onConfirm={close}
      />
    )
  const smaller = t('缩小', 'Zoom out'),
    larger = t('放大', 'Zoom in')
  return (
    <Dialog
      size="canvas"
      title={t('调整个人封面', 'Adjust profile cover')}
      finalFocus={focus}
      closeLabel={closeLabel}
      control={{
        open: true,
        onOpenChange: (v) => {
          if (!v) cancel()
        },
      }}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={cancel}>
            {t('取消', 'Cancel')}
          </Button>
          <Button disabled={!ready || !dirty || busy} loading={busy} onClick={() => save(draft)}>
            {t('保存', 'Save')}
          </Button>
        </>
      }
    >
      <div className={s.editor}>
        <small>{t('主页公开时，桌面和移动端的裁剪图均可通过公开链接访问。关闭主页不会立即撤回旧链接。', 'Both crops have public links when your profile is public. Making it private does not immediately revoke previous links.')}</small>
        <div className={s.toolbar}>
          <SegmentedControl<Device>
            label={t('构图', 'Framing')}
            value={device}
            onChange={switchTo}
            disabled={busy}
            choices={[
              { value: 'desktop', label: t('桌面端', 'Desktop') },
              { value: 'mobile', label: t('移动端', 'Mobile') },
            ]}
          />
          <Switch label={t('预览资料', 'Preview profile')} checked={preview} onCheckedChange={toggle} />
        </div>
        {src && (
          <Canvas
            key={device}
            {...{ source, src, device, frame, change, preview, name }}
            onReady={setReady}
          />
        )}
        {ready === undefined && <LoadingRegion label={t('加载中', 'Loading')} />}
        <div className={s.zoom}>
          <Tooltip
            trigger={
              <IconButton
                aria-label={smaller}
                disabled={busy || frame.zoom <= 1}
                onClick={() => zoom(frame.zoom / 1.2)}
              >
                <MinusIcon />
              </IconButton>
            }
          >
            {smaller}
          </Tooltip>
          <Slider
            showValue={false}
            label={t('缩放', 'Zoom') + ' ' + Math.round(frame.zoom * 100) + '%'}
            value={Math.round(frame.zoom * 100)}
            min={100}
            max={400}
            disabled={busy}
            onValueChange={(v) => zoom(v / 100)}
          />
          <Tooltip
            trigger={
              <IconButton
                aria-label={larger}
                disabled={busy || frame.zoom >= 4}
                onClick={() => zoom(frame.zoom * 1.2)}
              >
                <PlusIcon />
              </IconButton>
            }
          >
            {larger}
          </Tooltip>
          <Button size="compact" variant="secondary" disabled={busy} onClick={() => change(centered)}>
            <ArrowCounterClockwiseIcon />
            {t('重置构图', 'Reset crop')}
          </Button>
        </div>
        {(error || ready === false) && (
          <div role="alert" className={s.error}>
            {error || t('无法加载封面。', 'Could not load the cover.')}
            <Button variant="ghost" size="compact" disabled={busy} onClick={latest}>
              {t('重新载入', 'Reload')}
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
