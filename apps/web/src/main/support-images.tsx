import { useEffect, useRef, useState } from 'react'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { usePreferences } from '../preferences'
import { ask, explain, screenshot, type Auth, type Detail } from './support-client'
import { Button, IconButton } from './ui/actions'
import { ImageViewer } from './ui/image-viewer'
import { Spinner } from './ui/feedback'
import styles from './support.module.scss'

type Picture = { id: string; src?: string; expired?: boolean; failed?: boolean }
type MessageFile = Detail['history'][number]['files'][number]

// Only keep the processed, bounded bytes in memory. Data URLs work with Main's
// image policy even after client-side navigation from another page.
function preview(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function useScreenshots(enabled: boolean, busy: boolean, fail: (error: string) => void) {
  const zh = usePreferences().locale === 'zh'
  const [files, set] = useState<(Picture & { file: File })[]>([])
  const [processing, process] = useState(false)
  const pending = useRef(false)
  async function add(next: FileList) {
    if (!enabled || busy || pending.current || !next.length) return
    if (files.length + next.length > 3) {
      fail(zh ? '最多添加 3 张图片。' : 'Add up to 3 images.')
      return
    }
    pending.current = true
    process(true)
    fail('')
    try {
      const added = []
      for (const source of Array.from(next)) {
        const file = await screenshot(source)
        added.push({ id: crypto.randomUUID(), src: await preview(file), file })
      }
      set([...files, ...added])
    } catch (error) {
      fail(explain(error, zh ? 0 : 1))
    } finally {
      pending.current = false
      process(false)
    }
  }
  useEffect(() => {
    if (!enabled) return
    function paste(event: ClipboardEvent) {
      const images = event.clipboardData?.files
      if (!images?.length || event.defaultPrevented) return
      event.preventDefault()
      void add(images)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  })
  return { files, processing, add, set, pending }
}

export function ImagePicker({ images, busy, remove }: {
  images: ReturnType<typeof useScreenshots>
  busy: boolean
  remove: (index: number) => void
}) {
  const zh = usePreferences().locale === 'zh'
  const input = useRef<HTMLInputElement>(null)
  const { files, add, processing } = images
  return (
    <div className={styles.attach} aria-busy={processing}>
      <input type="file" multiple hidden ref={input} accept="image/jpeg,image/png,image/webp"
        onChange={e => {
          if (e.target.files) void add(e.target.files)
          e.target.value = ''
        }} />
      <div className={styles.files}>
        <Pictures items={files} remove={remove} disabled={busy || processing} />
        {files.length < 3 && (
          <Button variant="secondary" className={styles.addImage} disabled={busy || processing}
            aria-label={zh ? '添加图片' : 'Add images'} onClick={() => input.current?.click()}>
            {processing ? <Spinner label={zh ? '处理图片中' : 'Processing images'} /> : <PlusIcon size={24} aria-hidden />}
          </Button>
        )}
      </div>
      <small>{zh ? '最多附带 3 张，每张最大 1 MB' : 'Up to 3 images, 1 MB each'}</small>
    </div>
  )
}

export function MessageImages({ auth, ticket, files }: { auth: Auth; ticket: string; files: MessageFile[] }) {
  const [items, set] = useState<Picture[]>(() => files.map(({ id, expired }) => ({ id, expired })))
  const { session, guest } = auth
  const host = useRef<HTMLDivElement>(null)
  const [visible, start] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        start(true)
        observer.disconnect()
      }
    }, { rootMargin: '200px' })
    observer.observe(host.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    files.forEach(({ id, expired }, index) => {
      if (expired) return
      const update = (item: Picture) => {
        if (!controller.signal.aborted) set(prev => prev.map((p, i) => i === index ? item : p))
      }
      void ask<{ url: string }>({ session, guest }, { action: 'access', id: ticket, asset: id }, controller.signal)
        .then(({ url }) => update({ id, src: url }), () => update({ id, failed: true }))
    })
    return () => controller.abort()
  }, [files, session, guest, ticket, visible])
  return (
    <div ref={host} className={styles.files}>
      <Pictures items={items} access={(asset, download) =>
        ask<{ url: string }>(auth, { action: 'access', id: ticket, asset, download })} />
    </div>
  )
}

function Pictures({ items, access, remove, disabled }: {
  items: Picture[]
  access?: (id: string, download: boolean) => Promise<{ url: string }>
  remove?: (index: number) => void
  disabled?: boolean
}) {
  const zh = usePreferences().locale === 'zh'
  const [index, select] = useState(-1)
  const [failed, mark] = useState<string[]>([])
  const [url, show] = useState('')
  const [problem, fail] = useState(false)
  const [downloading, download] = useState(false)
  const current = items[index]
  const active = useRef(0)
  useEffect(() => () => { active.current++ }, [])
  function open(i: number) {
    const generation = ++active.current
    select(i)
    fail(false)
    show('')
    if (i < 0) return
    if (!access) return show(items[i].src ?? '')
    void access(items[i].id, false).then(
      data => { if (active.current === generation) show(data.url) },
      () => { if (active.current === generation) fail(true) },
    )
  }
  async function save() {
    if (!current || !url) return
    const generation = active.current
    download(true)
    try {
      const a = document.createElement('a')
      a.href = access ? (await access(current.id, true)).url : url
      if (generation !== active.current) return
      a.rel = 'noreferrer'
      a.download = 'attachment.webp'
      a.click()
    } catch {
      if (generation === active.current) fail(true)
    } finally {
      download(false)
    }
  }
  const available = items.flatMap((item, i) => item.expired ? [] : [i])
  const pos = available.indexOf(index)
  const title = zh ? '图片附件' : 'Attachment'
  return <>
    {items.map((item, i) => item.expired ? (
      <small key={item.id}>{zh ? '附件已过期' : 'Attachment expired'}</small>
    ) : (
      <div key={item.id} className={styles.thumb}>
        <button type="button" onClick={() => open(i)} aria-label={title + ' ' + (i + 1)}>
          {item.failed || failed.includes(item.id) ? (zh ? '查看图片' : 'View image')
            : item.src ? <img src={item.src} alt="" referrerPolicy="no-referrer" onError={() => mark(previous => [...previous, item.id])} />
            : <Spinner label={zh ? '加载图片' : 'Loading image'} />}
        </button>
        {remove && <IconButton variant="soft" disabled={disabled} onClick={() => remove(i)}
          aria-label={(zh ? '移除图片 ' : 'Remove image ') + (i + 1)}><XIcon /></IconButton>}
      </div>
    ))}
    {current && <ImageViewer src={url} index={pos} count={available.length}
      onSelect={i => open(available[i])} onClose={() => open(-1)}
      error={problem} onError={() => fail(true)} retry={() => open(index)}
      saving={downloading} save={save} />}
  </>
}
