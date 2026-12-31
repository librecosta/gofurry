import { cleanFile, type Privacy } from './privacy'
import type { Picture } from '../images/images'
import { readOriginal, readTags, shootingTime } from './photography'
import { AccountError, request, write } from '@gofurry/account/client'
import { transferTimeout, type Variant } from '@gofurry/browser/gallery-image'
import { processFile } from './process-file'
import type { Prepared } from './image-processing'

const endpoint = 'gallery/uploads'
const variants: Variant[] = ['original', 'thumbnail', 'preview']
const destinations = [
  'https://edge-dev.gofurry.com/v1/uploads/gallery',
  'https://edge.gofurry.com/v1/uploads/gallery',
]
type Intent = {
  status: 'pending'
  image_id: string
  upload_id: string
  upload_url: string
  expires_at: string
  confirm_before: string
  upload_tokens: Record<Variant, string>
}
type Duplicate = {
  location?: 'gallery' | 'trash' | 'pending'
  status: 'duplicate'
  image_id: string
  folder_id: string | null
}
export type Storage = {
  used_bytes: number
  reserved_bytes: number
  limit_bytes: number
  available_bytes: number
  weekly_bytes: number
  weekly_files: number
  uploaded_bytes: number
  uploaded_files: number
  pending_bytes: number
  pending_files: number
  next_reset: string
  over_since: string | null
}
type State =
  | 'unchanged'
  | 'queued'
  | 'processing'
  | 'authorizing'
  | 'uploading'
  | 'confirming'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'duplicate'
type ImportOptions = { receipt?: string; album?: string; author?: string; source?: string }
type Job = {
  destination?: ImportOptions
  imageID?: string
  albumFailed?: boolean
  id: number
  name: string
  privacy: Privacy
  file?: File
  base?: Picture
  prepared?: Prepared
  cleaning?: boolean
  existing?: string
  location?: Duplicate['location']
  folder: string | null
  state: State
  progress: number
  error?: string
  controller: AbortController
  intent?: Intent
  hashes?: string
  receipts: Partial<Record<Variant, string>>
}
function put(
  job: Job,
  intent: Intent,
  variant: Variant,
  asset: Prepared[Variant],
  progress: (sent: number) => void,
) {
  const { signal } = job.controller
  signal.throwIfAborted()
  const local =
    /^127\.\d+\.\d+\.\d+$/.test(location.hostname) &&
    /^http:\/\/127\.0\.0\.1:\d+\/v1\/uploads\/gallery$/.test(intent.upload_url)
  if (!local && !destinations.includes(intent.upload_url)) throw Error('destination')
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', intent.upload_url)
    xhr.timeout = Math.max(
      1,
      Math.min(transferTimeout(variant), Date.parse(intent.expires_at) - Date.now()) + 5000,
    )
    xhr.withCredentials = false
    xhr.setRequestHeader('Authorization', 'Bearer ' + intent.upload_tokens[variant])
    xhr.setRequestHeader('Content-Type', asset.meta.mime)
    xhr.responseType = 'json'
    const abort = () => xhr.abort()
    signal.addEventListener('abort', abort, { once: true })
    xhr.onloadend = () => {
      signal.removeEventListener('abort', abort)
      const r = xhr.response
      if (xhr.status === 200 && r?.variant === variant && typeof r.receipt === 'string') resolve(r.receipt)
      else if (xhr.status >= 400 && xhr.status < 500 && xhr.status !== 429)
        reject(new AccountError(xhr.status, 'upload_rejected'))
      else reject(Error('transfer'))
    }
    xhr.upload.onprogress = e => progress(e.loaded)
    xhr.send(asset.blob)
  })
}

// Scoped to one signed shell. Only the running jobs can hold decoded derivatives.
export class UploadQueue {
  completed = 0
  published = 0
  private folders = new Map<string | null, number>()
  private pendingFolders = new Set<string | null>()
  private allFolders = false
  private fallback = 0
  // Keep a bounded stamp per recently affected destination. Replacements,
  // moves and overflow invalidate every scope conservatively.
  revisionFor(folder: string | null) {
    if (!folder) return this.published
    const stamp = this.folders.get(folder === 'root' ? null : folder) ?? this.fallback
    return stamp
  }
  private confirmed(job: Job, global = false) {
    this.completed++
    if (global || job.base || this.pendingFolders.size >= 64) this.allFolders = true
    else this.pendingFolders.add(job.folder)
  }
  private refreshTimer?: ReturnType<typeof setTimeout>
  // Progress is immediate. Reconcile reservations and confirmed changes together,
  // at most once per interval during a batch, and unconditionally at its end.
  private reconcile() {
    if (this.session.signal.aborted) return
    const flush = () => {
      clearTimeout(this.refreshTimer)
      this.refreshTimer = undefined
      this.published = this.completed
      if (this.allFolders || this.folders.size + this.pendingFolders.size > 64) {
        this.folders.clear()
        this.fallback = this.published
      } else for (const folder of this.pendingFolders) this.folders.set(folder, this.published)
      this.pendingFolders.clear()
      this.allFolders = false
      this.update()
      void this.refresh()
    }
    if (!this.running && !this.jobs.some(j => j.state === 'queued')) flush()
    else this.refreshTimer ??= setTimeout(flush, 4000)
  }
  jobs: Job[] = []
  storage?: Storage
  storageFailed = false
  private replaced = new Set<string>()
  takeReplaced() {
    const ids = this.replaced
    this.replaced = new Set()
    return ids
  }
  private serial = 0
  private revision = 0
  private processing = false
  private running = 0
  private publishing = new Map<string, Promise<void>>()
  private session = new AbortController()

  constructor(
    private tag: string,
    private change: () => void,
    private changedSession: (reason: unknown) => boolean,
  ) {}
  async refresh() {
    const revision = ++this.revision
    if (this.storageFailed) {
      this.storageFailed = false
      this.update()
    }
    try {
      const data = await request<Storage>('gallery/storage', {
        headers: { 'X-GoFurry-Session': this.tag },
        signal: this.session.signal,
      })
      if (revision === this.revision) this.storage = data
    } catch (e) {
      if (!this.session.signal.aborted && this.changedSession(e)) this.stop()
      else if (revision === this.revision) {
        this.storage = undefined
        this.storageFailed = true
      }
    }
    this.update()
  }
  private update() {
    if (!this.session.signal.aborted) this.change()
  }
  stop() {
    clearTimeout(this.refreshTimer)
    this.session.abort()
    for (const job of this.jobs) {
      job.controller.abort()
      this.release(job)
    }
    this.jobs = []
    this.folders.clear()
    this.pendingFolders.clear()
    this.replaced.clear()
    this.storage = undefined
  }
  clearFinished() {
    this.jobs = this.jobs.filter(job => job.file || job.cleaning)
    this.update()
  }
  add(
    files: File[],
    folder: string | null,
    privacy: Privacy = 'keep',
    base?: Picture,
    prepared?: Prepared,
    destination?: ImportOptions,
  ) {
    if (this.session.signal.aborted) return
    this.jobs = this.jobs.filter(j => j.file || j.cleaning)
    for (const file of files)
      this.jobs.push({
        id: ++this.serial,
        file,
        privacy,
        base,
        prepared,
        destination,
        name: file.name,
        folder,
        state: 'queued',
        progress: 0,
        controller: new AbortController(),
        receipts: {},
      })
    this.pump()
  }
  clean(rows: Picture[], privacy: Privacy) {
    this.clearFinished()
    for (const base of rows)
      this.jobs.push({
        id: ++this.serial,
        base,
        cleaning: true,
        privacy,
        name: base.original_filename,
        folder: base.folder_id,
        state: 'queued',
        progress: 0,
        controller: new AbortController(),
        receipts: {},
      })
    this.pump()
  }
  async moveDuplicate(job: Job, folder: string | null) {
    if (!job.existing) return
    await write(
      this.tag,
      'gallery/images/' + job.existing,
      'PATCH',
      { folder_id: folder },
      this.session.signal,
    )
    if (!this.session.signal.aborted) {
      job.folder = folder
      this.confirmed(job, true)
      this.reconcile()
    }
  }
  private async associate(job: Job, id: string) {
    job.imageID = id
    if (!job.destination?.album) return
    try {
      await write(
        this.tag,
        'gallery/albums',
        'POST',
        { action: 'add', id: job.destination.album, images: [id] },
        this.session.signal,
      )
    } catch {
      job.albumFailed = true
    }
  }
  private finish(job: Job) {
    if (job.base) this.replaced.add(job.base.id)
    job.state = 'completed'
    this.confirmed(job)
  }
  private release(job: Job) {
    job.cleaning = false
    job.base = undefined
    job.prepared = undefined
    job.file = undefined
    job.intent = undefined
    job.receipts = {}
  }
  private async discard(job: Job) {
    if (!job.intent || this.session.signal.aborted) return
    try {
      await write(this.tag, endpoint + '/' + job.intent.upload_id, 'DELETE', undefined, this.session.signal)
    } catch (e) {
      if (this.session.signal.aborted) return
      if (this.changedSession(e)) this.stop()
      if (e instanceof AccountError && e.message === 'upload_confirmed') {
        this.finish(job)
        this.release(job)
      }
    }
    job.intent = undefined
    job.receipts = {}
    this.reconcile()
  }
  async cancel(job: Job) {
    job.state = 'cancelled'
    job.controller.abort()
    this.update()
    await this.discard(job)
    this.release(job)
    this.update()
  }
  retry(job: Job) {
    job.state = 'queued'
    job.error = undefined
    job.progress = 0
    this.pump()
  }
  private pump() {
    this.update()
    if (this.processing || this.running >= 2 || this.session.signal.aborted) return
    const next = this.jobs.find(j => j.state === 'queued')
    if (next) void this.run(next)
  }
  private async run(job: Job) {
    const { signal } = job.controller
    this.running++
    this.processing = true
    let processing = true
    let settled: (() => void) | undefined
    try {
      if (job.intent) {
        const prior = await request<{ status: string }>(endpoint + '/' + job.intent.upload_id, {
          headers: { 'X-GoFurry-Session': this.tag },
          signal,
        }).catch(e => {
          if (e instanceof AccountError && e.message === 'upload_not_found') return { status: 'missing' }
          throw e
        })
        signal.throwIfAborted()
        if (prior.status === 'confirmed') {
          await this.associate(job, job.intent.image_id)
          this.finish(job)
          this.release(job)
          return
        }
        if (
          prior.status !== 'pending' ||
          Date.now() >= Date.parse(job.intent.confirm_before) ||
          (Date.now() >= Date.parse(job.intent.expires_at) && !variants.every(v => job.receipts[v]))
        )
          await this.discard(job)
        if (!job.file) return
      }
      signal.throwIfAborted()
      if (!variants.every(v => job.receipts[v])) {
        job.state = 'processing'
        this.update()
        if (!job.file && job.cleaning) {
          const original = await readOriginal(job.base!, this.tag, signal)
          const clean = await cleanFile(original, job.privacy, signal)
          signal.throwIfAborted()
          if (clean === original) {
            job.state = 'unchanged'
            this.release(job)
            return
          }
          job.file = clean
          job.privacy = 'keep'
        }
        const file = await cleanFile(job.file!, job.privacy, signal)
        signal.throwIfAborted()
        const assets = job.prepared ?? (await processFile(file, signal))
        job.prepared = undefined
        const capture = shootingTime(await readTags(file).catch(() => ({})))
        signal.throwIfAborted()
        // Distinct sources can become identical after privacy processing.
        // Let the earlier local intent settle, then ask the server for its
        // authoritative duplicate result instead of racing the reservation.
        const key = assets.original.meta.sha256
        const previous = this.publishing.get(key)
        if (previous) await previous
        signal.throwIfAborted()
        this.publishing.set(
          key,
          new Promise<void>(resolve => {
            settled = () => {
              this.publishing.delete(key)
              resolve()
            }
          }),
        )
        processing = this.processing = false
        this.pump()
        const hashes = variants.map(v => assets[v].meta.sha256).join(':')
        if (job.intent && hashes !== job.hashes) await this.discard(job)
        if (!job.file) return
        signal.throwIfAborted()
        if (!job.intent) {
          job.state = 'authorizing'
          this.update()
          const data = await write<Intent | Duplicate | { status: 'unchanged' }>(
            this.tag,
            endpoint,
            'POST',
            {
              original_filename: file.name,
              import_receipt: job.destination?.receipt,
              source_url: job.destination?.source || undefined,
              ...(job.base
                ? { replace_image_id: job.base.id, expected_content_id: job.base.content_id }
                : { folder_id: job.folder }),
              ...capture,
              original: assets.original.meta,
              thumbnail: assets.thumbnail.meta,
              preview: assets.preview.meta,
            },
            // Keep the response on local cancellation so a committed reservation
            // can be released. A login change always aborts the request.
            this.session.signal,
          )
          if (signal.aborted && !this.session.signal.aborted && data.status === 'pending') {
            job.intent = data
            await this.discard(job)
          }
          signal.throwIfAborted()
          if (data.status === 'unchanged') {
            job.state = 'unchanged'
            this.release(job)
            return
          }
          if (data.status === 'duplicate') {
            if (!data.location || data.location === 'gallery') {
              await this.associate(job, data.image_id)
              if (job.destination?.album) this.confirmed(job, true)
            }
            job.location = data.location
            job.existing = data.image_id
            job.state = 'duplicate'
            job.folder = data.folder_id
            this.release(job)
            return
          }
          job.intent = data
          job.hashes = hashes
          this.reconcile()
        }
        job.state = 'uploading'
        const total = variants.reduce((n, v) => n + assets[v].blob.size, 0)
        let offset = 0
        for (const variant of variants) {
          const progress = (sent: number) => {
            job.progress = Math.floor((100 * (offset + sent)) / total)
            this.update()
          }
          progress(0)
          if (!job.receipts[variant])
            job.receipts[variant] = await put(job, job.intent, variant, assets[variant], progress)
          offset += assets[variant].blob.size
          signal.throwIfAborted()
        }
      }
      job.state = 'confirming'
      job.progress = 100
      this.update()
      await write(
        this.tag,
        endpoint + '/' + job.intent!.upload_id + '/complete',
        'POST',
        { receipts: job.receipts },
        signal,
      )
      await this.associate(job, job.intent!.image_id)
      this.finish(job)
      this.release(job)
    } catch (e) {
      if (signal.aborted) return
      // Edge rejects its signed grant independently of the product session.
      if (job.state !== 'uploading' && this.changedSession(e)) {
        this.stop()
        return
      }
      // Keep valid receipts for transient network retries. A rejected asset
      // cannot be confirmed, so surrender the intent and both reservations.
      if (
        job.intent &&
        (job.state === 'processing' ||
          (e instanceof AccountError && ['upload_rejected', 'invalid_receipt'].includes(e.message)))
      ) {
        await this.discard(job)
        if (signal.aborted || !job.file) return
      }
      if (
        e instanceof AccountError &&
        [
          'storage_limit',
          'protected_limit',
          'gallery_changed',
          'weekly_bytes_limit',
          'weekly_files_limit',
          'upload_inactive',
        ].includes(e.message)
      ) {
        job.intent = undefined
        job.receipts = {}
      }
      job.error =
        e instanceof AccountError ||
        (e instanceof Error &&
          ['privacy_unsupported', 'image_memory', 'heic_unavailable', 'original_failed'].includes(e.message))
          ? e.message
          : job.state === 'processing'
          ? 'invalid_image'
          : 'failed'
      job.state = 'failed'
    } finally {
      settled?.()
      if (processing) this.processing = false
      this.running--
      if (!this.session.signal.aborted) {
        this.reconcile()
        this.pump()
      }
    }
  }
}

// One import uses the same local decoder, Edge receipts and atomic confirmation
// as a device upload. Only the authorized file is passed to the queue.
export function importPhoto(
  tag: string,
  file: File,
  folder: string | null,
  options: ImportOptions,
  signal: AbortSignal,
) {
  return new Promise<'saved' | 'existing'>((resolve, reject) => {
    const queue = new UploadQueue(tag, changed, () => false)
    let ended = false
    function cancel() {
      const job = queue.jobs[0]
      if (job) void queue.cancel(job)
      reject(signal.reason)
    }
    function changed() {
      const job = queue.jobs[0]
      if (ended || !job || !['completed', 'failed', 'duplicate', 'cancelled'].includes(job.state)) return
      ended = true
      signal.removeEventListener('abort', cancel)
      if (job.state === 'failed' || job.state === 'cancelled') {
        void queue.cancel(job).finally(() => queue.stop())
        reject(Error(job.error ?? 'failed'))
        return
      }
      queue.stop()
      if (job.location === 'trash' || job.location === 'pending' || job.albumFailed) {
        reject(Error(job.albumFailed ? 'album_failed' : job.location))
        return
      }
      if (job.state === 'duplicate') {
        resolve('existing')
        return
      }
      if (options.author && job.imageID) {
        write(tag, 'gallery/images/' + job.imageID, 'PATCH', { author_name: options.author }).then(
          () => resolve('saved'),
          () => reject(Error('credit_failed')),
        )
      } else resolve('saved')
    }
    signal.throwIfAborted()
    signal.addEventListener('abort', cancel, { once: true })
    queue.add([file], folder, 'keep', undefined, undefined, options)
  })
}
