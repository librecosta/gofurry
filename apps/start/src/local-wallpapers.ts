import { useStartPreferences } from './preferences'
import { abortReason, throwIfAborted, withRequestSignal } from '@gofurry/account/request-signal'
import { useCallback, useEffect, useRef, useState } from 'react'

export interface DirectoryHandle {
  kind: 'directory'; name: string
  values(): AsyncIterable<DirectoryHandle | FileHandle>
  getDirectoryHandle(name: string): Promise<DirectoryHandle>
  getFileHandle(name: string): Promise<FileHandle>
  queryPermission(options: { mode: 'read' }): Promise<PermissionState>
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>
}
interface FileHandle { kind: 'file'; name: string; getFile(): Promise<File> }
export type LocalFile = { path: string; name: string; size: number; modified: number; getFile: () => Promise<File> }
type LocalFailure = 'no-folder' | 'permission' | 'missing' | 'format' | 'localempty' | 'local-load'
class LocalWallpaperError extends Error {
  constructor(readonly state: LocalFailure) { super(state) }
}

export function localWallpaperFailure(error: unknown): LocalFailure {
  if (error instanceof LocalWallpaperError) return error.state
  if (error instanceof DOMException) {
    if (error.name === 'NotFoundError') return 'missing'
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'permission'
  }
  return 'local-load'
}

const supported = /\.(jpe?g|png|webp|avif)$/i
async function handleStore(value?: DirectoryHandle) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('gofurry.start.wallpapers', 1); r.onupgradeneeded = () => r.result.createObjectStore('handles'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); r.onblocked = () => reject(new Error('blocked')) })
  try { return await new Promise<DirectoryHandle | undefined>((resolve, reject) => { const tx = db.transaction('handles', value ? 'readwrite' : 'readonly'), store = tx.objectStore('handles'), r = value ? store.put(value, 'local') : store.get('local'); tx.oncomplete = () => resolve(value ?? r.result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error) }) } finally { db.close() }
}
export function useLocalFolder(preview = false) {
  const { storageWarning } = useStartPreferences()
  const root = useRef<DirectoryHandle | null | undefined>(undefined), index = useRef<LocalFile[]>([]), work = useRef<AbortController | null>(null)
  const loading = useRef<Promise<DirectoryHandle | undefined> | undefined>(undefined)
  const lastRandom = useRef('')
  const [files, setFiles] = useState<LocalFile[]>([]), [status, setStatus] = useState(''), [persistent, setPersistent] = useState(true)
  const cancel = useCallback(() => { work.current?.abort(); work.current = null; setStatus(value => value === 'scanning' ? '' : value) }, [])
  useEffect(() => () => cancel(), [cancel])
  const readRoot = useCallback(async () => {
    if (root.current !== undefined) return root.current
    if (preview) return null
    const pending = loading.current ??= handleStore()
    try {
      const saved = await pending
      if (root.current === undefined) root.current = saved ?? null
      return root.current
    } finally {
      if (loading.current === pending) loading.current = undefined
    }
  }, [preview])
  const getRoot = useCallback(async () => {
    const handle = await readRoot()
    if (!handle) throw new LocalWallpaperError('no-folder')
    if (await handle.queryPermission({ mode: 'read' }) !== 'granted') throw new LocalWallpaperError('permission')
    return handle
  }, [readRoot])
  const scan = useCallback(async (signal?: AbortSignal, provided?: DirectoryHandle) => {
    cancel(); const controller = new AbortController(); work.current = controller
    return withRequestSignal([signal, controller.signal], undefined, async combined => {
      setStatus('scanning')
      try {
        const handle = provided ?? await getRoot(), out: LocalFile[] = []
        let visited = 0, limited = false
        async function walk(dir: DirectoryHandle, prefix: string, depth: number) {
          if (depth > 16) { limited = true; return }
          for await (const entry of dir.values()) {
            throwIfAborted(combined)
            if (++visited > 10000 || out.length >= 2000) { limited = true; return }
            const path = prefix + entry.name
            if (entry.kind === 'directory') await walk(entry, `${path}/`, depth + 1)
            else if (supported.test(entry.name)) {
              const file = await entry.getFile(); throwIfAborted(combined)
              if (file.size <= 50 * 1024 * 1024) out.push({ path, name: entry.name, size: file.size, modified: file.lastModified, getFile: () => entry.getFile() })
            }
            // Yield during metadata-only traversal; no bulk image decoding.
            if (visited % 32 === 0) await new Promise(resolve => setTimeout(resolve, 0))
            if (limited) return
          }
        }
        await walk(handle, '', 0); throwIfAborted(combined)
        out.sort((a,b) => a.path.localeCompare(b.path)); index.current = out; setFiles(out); setStatus(limited ? 'limited' : '')
        return out
      } catch (error) {
        if (!combined.aborted) {
          const state = localWallpaperFailure(error)
          setStatus(state === 'no-folder' || state === 'permission' ? state : 'scanfailed')
        }
        throw error
      }
    })
  }, [cancel, getRoot])
  const browse = useCallback(async () => { if (!index.current.length) try { await scan() } catch { /* Local status explains the failure. */ } }, [scan])
  const restore = useCallback(async () => {
    // Scan has already loaded the saved handle. Request before awaiting any
    // storage or permission check so the browser retains the click activation.
    const handle = root.current
    if (!handle) return false
    setStatus('restoring')
    try {
      if (await handle.requestPermission({ mode: 'read' }) !== 'granted') {
        setStatus('permission')
        return false
      }
    } catch {
      setStatus('permission')
      return false
    }
    try { await scan(undefined, handle) } catch { /* Permission is restored even if this listing was interrupted. */ }
    return true
  }, [scan])
  const pick = useCallback(async () => {
    try {
      const picker = (window as Window & { showDirectoryPicker?: (options: { mode: 'read'; id: string }) => Promise<DirectoryHandle> }).showDirectoryPicker
      if (!picker) return false
      const handle = await picker({ mode: 'read', id: 'gofurry-start-wallpaper' })
      if (await handle.queryPermission({ mode: 'read' }) !== 'granted') { setStatus('scanfailed'); return }
      root.current = handle; setPersistent(true)
      index.current = []; setFiles([])
      if (!preview) try { await handleStore(handle) } catch { setPersistent(false); storageWarning() }
      await scan(undefined, handle); return true
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setStatus('scanfailed') }
  }, [scan, preview, storageWarning])
  const fallback = useCallback((selected: FileList) => {
    cancel(); root.current=null; setPersistent(false)
    const out:LocalFile[]=[];let visited=0,limited=false
    for(const file of selected){
      if(++visited>10000 || out.length>=2000){limited=true;break}
      const parts=file.webkitRelativePath.split('/').slice(1)
      if(parts.length>17){limited=true;continue}
      if(supported.test(file.name) && file.size<=50*1024*1024)out.push({path:parts.join('/') || file.name,name:file.name,size:file.size,modified:file.lastModified,getFile:async()=>file})
    }
    index.current=out;setFiles(out);setStatus(limited?'limited':'')
  }, [cancel])
  const resolve = useCallback(async (path: string | undefined, signal: AbortSignal) => {
    let file: File
    if (path) {
      const existing=index.current.find(f=>f.path===path)
      if (existing) file=await existing.getFile()
      else { let dir=await getRoot(); const parts=path.split('/'); for (const part of parts.slice(0,-1)) dir=await dir.getDirectoryHandle(part); file=await (await dir.getFileHandle(parts[parts.length - 1]!)).getFile() }
    } else {
      const items=index.current.length?index.current:await scan(signal)
      if (!items.length) throw new LocalWallpaperError('localempty')
      const candidates=items.length>1?items.filter(f=>f.path!==lastRandom.current):items, selected=candidates[Math.floor(Math.random()*candidates.length)]
      file=await selected.getFile();lastRandom.current=selected.path
    }
    throwIfAborted(signal); await validateLocal(file); throwIfAborted(signal)
    await withLocalBudget(signal, async () => {
      const bitmap = await decodeLocal(file)
      bitmap.close()
    })
    throwIfAborted(signal); return file
  }, [getRoot, scan])
  return { files, status, persistent, restore, pick, fallback, browse, scan, cancel, resolve }
}

// Reject animated variants and large files before invoking a decoder. No EXIF/GPS upload.
export async function validateLocal(file: File) {
  if (!supported.test(file.name) || file.size > 50*1024*1024) throw new LocalWallpaperError('format')
  const header = new Uint8Array(await file.slice(0,524288).arrayBuffer()), text = new TextDecoder('latin1').decode(header)
  if (/\.webp$/i.test(file.name) && text.includes('ANIM') || /\.png$/i.test(file.name) && text.includes('acTL') || /\.avif$/i.test(file.name) && text.slice(0,128).includes('avis')) throw new LocalWallpaperError('format')
}
// A single decoder budget is shared by page thumbnails and selected-file metadata.
let decoding=false
const waiting: { start:()=>void; cancel:()=>void }[]=[]
async function withLocalBudget<T>(signal:AbortSignal, run:()=>Promise<T>):Promise<T> {
  throwIfAborted(signal)
  if (decoding) await new Promise<void>((resolve,reject)=>{
    if(waiting.length>=12){reject(new LocalWallpaperError('local-load'));return}
    const entry={start:()=>{signal.removeEventListener('abort',entry.cancel);resolve()},cancel:()=>{const i=waiting.indexOf(entry);if(i>=0)waiting.splice(i,1);reject(abortReason(signal))}}
    waiting.push(entry);signal.addEventListener('abort',entry.cancel,{once:true})
  })
  decoding=true
  try{throwIfAborted(signal);return await run()}finally{const next=waiting.shift();if(next)next.start();else decoding=false}
}
async function decodeLocal(file: File) {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'InvalidStateError' || error.name === 'EncodingError')) throw new LocalWallpaperError('format')
    throw error
  }
  if (bitmap.width * bitmap.height > 36000000 || bitmap.width > 16384 || bitmap.height > 16384) {
    bitmap.close()
    throw new LocalWallpaperError('format')
  }
  return bitmap
}

export async function localThumbnail(entry: LocalFile, signal: AbortSignal) {
  return withLocalBudget(signal,async () => {
    throwIfAborted(signal); const file=await entry.getFile(); await validateLocal(file); throwIfAborted(signal)
    const bitmap=await decodeLocal(file)
    try {
      throwIfAborted(signal)
      const canvas=document.createElement('canvas'), ratio=Math.min(1,480/bitmap.width,270/bitmap.height)
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height)
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('decode')),'image/webp',.78)); throwIfAborted(signal)
      return { url:URL.createObjectURL(blob),blob,width:bitmap.width,height:bitmap.height }
    } finally { bitmap.close() }
  })
}
export async function localMetadata(entry: LocalFile, signal: AbortSignal) {
  const file=await entry.getFile();await validateLocal(file);throwIfAborted(signal)
  const fields=['DateTimeOriginal','CreateDate','Make','Model','LensModel','FNumber','ISO','ExposureTime','Artist','Copyright']
  let exif: Record<string,unknown> = {}
  try {
    const { parse } = await import('exifr')
    exif = await withLocalBudget(signal, async () => await parse(file, { pick: fields, gps: false, icc: false, xmp: false, iptc: false }) ?? {})
  } catch { /* Basic metadata remains available if the parser or format is unavailable. */ }
  throwIfAborted(signal);return Object.entries(exif).filter(([key,value])=>fields.includes(key) && value!==undefined).map(([key,value])=>[key,value instanceof Date?value.toLocaleString():String(value).slice(0,500)])
}
