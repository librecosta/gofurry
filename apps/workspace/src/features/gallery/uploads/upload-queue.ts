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
  upload_id: string
  upload_url: string
  expires_at: string
  confirm_before: string
  upload_tokens: Record<Variant, string>
}
type Duplicate = { status: 'duplicate'; folder_id: string | null }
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
  | 'queued'
  | 'processing'
  | 'authorizing'
  | 'uploading'
  | 'confirming'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'duplicate'
type Job = {
  id: number
  name: string
  file?: File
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
  if (!destinations.includes(intent.upload_url)) throw Error('destination')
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
  jobs: Job[] = []
  storage?: Storage
  storageFailed = false
  private serial = 0
  private revision = 0
  private processing = false
  private running = 0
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
    this.session.abort()
    for (const job of this.jobs) {
      job.controller.abort()
      this.release(job)
    }
    this.jobs = []
    this.storage = undefined
  }
  clearFinished() {
    this.jobs = this.jobs.filter(job => job.file)
    this.update()
  }
  add(files: File[], folder: string | null) {
    if (this.session.signal.aborted) return
    this.jobs = this.jobs.filter(j => j.file)
    for (const file of files)
      this.jobs.push({
        id: ++this.serial,
        file,
        name: file.name,
        folder,
        state: 'queued',
        progress: 0,
        controller: new AbortController(),
        receipts: {},
      })
    this.pump()
  }
  private finish(job: Job) {
    job.state = 'completed'
    this.completed++
  }
  private release(job: Job) {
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
    void this.refresh()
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
    try {
      const file = job.file!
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
        const assets = await processFile(file, signal)
        signal.throwIfAborted()
        processing = this.processing = false
        this.pump()
        const hashes = variants.map(v => assets[v].meta.sha256).join(':')
        if (job.intent && hashes !== job.hashes) await this.discard(job)
        if (!job.file) return
        signal.throwIfAborted()
        if (!job.intent) {
          job.state = 'authorizing'
          this.update()
          const data = await write<Intent | Duplicate>(
            this.tag,
            endpoint,
            'POST',
            {
              original_filename: file.name,
              folder_id: job.folder,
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
          if (data.status === 'duplicate') {
            job.state = 'duplicate'
            job.folder = data.folder_id
            this.release(job)
            return
          }
          job.intent = data
          job.hashes = hashes
          void this.refresh()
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
        ['storage_limit', 'weekly_bytes_limit', 'weekly_files_limit', 'upload_inactive'].includes(e.message)
      ) {
        job.intent = undefined
        job.receipts = {}
      }
      job.error =
        e instanceof AccountError ? e.message : job.state === 'processing' ? 'invalid_image' : 'failed'
      job.state = 'failed'
    } finally {
      if (processing) this.processing = false
      this.running--
      if (!this.session.signal.aborted) {
        void this.refresh()
        this.pump()
      }
    }
  }
}
