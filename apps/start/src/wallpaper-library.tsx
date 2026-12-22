import { throwIfAborted } from '@gofurry/account/request-signal'
import { ExternalLink } from '@gofurry/browser/external-links'
import { AcrylicInput } from './ui/controls'
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { Tabs } from '@base-ui/react/tabs'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { StartEmptyState, StartSkeleton } from './ui/feedback'
import { StartPagination } from './ui/pagination'
import { LibraryImage, WallpaperCard, WallpaperPin } from './wallpaper-card'
import { useStartPreferences } from './preferences'
import { useStartMotion } from './ui/motion'
import { safeLink, wallpaperRequest, WallpaperError, type Wallpaper, type WallpaperPage } from './wallpaper-api'
import { useWallpaper } from './wallpaper-state'
import { LocalPanel, LocalDetail, readLocalPreview, type LocalPreviewCache, type LocalSelection } from './local-wallpaper-panel'
import { localMetadata, localWallpaperFailure, type LocalFile } from './local-wallpapers'
import styles from './wallpaper-library.module.scss'
import settings from './ui/overlays.module.scss'

export function WallpaperLibrary({ open, close, finalFocus }: { open: boolean; close: () => void; finalFocus: RefObject<HTMLButtonElement | null> }) {
  const { locale } = useStartPreferences(), timing = useStartMotion(0.34)
  const heading = locale === 'zh' ? '壁纸库' : 'Wallpaper library'
  return <Dialog.Root open={open} onOpenChange={value => { if (!value) close() }}>
    <AnimatePresence>{open && <Dialog.Portal keepMounted>
      <Dialog.Backdrop className={settings.backdrop} render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={timing} />} />
      <Dialog.Popup data-wallpaper-library className={styles.dialog} finalFocus={finalFocus} render={<motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={timing} />}>
        <header className={styles.header}><Dialog.Title>{heading}</Dialog.Title><Dialog.Close className={styles.iconButton} aria-label={locale === 'zh' ? '关闭壁纸库' : 'Close wallpaper library'}><XIcon size={20} /></Dialog.Close></header>
        <Dialog.Description className={styles.srOnly}>{locale === 'zh' ? '浏览不会改变背景。固定图片或应用当前来源后生效。' : 'Browsing only previews. Pin an image or apply a source to change the background.'}</Dialog.Description>
        <LibraryContent />
      </Dialog.Popup>
    </Dialog.Portal>}</AnimatePresence>
  </Dialog.Root>
}

function LibraryContent() {
  const { locale } = useStartPreferences(), zh = locale === 'zh'
  const { preference, choose, current, error, restoreLocalPreference } = useWallpaper()
  const [tab, setTab] = useState(preference?.source === 'local' ? 'local' : 'featured'), [visitedLocal, visitLocal] = useState(tab === 'local')
  const [query, setQuery] = useState(''), [debounced, setDebounced] = useState(''), [page, setPage] = useState(1)
  const [result, setResult] = useState<WallpaperPage | null>(null), [loading, setLoading] = useState(true), [status, setStatus] = useState('')
  const [selected, select] = useState<Wallpaper | null>(current), [selectedLocal, selectLocal] = useState<LocalSelection | null>(null)
  const [focusedLocal, focusLocal] = useState<LocalFile | null>(null), [previewing, setPreviewing] = useState(false), [previewError, setPreviewError] = useState('')
  const pages = useRef(new Map<string, { value: WallpaperPage; at: number }>()), previews = useRef<LocalPreviewCache>(new Map()), previewWork = useRef<AbortController | null>(null)
  const group = useId(), timing = useStartMotion(0.34)
  useEffect(() => { const timer = setTimeout(() => { setDebounced(query); setPage(1) }, 300); return () => clearTimeout(timer) }, [query])
  useEffect(() => () => { previewWork.current?.abort(); previews.current.clear() }, [])
  useEffect(() => () => { if (selectedLocal) URL.revokeObjectURL(selectedLocal.url) }, [selectedLocal?.url])
  useEffect(() => {
    if (tab !== 'featured') return
    const abort = new AbortController(), key = page + ':' + debounced
    setStatus('')
    const cached = pages.current.get(key)
    if (cached && Date.now() - cached.at < 30000) { setResult(cached.value); setLoading(false); return }
    // Keep the displayed page and its pager together until its replacement arrives.
    setLoading(true)
    void wallpaperRequest<WallpaperPage>('?page=' + page + '&page_size=9&q=' + encodeURIComponent(debounced), abort.signal).then(value => {
      if (abort.signal.aborted) return
      setResult(value); setLoading(false)
      if (pages.current.size >= 3) pages.current.delete(pages.current.keys().next().value!)
      pages.current.set(key, { value, at: Date.now() })
    }).catch(e => { if (!abort.signal.aborted) { setStatus(e instanceof WallpaperError ? e.state : 'unavailable'); setLoading(false) } })
    return () => abort.abort()
  }, [tab, page, debounced])
  const showLocal = async (file: LocalFile) => {
    previewWork.current?.abort()
    const abort = new AbortController(); previewWork.current = abort
    focusLocal(file); setPreviewing(true); setPreviewError('')
    let url = ''
    try {
      const image = await readLocalPreview(file, abort.signal, previews.current)
      url = image.url
      const fields = await localMetadata(file, abort.signal)
      throwIfAborted(abort.signal)
      selectLocal({ file, ...image, fields }); url = ''; setPreviewing(false)
    } catch (error) {
      if (!abort.signal.aborted) { setPreviewing(false); setPreviewError(localWallpaperFailure(error)) }
    }
    finally { if (url) URL.revokeObjectURL(url) }
  }
  const showOfficial = (item: Wallpaper) => { previewWork.current?.abort(); setPreviewing(false); setPreviewError(''); focusLocal(null); selectLocal(null); select(item) }
  const pinned = (item: Wallpaper) => preference?.source === 'official' && preference.mode === 'fixed' && preference.fixedId === item.id
  const pin = (item: Wallpaper) => choose({ version: 1, source: 'official', mode: pinned(item) ? 'random' : 'fixed', ...(!pinned(item) ? { fixedId: item.id } : {}) })
  const text = (cn: string, en: string) => zh ? cn : en
  const messages: Record<string, string> = {
    empty: text('精选目录暂无已发布壁纸。', 'No published wallpapers.'), unavailable: text('壁纸服务暂不可用，请稍后重试。', 'Wallpaper service unavailable. Try again later.'),
    network: text('网络连接失败。', 'Network request failed.'), timeout: text('请求超时，请重试。', 'Request timed out.'),
    cdn: text('壁纸图片加载失败，保留可用画面。', 'Image failed; keeping the available background.'),
    'no-folder': text('请在本地页选择文件夹。', 'Choose a folder in Local.'),
    permission: text('无法读取已保存的文件夹，请在本地页恢复访问。', 'Restore access to the saved folder in Local.'),
    missing: text('本地文件不存在，请刷新文件列表。', 'Local file missing. Refresh the folder.'), localempty: text('所选文件夹中没有可用的静态图片。', 'No supported static images in the folder.'),
    format: text('图片无法解码、为动态格式或超出安全尺寸。', 'Image cannot be decoded, is animated, or exceeds size limits.'),
    'local-load': text('暂时无法加载本地壁纸，请重试。', 'Local wallpaper could not load. Try again.'),
    removed: text('固定的精选壁纸已下架，已恢复精选随机。', 'Pinned wallpaper was removed. Featured random is restored.'),
  }
  const displayedPage = result?.page ?? page
  return <div className={styles.workspace}>
    <section className={styles.detail} aria-label={text('壁纸预览', 'Wallpaper preview')} aria-busy={previewing}>
      {selectedLocal ? <LocalDetail selection={selectedLocal} /> : <>
        <div className={styles.preview}>{selected ? <><LibraryImage key={selected.id} src={selected.preview.url} /><WallpaperPin preview pinned={pinned(selected)} onClick={() => pin(selected)} label={pinned(selected) ? text('取消固定', 'Unpin') : text('固定壁纸', 'Pin wallpaper')} /></> : <span>{text('选择图片预览', 'Select an image to preview')}</span>}</div>
        {selected && <>
          <h3>{selected.title}</h3>
          <dl><dt>{text('分辨率', 'Resolution')}</dt><dd>{selected.image.width} × {selected.image.height}</dd><dt>{text('格式 / 大小', 'Format / Size')}</dt><dd>{selected.image.content_type?.replace('image/', '').toUpperCase()} · {formatBytes(selected.image.bytes)}</dd>
            {selected.created_at && <><dt>{text('创建', 'Created')}</dt><dd>{formatDate(selected.created_at, locale)}</dd></>}{selected.published_at && <><dt>{text('发布', 'Published')}</dt><dd>{formatDate(selected.published_at, locale)}</dd></>}
            {selected.credit && <><dt>{text('署名', 'Credit')}</dt><dd>{selected.credit}</dd></>}
          </dl>
          {safeLink(selected.source_url) && <ExternalLink href={safeLink(selected.source_url)} target="_blank" rel="noreferrer">{text('来源与声明', 'Source and declaration')}</ExternalLink>}
        </>}
      </>}
      {(error || previewError) && <p role="status">{messages[previewError || error] || messages.unavailable}</p>}
      {!previewError && error === 'local-load' && <button type="button" className={styles.restore} onClick={restoreLocalPreference}>
        {text('重试壁纸', 'Retry wallpaper')}
      </button>}
    </section>
    <LayoutGroup id={group}><Tabs.Root value={tab} onValueChange={value => { setTab(String(value)); if (value === 'local') visitLocal(true) }} className={styles.browser}>
      <Tabs.List className={styles.tabs} aria-label={text('壁纸来源', 'Wallpaper source')}>
        <Tabs.Tab value="featured" className={styles.tab}>{text('精选', 'Featured')}{tab === 'featured' && <motion.span className={styles.tabIndicator} layoutId="source" transition={timing} />}</Tabs.Tab>
        <Tabs.Tab value="local" className={styles.tab}>{text('本地', 'Local')}{tab === 'local' && <motion.span className={styles.tabIndicator} layoutId="source" transition={timing} />}</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="featured" keepMounted tabIndex={-1} className={styles.panel}>
        <div className={styles.tools}><AcrylicInput aria-label={text('搜索精选壁纸', 'Search Featured wallpapers')} placeholder={text('搜索标题或署名', 'Search title or credit')} value={query} maxLength={128} onChange={e => setQuery(e.target.value)} className={styles.search} /><ApplyWallpapers source="official" /></div>
        <div className={styles.grid} aria-busy={loading} inert={loading}>
          {!result && loading ? Array.from({ length: 9 }, (_, i) => <StartSkeleton key={i} className={styles.skeleton} />) : result?.backgrounds.map(item =>
            <WallpaperCard key={item.id} name={item.title} media={<LibraryImage src={item.preview.url} />}
              selected={!selectedLocal && selected?.id === item.id} pinned={pinned(item)}
              previewLabel={text('预览 ', 'Preview ') + item.title}
              pinLabel={(pinned(item) ? text('取消固定 ', 'Unpin ') : text('固定 ', 'Pin ')) + item.title}
              onSelect={() => showOfficial(item)} onPin={() => pin(item)} />)}
          {status && <p role="status">{messages[status] ?? messages.unavailable}</p>}{!loading && result?.total === 0 && <StartEmptyState>{debounced ? text('没有匹配的壁纸。', 'No matching wallpapers.') : messages.empty}</StartEmptyState>}
        </div>
        <StartPagination variant="numbered" page={displayedPage} pages={Math.max(1, Math.min(1000, Math.ceil((result?.total ?? 0) / 9)))}
          disabled={loading || !result}
          onChange={setPage} className={styles.pagination} />
      </Tabs.Panel>
      <Tabs.Panel value="local" keepMounted tabIndex={-1} className={styles.panel}>{visitedLocal && <LocalPanel active={tab === 'local'} selected={focusedLocal ?? selectedLocal?.file ?? null} select={file => void showLocal(file)} cache={previews.current} />}</Tabs.Panel>
    </Tabs.Root></LayoutGroup>
  </div>
}

export function ApplyWallpapers({ source, disabled = false }: { source: 'official' | 'local'; disabled?: boolean }) {
  const { choose, preference } = useWallpaper(), { locale } = useStartPreferences()
  const label = source === 'official' ? locale === 'zh' ? '应用精选壁纸' : 'Use Featured wallpapers' : locale === 'zh' ? '应用本地壁纸' : 'Use Local wallpapers'
  return <button className={styles.iconButton} aria-label={label} aria-pressed={preference?.source === source && preference.mode === 'random'} disabled={disabled} onClick={() => choose({ version: 1, source, mode: 'random' })}><CheckIcon size={19} /></button>
}

export const formatBytes = (n: number) => Number.isFinite(n) ? n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB' : ''
export const formatDate = (s: string, locale: string) => new Date(s).toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-US')
