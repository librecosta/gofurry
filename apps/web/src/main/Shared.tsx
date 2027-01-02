import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/ssr/DotsThree'
import { FlagIcon } from '@phosphor-icons/react/dist/ssr/Flag'
import { DropdownMenu, MenuItem, Tooltip } from './ui/overlays'
import { ReportDialog } from './shared/ReportDialog'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/ssr/DownloadSimple'
import { CheckSquareIcon } from '@phosphor-icons/react/dist/ssr/CheckSquare'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { useState, useLayoutEffect, useEffect, useRef } from 'react'
import { request, type Signed, type Self } from '@gofurry/account/client'
import { Button, IconButton } from './ui/actions'
import { Spinner, EmptyState } from './ui/feedback'
import { Volume, volumeEnd, segment } from '../../../workspace/src/features/resources/volume'
import {
  DownloadLimit,
  withBackoff,
  safeGet,
  saveBlob,
  label,
  filename,
  fetchPicture,
  stateKey,
  type Photo,
  type Data,
  type Load,
} from './shared/access'
import { CopyDialog } from './shared/SaveDialog'
import { GuestBar, AccessState, login } from './shared/GuestShell'
import { PhotoViewer, PhotoGrid } from './shared/Photos'
import { PageContainer } from './ui/page-container'
import css from './Shared.module.scss'
export function Shared({ slug }: { slug: string }) {
  return <Visit key={slug} slug={slug} />
}
function Visit({ slug }: { slug: string }) {
  const [report, setReport] = useState(false)
  const [z, setZh] = useState(false)
  const [data, show] = useState<Data>(),
    [gate, block] = useState('')
  const returnTo = useRef<{ y: number; index: number } | null>(null)
  const [selecting, mode] = useState(false)
  const [busy, wait] = useState(false),
    [error, fail] = useState('')
  const [index, view] = useState(-1)
  const [selected, pick] = useState<string[]>([]),
    [copies, copy] = useState<Photo[]>()
  const [self, account] = useState<Signed>(),
    [part, setPart] = useState<{ photos: Photo[]; offset: number; retry?: boolean }>()
  const [progress, tick] = useState('')
  const token = useRef(''),
    sentinel = useRef<HTMLDivElement>(null)
  const current = useRef<AbortController | null>(null)
  const photos = data?.items ?? [],
    active = photos[index]
  const load: Load = async (r, signal) => {
    const response = await fetch('/shared-access', {
      method: 'POST',
      body: JSON.stringify({ ...r, slug, proof: token.current }),
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal,
    })
    if (response.status === 429) throw new DownloadLimit(response)
    if (!response.ok) throw Error('error')
    const d = (await response.json()) as Data
    // Hidden directory paths are null on the wire, including for single images.
    for (const item of d.items ?? []) item.path ??= []
    signal?.throwIfAborted()
    if (d.proof) {
      token.current = d.proof
      try {
        sessionStorage.setItem('visit.' + slug, d.proof)
      } catch {}
    }
    if (d.gate) {
      if (d.gate === 'privacy') throw Error(d.gate)
      endSelection()
      setPart(undefined)
      view(-1)
      block(d.gate)
      setReport(false)
      show(undefined)
      copy(undefined)
      throw Error(d.gate)
    }
    if (
      data &&
      r.action !== 'visit' &&
      (data.download !== d.download || data.strip !== d.strip || data.save !== d.save || data.bulk !== d.bulk)
    ) {
      throw Error('gallery_changed')
    }
    return d
  }
  async function run(fn: (signal: AbortSignal) => Promise<void>) {
    if (current.current) return
    const c = new AbortController()
    current.current = c
    wait(true)
    fail('')
    try {
      await fn(c.signal)
    } catch (e) {
      if (!c.signal.aborted) fail((e as Error).message)
    } finally {
      if (current.current === c) {
        current.current = null
        wait(false)
        tick('')
      }
    }
  }
  function first(input = '') {
    void run(async signal => {
      const d = await load({ action: 'visit', password: input }, signal)
      if (signal.aborted) return
      block('')
      endSelection()
      setPart(undefined)
      show(d)
      view(d.total === 1 ? 0 : -1)
    })
  }
  useEffect(() => {
    const lang = safeGet('localStorage', 'gf-share-language')
    setZh(lang ? lang === 'zh' : navigator.language.startsWith('zh'))
    if (slug === 'return') {
      const saved = safeGet('sessionStorage', stateKey)
      if (saved && /^[0-9a-f]{52}$/.test(saved)) location.replace('/s/' + saved)
      else block('missing')
      return
    }
    if (!/^[0-9a-f]{52}$/.test(slug)) {
      block('missing')
      return
    }
    try {
      token.current = sessionStorage.getItem('visit.' + slug) ?? ''
    } catch {}
    first()
    return () => {
      current.current?.abort()
      current.current = null
    }
  }, [slug])
  useEffect(() => {
    if (data && safeGet('sessionStorage', stateKey) === slug) {
      sessionStorage.removeItem(stateKey)
      const stored = safeGet('sessionStorage', 'gf-save-items')
      sessionStorage.removeItem('gf-save-items')
      if (!stored || !data.save) return
      let ids: unknown
      try {
        ids = JSON.parse(stored)
      } catch {
        return
      }
      if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string')) return
      const selection = ids as string[]

      void run(async signal => {
        const list = await all(signal, selection)
        if (list.length) {
          if (data.total > 1) {
            pick(selection)
            mode(true)
          }
          await save(list, signal, true)
        }
      })
    }
  }, [data])
  function step(delta: number) {
    if (index + delta < 0) return
    if (index + delta < photos.length) view(index + delta)
    else if (data && data.total > photos.length) more(true)
  }
  function more(advance = false) {
    if (!data || photos.length >= data.total) return
    void run(async signal => {
      const d = await load({ action: 'page', page: Math.ceil(photos.length / 36) }, signal)
      const extra = d.items.filter(i => !photos.some(p => i.id === p.id))
      if (extra.length !== d.items.length || d.total !== data.total || !extra.length)
        throw Error('gallery_changed')
      show({ ...data, total: d.total, items: [...photos, ...extra] })
      // A delayed page must not reopen the viewer or override a step back.
      if (advance) view(current => (current === index ? photos.length : current))
    })
  }
  useEffect(() => {
    const node = sentinel.current
    if (!node || active || error || busy) return
    const io = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) more()
    })
    io.observe(node)
    return () => io.disconnect()
  }, [data, active, error, busy])
  function waiting(seconds: number) {
    tick(z ? `请求频繁，${seconds} 秒后重试` : `Rate limited. Retrying in ${seconds}s.`)
  }
  async function all(signal: AbortSignal, ids?: string[]) {
    const list = new Map(photos.map(p => [p.id, p]))
    for (let i = Math.ceil(photos.length / 36); i < Math.ceil((data?.total ?? 0) / 36); i++) {
      if (ids?.every(id => list.has(id))) break
      const d = await withBackoff(() => load({ action: 'page', page: i }, signal), signal, waiting)
      if (d.total !== data?.total) throw Error('gallery_changed')
      d.items.forEach(p => list.set(p.id, p))
    }
    if ((ids && !ids.every(id => list.has(id))) || (!ids && list.size !== data?.total))
      throw Error('gallery_changed')
    return [...list.values()].filter(p => !ids || ids.includes(p.id))
  }
  async function save(list: Photo[], signal: AbortSignal, returning = false) {
    const user = await request<Self>('me', { signal })
    if (!user.authenticated) {
      if (returning) return
      if (
        !login(
          slug,
          list.map(x => x.id),
        )
      )
        throw Error('error')
      return
    }
    account(user)
    copy(list)
  }
  async function download(list: Photo[], start: number, signal: AbortSignal) {
    const read = (p: Photo) => withBackoff(() => fetchPicture(load, p, 'download', signal), signal, waiting)
    if (list.length === 1) {
      const p = list[0]
      saveBlob((await read(p)).blob, filename(p))
      return
    }
    setPart({ photos: list, offset: start, retry: true })
    const end = volumeEnd(list, start)
    const zip = new Volume()
    for (let n = start; n < end; n++) {
      signal.throwIfAborted()
      tick(n + 1 + ' / ' + list.length)
      const p = list[n]
      const blob = (await read(p)).blob
      await zip.add(
        [...p.path.map((name, n) => segment({ name, id: String(n + 1) })), filename(p)].join('/'),
        [new Uint8Array(await blob.arrayBuffer())],
      )
    }
    signal.throwIfAborted()
    saveBlob(zip.finish(), 'GoFurry-' + (start + 1) + '-' + end + '.zip')
    setPart(end < list.length ? { photos: list, offset: end } : undefined)
  }
  function open(n: number) {
    history.pushState({ ...history.state, sharedViewer: true }, '')
    returnTo.current = { y: window.scrollY, index: n }
    window.scrollTo({ top: 0, behavior: 'instant' })
    view(n)
  }
  useLayoutEffect(() => {
    if (index >= 0 || !returnTo.current) return
    const { index: n, y } = returnTo.current
    returnTo.current = null
    let attempts = 0
    let frame = 0
    function restoreTile() {
      if (!attempts) window.scrollTo({ top: y, behavior: 'instant' })
      const tile = document.querySelector<HTMLButtonElement>('[data-photo="' + n + '"]')
      if (!tile && attempts++ < 5) {
        frame = requestAnimationFrame(restoreTile)
        return
      }
      tile?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      tile?.focus({ preventScroll: true })
    }
    frame = requestAnimationFrame(restoreTile)
    return () => cancelAnimationFrame(frame)
  }, [index])
  function endSelection() {
    mode(false)
    pick([])
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !copies && !active && !document.querySelector('[role="dialog"]'))
        endSelection()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [active, copies])
  const selection = selecting && !active
  const count = active ? 1 : selection ? selected.length : (data?.total ?? 0)
  const allowed = data && data.total > 1 && (data.save || (data.bulk && data.download !== 'view'))
  const canDownload = data?.download !== 'view' && (!!active || data?.bulk)
  const allPicked = selected.length === data?.total
  function take(saving: boolean) {
    void run(async signal => {
      const rows = active ? [active] : await all(signal, selection ? selected : undefined)
      if (saving) await save(rows, signal)
      else {
        setPart(undefined)
        await download(rows, 0, signal)
      }
    })
  }
  const title = data?.title || (z ? '图片分享' : data?.total === 1 ? 'Image share' : 'Shared photos')
  const downloadLabel = active
    ? data?.download === 'preview'
      ? z
        ? '下载预览图'
        : 'Download preview'
      : z
        ? '下载原图'
        : 'Download original'
    : selection
      ? z
        ? '下载所选'
        : 'Download selected'
      : z
        ? '下载全部'
        : 'Download all'
  const saveLabel = active
    ? z
      ? '保存到我的图库'
      : 'Save to my gallery'
    : selection
      ? z
        ? '保存所选'
        : 'Save selected'
      : z
        ? '保存全部'
        : 'Save all'
  return (
    <PageContainer as="main" className={css.page} lang={z ? 'zh-CN' : 'en'}>
      <GuestBar
        z={z}
        language={() => {
          setZh(!z)
          try {
            localStorage.setItem('gf-share-language', z ? 'en' : 'zh')
          } catch {}
        }}
        slug={slug}
      />
      {report && data?.report && <ReportDialog target={data.report} z={z} close={() => setReport(false)} />}
      {!data ? (
        <AccessState gate={gate} error={error} busy={busy} submit={first} z={z} />
      ) : (
        <>
          <div className={css.head} data-preview={!!active || undefined}>
            <section>
              <h1>{title}</h1>
              {data.description && <p>{data.description}</p>}
              {!active && (
                <div className={css.meta}>
                  {data.identity && <span>{data.identity}</span>}
                  {data.total > 1 && <span>{data.total + (z ? ' 张图片' : ' photos')}</span>}
                </div>
              )}
            </section>
            {!!data.total && (
              <div className={css.actions}>
                {data.report && (
                  <DropdownMenu
                    trigger={
                      <IconButton aria-label={z ? '更多操作' : 'More actions'}>
                        <DotsThreeIcon weight="bold" />
                      </IconButton>
                    }
                  >
                    <MenuItem icon={<FlagIcon />} onClick={() => setReport(true)}>
                      {z ? '举报分享' : 'Report link'}
                    </MenuItem>
                  </DropdownMenu>
                )}
                {!selection && allowed && !active && (
                  <Button
                    variant="ghost"
                    size="compact"
                    icon={<CheckSquareIcon />}
                    onClick={() => mode(true)}
                  >
                    {z ? '选择' : 'Select'}
                  </Button>
                )}
                {!selection &&
                  canDownload &&
                  (active ? (
                    <Tooltip
                      trigger={
                        <IconButton aria-label={downloadLabel} disabled={busy} onClick={() => take(false)}>
                          <DownloadSimpleIcon />
                        </IconButton>
                      }
                    >
                      {downloadLabel}
                    </Tooltip>
                  ) : (
                    <Button
                      variant={data.save ? 'secondary' : 'primary'}
                      icon={<DownloadSimpleIcon />}
                      disabled={busy}
                      onClick={() => take(false)}
                    >
                      {downloadLabel}
                    </Button>
                  ))}
                {active && data.total > 1 && (
                  <Button
                    autoFocus
                    variant="ghost"
                    size="compact"
                    icon={<ArrowLeftIcon />}
                    onClick={() => history.back()}
                  >
                    {z ? '返回' : 'Back'}
                  </Button>
                )}
                {!selection && data.save && (
                  <Button icon={<PlusIcon />} disabled={busy} onClick={() => take(true)}>
                    {saveLabel}
                  </Button>
                )}
              </div>
            )}
          </div>
          {selection && (
            <div className={css.selection}>
              <strong>{(z ? '已选 ' : 'Selected ') + selected.length + ' / ' + data.total}</strong>
              <Button
                size="compact"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  if (allPicked) pick([])
                  else
                    void run(async signal => {
                      const rows = await all(signal)
                      show({ ...data, items: rows })
                      pick(rows.map(p => p.id))
                    })
                }}
              >
                {allPicked ? (z ? '取消全选' : 'Deselect all') : z ? '全选' : 'Select all'}
              </Button>
              <IconButton aria-label={z ? '退出选择' : 'Exit selection'} onClick={endSelection}>
                <XIcon />
              </IconButton>
              <div className={css.actions}>
                {canDownload && (
                  <Button
                    size="compact"
                    variant={data.save ? 'secondary' : 'primary'}
                    disabled={busy || !count}
                    onClick={() => take(false)}
                  >
                    {downloadLabel}
                  </Button>
                )}
                {data.save && (
                  <Button size="compact" disabled={busy || !count} onClick={() => take(true)}>
                    {saveLabel}
                  </Button>
                )}
              </div>
            </div>
          )}
          {(busy || part || error) && (
            <div className={css.progress}>
              {busy ? (
                <>
                  <Spinner label={z ? '处理中' : 'Working'} />
                  <span role="status">{progress}</span>
                  <Button variant="ghost" onClick={() => current.current?.abort()}>
                    {z ? '停止' : 'Stop'}
                  </Button>
                </>
              ) : (
                part && (
                  <Button onClick={() => void run(s => download(part.photos, part.offset, s))}>
                    {part.retry ? (z ? '重试本卷' : 'Retry ZIP') : z ? '下载下一卷' : 'Next ZIP'} ·{' '}
                    {part.offset} / {part.photos.length}
                  </Button>
                )
              )}
              {error && (
                <>
                  <span role="alert">{label(z, error)}</span>
                  <Button variant="ghost" onClick={() => first()}>
                    {z ? '刷新分享' : 'Reload share'}
                  </Button>
                </>
              )}
            </div>
          )}
          {active ? (
            <PhotoViewer
              z={z}
              data={data}
              load={load}
              index={index}
              step={step}
              close={() => view(-1)}
              blocked={!!copies || !!report}
            />
          ) : !photos.length ? (
            <EmptyState
              title={z ? '此分享暂无可用图片' : 'No photos available'}
              description={z ? '请联系分享者。' : 'Check with the owner.'}
            />
          ) : (
            <>
              <PhotoGrid
                data={data}
                z={z}
                load={load}
                selecting={selecting}
                selected={selected}
                choose={
                  !allowed || busy
                    ? undefined
                    : id => {
                        mode(true)
                        pick(old => (old.includes(id) ? old.filter(x => x !== id) : [...old, id]))
                      }
                }
                open={open}
              />
              {photos.length < data.total && (
                <div className={css.tail} ref={sentinel}>
                  <Button variant="ghost" loading={busy} onClick={() => more()}>
                    {z ? '加载更多' : 'Load more'}
                  </Button>
                </div>
              )}
            </>
          )}
          {copies && self && (
            <CopyDialog
              self={self}
              data={data}
              photos={copies}
              close={() => copy(undefined)}
              load={load}
              z={z}
            />
          )}
        </>
      )}
    </PageContainer>
  )
}
