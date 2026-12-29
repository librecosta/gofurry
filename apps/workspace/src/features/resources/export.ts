import { throwIfAborted } from '@gofurry/account/request-signal'
import { access, manifest, type Entry, type Page, type Source } from './resources'
import { segment, Volume, volumeEnd } from './volume'

type Destination = FileSystemDirectoryHandle
type Picker = { showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<Destination> }
export const directoryAvailable = () => typeof (window as Picker).showDirectoryPicker === 'function'
export async function choose() {
  const root = await (window as Picker).showDirectoryPicker!({ mode: 'readwrite' })
  return root.getDirectoryHandle('GoFurry-' + crypto.randomUUID(), { create: true })
}
type Part = { url: string; name: string }
export function download({ url, name }: Part) {
  const a = document.createElement('a')
  a.download = name
  a.href = url
  a.click()
}
// Browsers do not acknowledge a download. Keep only the latest part
// available for a user-initiated retry until the next part or dismissal.
export function releasePart(task?: Checkpoint) {
  if (task?.partFile) {
    URL.revokeObjectURL(task.partFile.url)
    task.partFile = undefined
  }
}
function save(task: Checkpoint, blob: Blob, name: string) {
  task.partFile = { url: URL.createObjectURL(blob), name }
  download(task.partFile)
}
type Report = (count: number, bytes: number) => void

// Retry only the unread suffix. Every grant is bound to the original
// content identity and current ownership scope, even across renewals.
async function* original(tag: string, row: Entry, signal: AbortSignal) {
  let offset = 0
  const size = row.bytes!
  for (let attempt = 0; attempt < 3; attempt++) {
    throwIfAborted(signal)
    const url = await access(tag, row, 'original', signal)
    throwIfAborted(signal)
    const connection = new AbortController()
    const abort = () => connection.abort()
    const timer = setTimeout(abort, 180000)
    signal.addEventListener('abort', abort, { once: true })
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
    try {
      const response = await fetch(url, {
        headers: offset ? { Range: 'bytes=' + offset + '-' } : {},
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: connection.signal,
      })
      reader = response.body?.getReader()
      const hash = response.headers.get('X-Content-SHA256')
      if (hash && hash !== row.sha256) throw new Error('Content changed')
      if (
        response.headers.has('Content-Length') &&
        Number(response.headers.get('Content-Length')) > size - offset
      )
        throw new Error('Unexpected length')
      if (
        !reader ||
        response.status !== (offset ? 206 : 200) ||
        (offset &&
          response.headers.get('Content-Range') !== 'bytes ' + offset + '-' + (size - 1) + '/' + size)
      )
        throw new Error('Invalid range')
      while (offset < size) {
        const { done, value } = await reader.read()
        if (done || offset + value.length > size) throw new Error('Unexpected length')
        offset += value.length
        yield value
      }
      return
    } catch (err) {
      if (signal.aborted || attempt === 2) throw err
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      await reader?.cancel().catch(() => {})
    }
  }
}
async function writeFile(
  dir: Destination,
  name: string,
  chunks: AsyncIterable<Uint8Array> | Uint8Array[],
  signal: AbortSignal,
) {
  const file = await dir.getFileHandle(name, { create: true })
  const output = await file.createWritable()
  try {
    for await (const data of chunks) {
      throwIfAborted(signal)
      await output.write(data as Uint8Array<ArrayBuffer>)
    }
    throwIfAborted(signal)
    await output.close()
  } catch (e) {
    await output.abort().catch(() => {})
    throw e
  }
}

function path(row: Entry) {
  return [
    ...(row.deleted_at ? ['Trash'] : []),
    ...row.path.map(item => segment(item)),
    segment(row, row.kind === 'image'),
  ]
}
export type Checkpoint = {
  page: Page
  index: number
  part: number
  count: number
  bytes: number
  dir?: Destination
  written?: number
  completed?: boolean
  partFile?: Part
}
export async function transfer(
  tag: string,
  source: Source,
  state: Checkpoint,
  metadata: boolean,
  report: Report,
  signal: AbortSignal,
) {
  releasePart(state)
  const encoder = new TextEncoder()
  while (true) {
    throwIfAborted(signal)
    const page = state.page
    if (state.index >= page.items.length && state.part > 0) {
      if (!page.next) {
        state.completed = true
        return
      }
      const next = await manifest(tag, source, signal, page.next)
      if (next.revision !== page.revision) throw new Error('Gallery changed')
      state.page = next
      state.index = 0
      state.written = 0
      continue
    }
    const end = state.dir || metadata ? page.items.length : volumeEnd(page.items, state.index)
    const rows = page.items.slice(state.index, end)
    const part = String(state.part + 1).padStart(4, '0')
    const data = encoder.encode(
      JSON.stringify(
        rows.map(row => ({ ...row, export_path: path(row).join('/') })),
        null,
        2,
      ),
    )
    const volume = new Volume()
    let count = state.count,
      done = state.bytes
    for (const [index, row] of rows.entries()) {
      throwIfAborted(signal)
      if (!metadata && index >= (state.written ?? 0)) {
        const parts = path(row)
        const file = row.kind === 'image'
        const stream = async function* () {
          let progress = 0
          for await (const chunk of original(tag, row, signal)) {
            progress += chunk.length
            yield chunk
            report(count, done + progress)
          }
        }
        if (state.dir) {
          let dir = state.dir
          for (const folder of file ? parts.slice(0, -1) : parts)
            dir = await dir.getDirectoryHandle(folder, { create: true })
          if (file) await writeFile(dir, parts.at(-1)!, stream(), signal)
          state.written = index + 1
        } else await volume.add(parts.join('/') + (file ? '' : '/'), file ? stream() : [])
      }
      if (row.kind === 'image') {
        count++
        if (!metadata) done += row.bytes!
      }
      report(count, done)
    }
    throwIfAborted(signal)
    const filename = 'manifest-' + part + '.json'
    if (state.dir) await writeFile(state.dir, filename, [data], signal)
    else if (metadata) save(state, new Blob([data], { type: 'application/json' }), filename)
    else {
      await volume.add(filename, [data])
      throwIfAborted(signal)
      save(state, volume.finish(), 'GoFurry-' + part + '.zip')
    }
    state.part++
    state.count = count
    state.bytes = done
    state.index += rows.length
    state.written = 0
    if (!state.dir) {
      state.completed = state.index === page.items.length && !page.next
      return
    }
  }
}
