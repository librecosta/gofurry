import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { crc32 } from 'node:zlib'
import { createHash } from 'node:crypto'
const sample = (name: string) => readFileSync('../../services/edge/tests/images/' + name)
const file = (name: string) => ({ name, mimeType: 'application/octet-stream', buffer: sample(name) })
const edge = 'https://edge-dev.gofurry.com/v1/uploads/gallery'
const profile = {
  authenticated: true,
  session_tag: 'first',
  uid: 85730461,
  display_name: 'Cedar',
  avatar: null,
  membership: { product_tier: 'free', ecosystem_tier: 'none', effective_tier: 'free' },
}
const variants = ['original', 'thumbnail', 'preview'] as const
const digest = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const select = (page: Page) => page.locator('main input[type=file]')
const confirmUpload = (page: Page, count: number) =>
  page.getByRole('dialog').getByRole('button', { name: 'Upload (' + count + ')', exact: true }).click()

async function fixture(page: Page) {
  const requests: any[] = []
  const transfers: string[] = []
  const bodies = new Map<string, Buffer>()
  let fail = false,
    used = 0,
    cancelled = 0,
    tag = 'first'
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.route('**/api/v1/me/notifications*', r => r.fulfill({ json: { unread: false, items: [] } }))
  await page.route('**/api/v1/me', (r) => r.fulfill({ json: { ...profile, session_tag: tag } }))
  await page.route('**/api/v1/gallery/tags', route => route.fulfill({ json: { tags: [] } }))
  await page.route('**/api/v1/gallery/images**', route => route.fulfill({ json: {
    images: [], next_cursor: null,
    ...(new URL(route.request().url()).searchParams.has('include_stats') ? {
      total_count: tag === 'first' ? used / 1000000 : 0, total_bytes: tag === 'first' ? used : 0,
    } : {}),
  } }))
  await page.route('**/api/v1/gallery/folders', (r) =>
    r.fulfill({ json: { folders: [{ id: 'album', parent_id: null, name: 'Winter' }] } }),
  )
  await page.route('**/api/v1/gallery/storage', (r) =>
    r.fulfill({
      json: {
        used_bytes: used,
        limit_bytes: 2_000_000_000,
        reserved_bytes: 0,
        available_bytes: 2_000_000_000 - used,
      },
    }),
  )
  await page.route('**/api/v1/gallery/uploads**', (r) => {
    const req = r.request()
    expect(req.headers()['x-gofurry-session']).toBe('first')
    if (req.method() === 'DELETE') {
      cancelled++
      return r.fulfill({ status: 204 })
    }
    if (req.method() === 'GET') return r.fulfill({ json: { status: 'pending' } })
    const data = req.postDataJSON()
    if (req.url().endsWith('/complete')) {
      expect(Object.keys(data.receipts).sort()).toEqual([...variants].sort())
      used += 1000000
      return r.fulfill({ json: { status: 'confirmed' } })
    }
    const id = requests.push(data)
    if (data.original_filename === 'duplicate')
      return r.fulfill({ json: { status: 'duplicate', image_id: 'existing', folder_id: 'album' } })
    if (data.original_filename === 'full')
      return r.fulfill({ status: 409, json: { error: { message: 'storage_limit' } } })
    return r.fulfill({
      json: {
        status: 'pending',
        upload_url: edge,
        upload_id: String(id),
        image_id: 'picture-'+id,
        expires_at: new Date(Date.now() + 900000),
        confirm_before: new Date(Date.now() + 1800000),
        upload_tokens: Object.fromEntries(variants.map((v) => [v, id + '-' + v])),
      },
    })
  })
  await page.route(edge, async (r) => {
    const req = r.request()
    const key = req.headers().authorization.slice(7)
    const [id, variant] = key.split('-')
    const bytes = req.postDataBuffer()!
    expect(req.headers().cookie).toBeUndefined()
    expect(req.method()).toBe('PUT')
    expect(digest(bytes)).toBe(requests[+id - 1][variant].sha256)
    transfers.push(variant)
    bodies.set(key, bytes)
    if (fail && variant === 'preview') return r.fulfill({ status: 503 })
    await r.fulfill({ json: { variant, receipt: key } })
  })
  await page.goto('/workspace/?folder=album')
  await expect(page.locator('main header').getByRole('button', { name: 'Upload images' })).toBeEnabled()
  return {
    requests,
    transfers,
    bodies,
    fault: (v: boolean) => (fail = v),
    cancelled: () => cancelled,
    change: async () => {
      tag = 'second'
      await page.evaluate(() => {
        const bus = new BroadcastChannel('gf-account')
        bus.postMessage('session')
        bus.close()
      })
    },
  }
}
test('process real stills, keep original bytes and destination across navigation', async ({ page }) => {
  const f = await fixture(page)
  const names = [
    'still.png',
    'still.webp',
    'still.avif',
    'exif6.jpg',
    'exif2.jpg',
    'rotated.avif',
    'square.png',
    'thin.png',
  ]
  const files = names.map(file)
  files[0].name = 'incorrect.jpg'
  const picker = page.waitForEvent('filechooser')
  await page.locator('main header').getByRole('button', { name: 'Upload images' }).click()
  await (await picker).setFiles(files)
  await confirmUpload(page, names.length)
  await page.getByRole('link', { name: 'All images' }).click()
  await expect(page.getByText('Uploaded', { exact: true })).toHaveCount(names.length)
  await expect(page.locator('main header:has(h1)')).toContainText('8 images · 8 MB')
  for (const [index, name] of names.entries()) {
    const meta = f.requests[index]
    expect(meta.folder_id).toBe('album')
    expect(f.bodies.get(index + 1 + '-original')).toEqual(sample(name))
    const [w, h] =
      name === 'thin.png'
        ? [16384, 1]
        : name === 'square.png'
          ? [80, 80]
          : ['rotated.avif', 'exif6.jpg'].includes(name)
            ? [32, 64]
            : [64, 32]
    expect([meta.original.width, meta.original.height]).toEqual([w, h])
    for (const kind of ['thumbnail', 'preview']) {
      expect(meta[kind].mime).toBe('image/webp')
      expect([meta[kind].width, meta[kind].height]).toEqual([
        Math.min(w, kind === 'thumbnail' ? 480 : 1920),
        h,
      ])
    }
  }
  expect(f.requests[0].original.mime).toBe('image/png')
  await expect(page.getByText(/1\.99 GB available/)).toBeVisible()
})
test('independent retry, cancel, duplicates, quota and session reset', async ({ page }) => {
  const f = await fixture(page)
  f.fault(true)
  await select(page).setInputFiles(file('still.png'))
  await confirmUpload(page, 1)
  await expect(page.getByText('Upload failed')).toBeVisible()
  f.fault(false)
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible()
  expect(f.transfers).toEqual([...variants, 'preview'])
  expect(f.requests).toHaveLength(1)
  await select(page).setInputFiles(['duplicate', 'full'].map((name) => ({ ...file('still.png'), name })))
  await confirmUpload(page, 2)
  await expect(page.getByText(/Already in/)).toContainText('Winter')
  await expect(page.getByText('Not enough storage')).toBeVisible()
  await expect(page.getByRole('button', {name: 'View image', exact:true})).toBeVisible()
  await expect(page.getByRole('button', {name: 'Open folder'})).toBeVisible()
  await expect(page.getByRole('button', {name: /1 duplicate · 1 failed/})).toBeVisible()
  f.fault(true)
  await select(page).setInputFiles(file('still.webp'))
  await confirmUpload(page, 1)
  await expect(page.getByText('Upload failed')).toBeVisible()
  await page.locator('li').filter({ hasText: 'still.webp' }).getByText('Cancel').click()
  await expect.poll(f.cancelled).toBe(1)
  await f.change()
  await expect(page.locator('[data-upload-tasks] li')).toHaveCount(0)
})
test('mobile drop, canvas fallback, animation and corrupt files', async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 730 })
  await page.addInitScript(() => Object.defineProperty(window, 'OffscreenCanvas', { value: undefined }))
  await fixture(page)
  await page.getByRole('main').evaluate(
    (el, bytes) => {
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(new File([new Uint8Array(bytes)], 'drag.png'))
      el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
    },
    [...sample('still.png')],
  )
  await confirmUpload(page, 1)
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible()
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (cb) {
      original.call(this, cb, 'image/png')
    }
  })
  await select(page).setInputFiles([
    ...['motion.gif', 'motion.png', 'motion.webp', 'motion.avif', 'still.png'].map(file),
    { ...file('still.png'), buffer: Buffer.of(1, 2, 3) },
  ])
  await expect(page.getByText(/Unsupported format or animation/)).toHaveCount(1)
  await expect(page.getByText(/Damaged or invalid/)).toHaveCount(1)
  await confirmUpload(page, 4)
  await expect(page.locator('[data-upload-tasks]').getByText(/Unsupported, damaged/)).toHaveCount(4)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(340)
})

test('limits, queue cancellation and in-flight session changes', async ({ page }) => {
  const f = await fixture(page)
  let puts = 0
  let release!: () => void
  const wait = new Promise<void>((resolve) => (release = resolve))
  await page.route(edge, async (route) => {
    puts++
    await wait
    await route.abort().catch(() => {})
  })
  await select(page).setInputFiles(['still.webp', 'still.png', 'exif6.jpg', 'still.avif'].map(file))
  await confirmUpload(page, 4)
  await expect.poll(() => puts).toBe(2)
  await expect(page.getByText('Queued', { exact: true })).toHaveCount(2)
  await page.locator('[data-upload-tasks] li').filter({ hasText: 'exif6.jpg' }).getByText('Cancel').click()
  await page.locator('[data-upload-tasks] li').filter({ hasText: 'still.webp' }).getByText('Cancel').click()
  await expect.poll(f.cancelled).toBe(1)
  await expect.poll(() => puts).toBe(3)
  await f.change()
  await expect(page.locator('[data-upload-tasks] li')).toHaveCount(0)
  release()
  expect(f.cancelled()).toBe(1)
})
test('reject over-limit files before decode and preserve transparency and orientation', async ({ page }) => {
  const f = await fixture(page)
  const huge = sample('still.png')
  huge.writeUInt32BE(10001, 16)
  huge.writeUInt32BE(10000, 20)
  await select(page).setInputFiles([{ ...file('still.png'), buffer: huge }])
  await expect(page.getByText(/Image dimensions exceed/)).toHaveCount(1)
  await page.getByRole('dialog').locator('input[type=file]').evaluate((el) => {
    const dt = new DataTransfer()
    dt.items.add(new File([new ArrayBuffer(95 * 1024 * 1024 + 1)], 'too-large.png'))
    const input = el as HTMLInputElement
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(page.getByText('File exceeds 95 MiB')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Upload (0)' })).toBeDisabled()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  expect(f.requests).toHaveLength(0)
  await select(page).setInputFiles(['still.png', 'still.webp', 'exif2.jpg', 'exif6.jpg'].map(file))
  await confirmUpload(page, 4)
  await expect(page.getByText('Uploaded', { exact: true })).toHaveCount(4)
  for (const [i, x, y] of [
    [1, 40, 20],
    [2, 40, 20],
    [3, 60, 5],
    [4, 26, 5],
  ]) {
    const [red, , blue, alpha] = await page.evaluate(
      async ({ data, x, y }) => {
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(data)]))
        const c = document.createElement('canvas').getContext('2d')!
        c.drawImage(bitmap, 0, 0)
        bitmap.close()
        return Array.from(c.getImageData(x, y, 1, 1).data)
      },
      { data: [...f.bodies.get(i + '-thumbnail')!], x, y },
    )
    if (i <= 2) expect(alpha).toBeLessThan(150)
    else expect(red).toBeGreaterThan(blue)
  }
})

test('an active upload outlives the gallery view but never the login', async ({ page }) => {
  const f = await fixture(page)
  let resume!: () => void
  const blocked = new Promise<void>(resolve => { resume = resolve })
  await page.route(edge, async route => {
    await blocked
    await route.fallback()
  }, { times: 1 })
  await select(page).setInputFiles(file('still.png'))
  await confirmUpload(page, 1)
  await expect(page.getByRole('progressbar')).toBeVisible()
  // The processing progress bar can appear before the reservation is sent.
  await expect.poll(() => f.requests.length).toBe(1)
  for (const name of ['Collapse sidebar', 'Expand sidebar']) {
    await page.getByRole('button', { name }).click()
    await expect(page.getByRole('progressbar')).toBeVisible()
    expect(f.requests).toHaveLength(1)
  }
  await page.getByRole('button', { name: 'User menu' }).click()
  await page.getByRole('menuitem', { name: 'Workspace settings' }).click()
  await expect(page.getByRole('heading', { name: 'General' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to overview' }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  resume()
  await expect.poll(() => f.transfers.length).toBe(3)
  await page.getByRole('link', { name: 'Private gallery', exact: true }).click()
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible()
  expect(f.requests).toHaveLength(1)
  expect(f.requests[0].folder_id).toBe('album')
  await expect(page.locator('main header:has(h1)')).toContainText('1 image · 1 MB')
  await page.getByRole('link', { name: 'Back to overview' }).click()
  const changed = page.waitForResponse('**/api/v1/me')
  await f.change()
  await changed
  await page.getByRole('link', { name: 'Private gallery', exact: true }).click()
  await expect(page.locator('main header').getByRole('button', { name: 'Upload images' })).toBeEnabled()
  await expect(page.locator('[data-upload-tasks] li')).toHaveCount(0)
})

test('review stays local through drop, append, removal, cancellation and destination changes', async ({
  page,
}) => {
  const f = await fixture(page)
  const dialog = page.getByRole('dialog')
  const drop = async (inDialog: boolean, names: string[]) => {
    await (inDialog ? dialog : page.getByRole('main')).evaluate(
      (el, { bytes, names }) => {
        const dataTransfer = new DataTransfer()
        for (const name of names) dataTransfer.items.add(new File([new Uint8Array(bytes)], name))
        el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
      },
      { bytes: [...sample('still.png')], names },
    )
  }
  // String flavors alone are never a file. File + URI is covered separately below.
  await page.getByRole('main').evaluate(el => {
    const dataTransfer = new DataTransfer()
    dataTransfer.setData('text/html', '<img src="https://example.invalid/image">')
    dataTransfer.setData('text/uri-list', 'https://example.invalid/image')
    el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
  })
  await expect(dialog).toHaveCount(0)
  await drop(false, ['one.png', 'two.png'])
  await expect(dialog.locator('img')).toHaveCount(2)
  await drop(true, ['three.png', 'two.png'])
  await expect(dialog.getByText(/Already in this list/)).toBeVisible()
  const choose = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: 'Add images' }).click()
  await (
    await choose
  ).setFiles([
    { ...file('still.webp'), name: 'one.png' },
    { name: 'empty', mimeType: 'image/png', buffer: Buffer.alloc(0) },
  ])
  await expect(dialog.getByText(/Empty file/)).toBeVisible()
  await expect(dialog.locator('img')).toHaveCount(4)
  await dialog.getByRole('button', { name: 'Remove three.png' }).click()
  await expect(dialog.getByRole('button', { name: 'Upload (3)' })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Remove all' }).click()
  await expect(dialog.getByRole('button', { name: 'Upload (0)' })).toBeDisabled()
  await drop(true, ['repeat.png'])
  await expect(dialog.locator('img')).toHaveCount(1)
  const url = await dialog.locator('img').getAttribute('src')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(
    await page.evaluate(async url => {
      try {
        await fetch(url!)
        return true
      } catch {
        return false
      }
    }, url),
  ).toBe(false)
  await select(page).setInputFiles(file('still.avif'))
  await dialog.getByRole('button', { name: /Destination/ }).click()
  await page.getByRole('dialog').getByRole('treeitem', { name: 'Root', exact: true }).click()
  await expect(dialog.getByRole('button', { name: /Destination/ })).toContainText('Root')
  expect(f.requests).toHaveLength(0)
  expect(f.transfers).toHaveLength(0)
  await expect(page.locator('[data-upload-tasks] li')).toHaveCount(0)
  await expect(page.getByRole('complementary', { includeHidden: true })).toContainText('2 GB available')
  await dialog.getByRole('button', { name: 'Upload (1)' }).dblclick()
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible()
  expect(f.requests).toHaveLength(1)
  expect(f.requests[0].folder_id).toBeNull()
  expect(f.transfers).toEqual(variants)
  await select(page).setInputFiles(file('still.webp'))
  await expect(dialog.locator('img')).toHaveCount(1)
  await f.change()
  await expect(dialog).toHaveCount(0)
  expect(f.requests).toHaveLength(1)
})

test('only external images show the drop target and all entry points wait for review', async ({ page }) => {
  const fixtureData = await fixture(page)
  const main = page.getByRole('main')
  const drop = page.getByText('Drop images here')
  const dialog = page.getByRole('dialog')
  const enter = async (kind: string) =>
    main.evaluate((el, kind) => {
      const dataTransfer = new DataTransfer()
      if (kind.startsWith('text/')) dataTransfer.setData(kind, 'https://example.invalid')
      else dataTransfer.items.add(new File(['data'], 'file', { type: kind }))
      el.dispatchEvent(new DragEvent('dragenter', { dataTransfer, bubbles: true, cancelable: true }))
    }, kind)
  for (const type of ['text/plain', 'text/uri-list', 'application/pdf']) {
    await enter(type)
    await expect(drop).toHaveCount(0)
  }
  await enter('image/jpeg')
  await expect(drop).toBeVisible()
  await expect(page.getByText('Upload to “Winter”')).toBeVisible()
  await main.locator('header').evaluate(el => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['data'], 'image.png', { type: 'image/png' }))
    el.dispatchEvent(new DragEvent('dragenter', { dataTransfer, bubbles: true }))
    el.closest('main')!.dispatchEvent(new DragEvent('dragleave', { dataTransfer, bubbles: true }))
  })
  await expect(drop).toBeVisible()
  await main.locator('header').dispatchEvent('dragleave')
  await expect(drop).toHaveCount(0)
  const choose = page.waitForEvent('filechooser')
  await main.locator('header').getByRole('button', { name: 'Upload images' }).click()
  const picker = await choose
  expect(picker.isMultiple()).toBe(true)
  await picker.setFiles([file('still.png')])
  await expect(dialog.getByRole('button', { name: 'Upload (1)' })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  expect(fixtureData.requests).toEqual([])
})

test('retrying capacity keeps reserved space separate and uses the queue snapshot', async ({ page }) => {
  await fixture(page)
  let reads = 0
  await page.route('**/api/v1/gallery/storage', r =>
    ++reads === 1
      ? r.fulfill({ status: 503 })
      : r.fulfill({
          json: {
            used_bytes: 1_985_000_000,
            reserved_bytes: 15000000,
            limit_bytes: 2_000_000_000,
            available_bytes: 0,
          },
        }),
  )
  await page.reload()
  const side = page.getByRole('complementary')
  await side.getByRole('button', { name: 'Retry storage' }).click()
  await expect(side.getByRole('meter', { name: 'Storage' })).toHaveAttribute(
    'aria-valuetext',
    /1\.99 GB .*2 GB used.*15 MB reserved/,
  )
  await expect(side.getByText('Storage full')).toBeVisible()
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expect(side.getByRole('meter')).toHaveCount(0)
  await page.getByRole('button', { name: 'Expand sidebar' }).click()
  await expect(side.getByRole('meter')).toBeVisible()
  expect(reads).toBe(2)
})

test('low capacity review and mixed jobs have independent progress, collapse and cleanup', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 510 })
  const f = await fixture(page)
  await page.route('**/gallery/storage', r =>
    r.fulfill({ json: { used_bytes: 49000, reserved_bytes: 1000, limit_bytes: 50000, available_bytes: 0 } }),
  )
  await page.reload()
  await expect(page.getByText('Storage full')).toBeVisible()
  await select(page).setInputFiles([file('still.png'), { ...file('still.webp'), name: 'full' }])
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/Originals exceed/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Upload (2)' })).toBeInViewport()
  expect(f.requests).toHaveLength(0)
  await confirmUpload(page, 2)
  const panel = page.locator('[data-upload-tasks]')
  await expect(panel.getByText('Not enough storage')).toBeVisible()
  await expect(panel.getByText('Uploaded', { exact: true })).toBeVisible()
  const toggle = panel.getByRole('button', { name: /Uploads · 1\/2 · 1 failed/ })
  await toggle.click()
  await expect(panel.getByRole('list')).toHaveCount(0)
  await toggle.click()
  await panel.getByRole('button', { name: 'Clear finished' }).click()
  await expect(panel.getByRole('listitem')).toHaveCount(1)
  await expect(panel.getByRole('button', { name: 'Retry' })).toBeEnabled()
  await panel.getByRole('button', { name: 'Cancel' }).click()
  await panel.getByRole('button', { name: 'Clear finished' }).click()
  await expect(panel).toHaveCount(0)
})

test('mixed file and URI drags append once to the review list and preserve destination and order', async ({
  page,
}) => {
  const f = await fixture(page)
  const main = page.getByRole('main')
  const modal = page.getByRole('dialog', { name: /^Upload images/ })
  const outgoing: string[] = []
  page.on('request', r => {
    if (r.url().includes('example.invalid')) outgoing.push(r.url())
  })
  async function transfer(inDialog: boolean, names: string[], action: string) {
    await (inDialog ? modal : main).evaluate(
      (el, { names, action, bytes }) => {
        const dt = new DataTransfer()
        dt.setData('text/uri-list', 'https://example.invalid/image')
        for (const name of names) dt.items.add(new File([new Uint8Array(bytes)], name, { type: 'image/png' }))
        el.dispatchEvent(new DragEvent(action, { dataTransfer: dt, bubbles: true, cancelable: true }))
      },
      { names, action, bytes: [...sample('still.png')] },
    )
  }
  await transfer(false, ['one.png'], 'dragenter')
  await expect(main.getByText('Drop images here')).toBeVisible()
  await transfer(false, ['one.png'], 'drop')
  await expect(modal.locator('img')).toHaveCount(1)
  const destination = modal.getByRole('button', { name: /Destination/ })
  await destination.click()
  await page.getByRole('treeitem', { name: 'Root', exact: true }).click()
  await expect(destination).toContainText('Root')
  const list = modal.getByRole('list', { name: 'Files' })
  await transfer(true, ['two.png'], 'dragover')
  await expect(modal.getByText('Release to add images')).toBeVisible()
  await expect(modal.locator('[data-over]')).toHaveCount(1)
  await expect(modal.locator('[data-over]').getByRole('list')).toBeVisible()
  await expect(modal.locator('[data-over] button').filter({ hasText: 'Root' })).toHaveCount(0)
  await expect(main.getByText('Drop images here')).toHaveCount(0)
  await transfer(true, ['two.png'], 'dragleave')
  await expect(modal.locator('[data-over]')).toHaveCount(0)
  await transfer(true, [], 'drop')
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await transfer(true, ['two.png', 'three.png'], 'drop')
  await transfer(true, ['four.png'], 'drop')
  await expect(modal.locator('img')).toHaveCount(4)
  await expect(list.getByRole('listitem')).toContainText(['one.png', 'two.png', 'three.png', 'four.png'])
  await expect(destination).toContainText('Root')
  await expect(modal.getByRole('button', { name: 'Upload (4)' })).toBeEnabled()
  await modal.getByRole('button', { name: 'Cancel' }).click()
  await expect(modal).toHaveCount(0)
  // A File accompanying a link is validated locally, even if its content is corrupt.
  await main.evaluate(el => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['image'], 'private.jpg'))
    dataTransfer.setData('text/uri-list', 'https://example.invalid/image')
    el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
  })
  await expect(modal.getByText(/Damaged or invalid image/)).toBeVisible()
  await expect(modal.getByRole('button', { name: 'Upload (0)' })).toBeDisabled()
  await modal.getByRole('button', { name: 'Cancel' }).click()
  expect(outgoing).toEqual([])
  expect(f.requests).toHaveLength(0)
  expect(f.transfers).toHaveLength(0)
})

test('weekly refusals report local reset time separately from storage', async ({ page }) => {
  await fixture(page)
  const next = '2030-01-07T00:00:00Z'
  await page.route('**/api/v1/gallery/storage', r =>
    r.fulfill({
      json: {
        limit_bytes: 2e9,
        available_bytes: 2e9,
        used_bytes: 0,
        reserved_bytes: 0,
        next_reset: next,
      },
    }),
  )
  await page.route('**/api/v1/gallery/uploads', r =>
    r.fulfill({
      status: 409,
      json: {
        error: {
          message:
            r.request().postDataJSON().original_filename === 'still.webp'
              ? 'weekly_files_limit'
              : 'weekly_bytes_limit',
        },
      },
    }),
  )
  await select(page).setInputFiles([file('still.webp'), file('still.png')])
  await confirmUpload(page, 2)
  await expect(page.getByText(/Weekly file limit reached · Resets .*2030/)).toBeVisible()
  await expect(page.getByText(/Not enough weekly upload volume · Resets .*2030/)).toBeVisible()
  await expect(page.getByText('Not enough storage')).toHaveCount(0)
})

test('a rejected Edge grant releases the intent without ending the product session', async ({ page }) => {
  const f = await fixture(page)
  await page.route(edge, route => route.fulfill({ status: 401 }), { times: 1 })
  await select(page).setInputFiles(file('still.png'))
  await confirmUpload(page, 1)
  await expect(page.getByText(/Image rejected/)).toBeVisible()
  expect(f.cancelled()).toBe(1)
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible()
  expect(f.requests).toHaveLength(2)
  expect(f.transfers).toEqual(variants)
})

test('private formats keep the real original and serve static covers with lazy HEVC', async ({ page }) => {
  const modules: string[] = []
  page.on('request', r => {
    if (r.url().includes('libheif-bundle')) modules.push(r.url())
  })
  const f = await fixture(page)
  const names = ['motion.gif', 'motion.png', 'motion.webp', 'still.gif', 'still.bmp', 'exif6.jpg']
  await select(page).setInputFiles(
    names.map(n => (n === 'exif6.jpg' ? { ...file(n), name: 'still.jfif' } : file(n))),
  )
  await confirmUpload(page, names.length)
  await expect(page.getByText('Uploaded', { exact: true })).toHaveCount(names.length)
  expect(modules).toHaveLength(0)
  await select(page).setInputFiles({ ...file('still.heic'), name: 'photo.heif' })
  await confirmUpload(page, 1)
  await expect.poll(() => f.bodies.has('7-preview')).toBeTruthy()
  expect(modules.length).toBeGreaterThan(0)
  for (const [i, n] of [...names, 'still.heic'].entries()) {
    const row = f.requests[i]
    expect(f.bodies.get(i + 1 + '-original')).toEqual(sample(n))
    expect(row.original.mime).toBe('image/' + ['gif', 'png', 'webp', 'gif', 'bmp', 'jpeg', 'heic'][i])
    if (i < 3) expect(row.original.animation).toEqual({ frames: 2, duration_ms: 200, loops: i ? 0 : 1 })
    else expect(row.original.animation).toBeUndefined()
    for (const k of ['preview', 'thumbnail']) {
      expect(row[k].animation).toBeUndefined()
      expect(row[k].mime).toBe('image/webp')
      expect(f.bodies.get(i + 1 + '-' + k)!.includes('ANIM')).toBeFalsy()
    }
  }
})

for (const mode of ['keep', 'location', 'clear']) {
  test(
    'private metadata ' + mode + ' handles orientation, GPS, nested rights, thumbnails and camera time',
    async ({ page }) => {
      await page.addInitScript(({ uid, mode }) => {
        localStorage.setItem('gofurry.workspace.gallery.privacy', 'clear')
        localStorage.setItem('gofurry.workspace.gallery.privacy.v1.99999999', 'clear')
        if (mode !== 'keep') localStorage.setItem('gofurry.workspace.gallery.privacy.v1.' + uid, mode)
      }, { uid: profile.uid, mode })
      const f = await fixture(page)
      await select(page).setInputFiles(file('privacy.jpg'))
      await confirmUpload(page, 1)
      await expect(page.getByText('Uploaded', { exact: true })).toBeVisible()
      const original = f.bodies.get('1-original')!
      expect(original.equals(sample('privacy.jpg'))).toBe(mode === 'keep')
      expect(f.requests[0].original).toMatchObject({
        width: 32,
        height: 64,
        bytes: original.length,
        sha256: digest(original),
      })
      for (const field of [
        'LocationMarker',
        'PrivateCity',
        'PrivateLocation',
        'PrivateThumb',
        'LatitudeMarker',
      ])
        expect(original.includes(field), field).toBe(mode === 'keep')
      for (const field of [
        'Secret Artist',
        'Secret Rights',
        'SecretCopyright',
        'CustomRights',
        'SecretCreator',
        'SecretComment',
        'Test Model',
      ])
        expect(original.includes(field), field).toBe(mode !== 'clear')
      expect(f.requests[0].taken_at).toBe(mode === 'clear' ? undefined : '2023-01-02T03:04:05+08:00')
      for (const k of ['preview', 'thumbnail'])
        for (const t of ['EXIF', 'XMP ', 'Secret']) expect(f.bodies.get('1-' + k)!.includes(t)).toBe(false)
    },
  )
}

test('private cleaning refuses unsupported originals without blocking animation uploads', async ({
  page,
}) => {
  const f = await fixture(page)
  const b = sample('motion.gif')
  const comment = Buffer.from([33, 254, 6, ...Buffer.from('Secret'), 0])
  await select(page).setInputFiles([
    file('still.avif'),
    { ...file('motion.gif'), buffer: Buffer.concat([b.subarray(0, -1), comment, b.subarray(-1)]) },
    file('motion.png'),
    file('motion.webp'),
  ])
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Upload metadata' }).click()
  await page.getByRole('option', { name: 'Clear all metadata' }).click()
  await confirmUpload(page, 4)
  await expect(page.getByText(/cannot be cleaned safely/)).toBeVisible()
  await expect(page.getByText('Uploaded', { exact: true })).toHaveCount(3)
  expect(f.requests).toHaveLength(3)
  expect(f.bodies.get('1-original')!.includes('Secret')).toBe(false)
  for (const { original } of f.requests)
    expect(original.animation).toMatchObject({ frames: 2, duration_ms: 200 })
  expect(await page.evaluate(uid => localStorage.getItem('gofurry.workspace.gallery.privacy.v1.' + uid), profile.uid)).toBeNull()
})

test('private metadata in WebP preserves camera-local time or removes it and rejects invalid dates', async ({
  page,
}) => {
  const f = await fixture(page)
  const invalid = file('camera.webp')
  invalid.name = 'broken-date.webp'
  invalid.buffer.write('2023:02:29', invalid.buffer.indexOf('2023:01:02'))
  await select(page).setInputFiles([file('camera.webp'), invalid])
  await confirmUpload(page, 2)
  await expect(page.getByText('Uploaded', { exact: true })).toHaveCount(2)
  expect(f.requests[0]).toMatchObject({ taken_at: '2023-01-02T03:04:05Z', camera_local: true })
  expect(f.requests[1].taken_at).toBeUndefined()
  await select(page).setInputFiles(file('camera.webp'))
  await page.getByRole('combobox', { name: 'Upload metadata' }).click()
  await page.getByRole('option', { name: 'Clear all metadata' }).click()
  await confirmUpload(page, 1)
  await expect.poll(() => f.bodies.has('3-preview')).toBe(true)
  expect(f.requests[2].taken_at).toBeUndefined()
  expect(f.bodies.get('3-original')!.includes('WebP Artist')).toBe(false)
  expect(f.bodies.get('3-original')!.includes('EXIF')).toBe(false)
})

test('private formats honor HEIC transforms and skip the transparent leading frame', async ({ page }) => {
  const f = await fixture(page)
  await select(page).setInputFiles(['heif2.heic', 'heif6.heic', 'transparent.gif'].map(file))
  await confirmUpload(page, 3)
  await expect(page.getByText('Uploaded', { exact: true })).toHaveCount(3)
  expect(f.requests[1].original).toMatchObject({ width: 32, height: 64 })
  for (const i of [1, 2, 3]) {
    const [red, , blue, alpha] = await page.evaluate(
      async bytes => {
        const bmp = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.drawImage(bmp, 0, 0)
        bmp.close()
        return [...ctx.getImageData(2, 2, 1, 1).data]
      },
      Array.from(f.bodies.get(i + '-thumbnail')!),
    )
    if (i === 1) expect(blue).toBeGreaterThan(red)
    if (i === 2) expect(red).toBeGreaterThan(blue)
    expect(alpha).toBe(255)
  }
})

test('private cleaning waits for identical local bytes to settle, then shows the duplicate', async ({
  page,
}) => {
  const f = await fixture(page)
  let finish!: () => void
  const held = new Promise<void>(resolve => {
    finish = resolve
  })
  let confirmed = false
  await page.route(
    edge,
    async route => {
      await held
      await route.fallback()
    },
    { times: 1 },
  )
  await page.route('**/gallery/uploads**', async route => {
    if (route.request().url().endsWith('/complete')) confirmed = true
    if (route.request().postDataJSON().original_filename === 'other.jpg') {
      expect(confirmed).toBe(true)
      return route.fulfill({ json: { status: 'duplicate', image_id: 'one', folder_id: null } })
    }
    await route.fallback()
  })
  const other = file('privacy.jpg')
  other.name = 'other.jpg'
  other.buffer.write('Other Author!', other.buffer.indexOf('Secret Artist'))
  await select(page).setInputFiles([file('privacy.jpg'), other])
  await page.getByRole('combobox', { name: 'Upload metadata' }).click()
  await page.getByRole('option', { name: 'Clear all metadata' }).click()
  await confirmUpload(page, 2)
  await expect(page.getByText('Processing image', { exact: true })).toHaveCount(1)
  finish()
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible()
  await expect(page.getByText(/Already in Root/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Move here' })).toBeVisible()
  expect(f.transfers).toEqual([...variants])
})

test('private animation cleaning strips structured coordinates and rights without altering frames', async ({
  page,
}) => {
  const f = await fixture(page)
  const xml = Buffer.from(
    '<meta xmlns:g="http://www.w3.org/2003/01/geo/wgs84_pos#" xmlns:d="urn:credits" g:lat="12.345678" d:Creator="KeptArtist"><g:long>33.333333</g:long><d:Rights>KeptRights</d:Rights></meta>',
  )
  const png = sample('motion.png')
  const packet = Buffer.concat([Buffer.from('iTXtXML:com.adobe.xmp'), Buffer.alloc(5), xml])
  const length = Buffer.alloc(4),
    crc = Buffer.alloc(4)
  length.writeUInt32BE(packet.length - 4)
  crc.writeUInt32BE(crc32(packet))
  const photo = {
    ...file('motion.png'),
    buffer: Buffer.concat([png.subarray(0, 33), length, packet, crc, png.subarray(33)]),
  }
  const webp = sample('motion.webp')
  const riff = Buffer.concat([webp, Buffer.from('XMP '), Buffer.alloc(4), xml, Buffer.alloc(xml.length % 2)])
  riff[20] |= 4
  riff.writeUInt32LE(riff.length - 8, 4)
  riff.writeUInt32LE(xml.length, webp.length + 4)
  const files = [photo, { ...file('motion.webp'), buffer: riff }]
  for (const [index, mode] of ['Remove location', 'Clear all metadata'].entries()) {
    await select(page).setInputFiles(files)
    await page.getByRole('combobox', { name: 'Upload metadata' }).click()
    await page.getByRole('option', { name: mode }).click()
    await confirmUpload(page, 2)
    await expect.poll(() => f.bodies.has((index + 1) * 2 + '-preview')).toBeTruthy()
    for (const [i, original] of [png, webp].entries()) {
      const stored = f.bodies.get(index * 2 + i + 1 + '-original')!
      for (const value of ['12.345678', '33.333333']) expect(stored.includes(value)).toBe(false)
      for (const value of ['KeptArtist', 'KeptRights']) expect(stored.includes(value)).toBe(index === 0)
      if (index === 1) expect(stored).toEqual(original)
    }
  }
})
test('share save publishes only the authorized bytes through the normal gallery queue',async({page})=>{
 const f=await fixture(page)
 const photo=file('still.webp')
 await page.route('**/api/v1/gallery/albums',r=>r.fulfill({json:{albums:[],limit:20}}))
 await page.route('**/shared-access',r=>{
 const {action}=r.request().postDataJSON()
 return r.fulfill({json:{download:'preview',total:1,kind:'image',endpoint:'/shared-media',save:true,items:[{name:'',path:null,mime:'image/webp',bytes:photo.buffer.length,id:'photo',grant:action}]}})
 })
 await page.route('**/shared-media',r=>r.fulfill({body:photo.buffer,contentType:'image/webp',headers:r.request().headers().authorization==='Bearer save'?{'X-Import-Receipt':'proof'}:{}}))
 await page.goto('/s/'+'a'.repeat(52))
 await page.getByRole('button',{name:/Save to my gallery/}).click()
 const dialog=page.getByRole('dialog')
 await dialog.getByRole('button',{name:'Save to my gallery',exact:true}).click()
 await expect(dialog.getByText(/Saved 1 · Existing 0 · Failed 0/)).toBeVisible()
 expect(f.requests[0].import_receipt).toBe('proof')
 expect(f.requests[0].original.sha256).toBe(digest(photo.buffer))
 expect(f.requests[0].folder_id).toBeNull()
 expect(f.transfers).toEqual(variants)
})

test('album upload keeps the destination and associates existing files without a second PUT',async({page})=>{
 const f=await fixture(page)
 const id='018e8771-f56b-7000-8000-000000000002'
 const added:string[]=[]
 await page.route('**/api/v1/gallery/albums',r=>{
 const body=r.request().postDataJSON()
 if(body.action==='add'){expect(body.id).toBe(id);added.push(...body.images)}
 return r.fulfill({json:{albums:[{id,name:'First album',total:0,version:1}],limit:20}})
 })
 await page.goto('/workspace/albums/'+id+'/')
 await expect(page.getByRole('heading',{name:/First album/})).toBeVisible()
 await select(page).setInputFiles([file('still.webp'),{...file('still.png'),name:'duplicate'}])
 await expect(page.getByText('Album · First album')).toBeVisible()
 await confirmUpload(page,2)
 await expect.poll(()=>added.length).toBe(2)
 expect(added).toContain('existing')
 expect(f.requests.every(d=>d.folder_id===null)).toBe(true)
 expect(f.transfers).toHaveLength(3)
})

test('share save checks the receipt and associates an existing photo without moving or uploading it', async ({ page }) => {
  const f = await fixture(page)
  const photo = file('still.webp')
  const added: string[] = []
  const album = '018e8771-f56b-7000-8000-000000000002'
  let valid = false
  await page.route('**/api/v1/gallery/albums', r => {
    const input = r.request().postDataJSON()
    if (input.action === 'add') {
      expect(input.id).toBe(album)
      added.push(...input.images)
    }
    return r.fulfill({ json: { albums: [{ id: album, name: 'Seasons' }] } })
  })
  await page.route('**/shared-access', r => r.fulfill({ json: {
    download: 'preview', total: 1, kind: 'image', endpoint: '/shared-media', save: true,
    items: [{ name: '', path: null, mime: 'image/webp', bytes: photo.buffer.length, id: 'photo',
      grant: r.request().postDataJSON().action }],
  } }))
  await page.route('**/shared-media', r => r.fulfill({
    body: photo.buffer, contentType: 'image/webp',
    headers: valid && r.request().headers().authorization === 'Bearer save' ? { 'X-Import-Receipt': 'proof' } : {},
  }))
  let starts = 0
  await page.route('**/api/v1/gallery/uploads', r => {
    expect(r.request().postDataJSON()).toMatchObject({ folder_id: 'album', import_receipt: 'proof' })
    starts++
    return r.fulfill({ json: { status: 'duplicate', image_id: 'existing', folder_id: 'elsewhere', location: 'gallery' } })
  })
  await page.goto('/s/' + 'a'.repeat(52))
  const dialog = page.getByRole('dialog')
  for (const authorized of [false, true]) {
    valid = authorized
    await page.getByRole('button', { name: 'Save to my gallery' }).click()
    const save = dialog.getByRole('button', { name: 'Save to my gallery' })
    await expect(save).toBeEnabled()
    for (const [i, name] of ['Winter', 'Seasons'].entries()) {
      await dialog.getByRole('combobox').nth(i).click()
      await page.getByRole('option', { name }).click()
    }
    await save.click()
    await expect(dialog).toContainText(valid ? 'Saved 0 · Existing 1 · Failed 0' : 'No valid save authorization')
    expect(starts).toBe(valid ? 1 : 0)
    expect(added).toEqual(valid ? ['existing'] : [])
    expect(f.transfers).toHaveLength(0)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
})

test('gallery browser rejects a WebP header without decodable pixels before requesting grants', async ({ page }) => {
  const { requests, transfers } = await fixture(page)
  const buffer = Buffer.from('524946461800000057454250565038200b0000001000009d012a400040000000', 'hex')
  await select(page).setInputFiles({ name: 'header.webp', mimeType: 'image/webp', buffer })
  await expect(page.getByText(/Damaged or invalid/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Upload (0)', exact: true })).toBeDisabled()
  expect(requests).toHaveLength(0)
  expect(transfers).toHaveLength(0)
})

test('a burst of confirmed uploads reconciles storage and visible totals together', async ({ page }) => {
  const reads = new Map<string, number>()
  page.on('request', req => {
    const name = new URL(req.url()).pathname.split('/').pop()!
    if (req.method() === 'GET') reads.set(name, (reads.get(name) ?? 0) + 1)
  })
  const f = await fixture(page)
  const names = ['still.png', 'still.webp', 'exif6.jpg', 'exif2.jpg', 'square.png', 'thin.png']
  await select(page).setInputFiles(names.map(file))
  await confirmUpload(page, names.length)
  await expect.poll(() => f.transfers.length).toBe(3 * names.length)
  await expect(page.locator('main header').filter({hasText:'Winter'})).toContainText('6 images')
  for (const kind of ['storage', 'folders', 'images']) {
    expect(reads.get(kind)).toBeGreaterThan(1)
    expect(reads.get(kind)).toBeLessThan(names.length)
  }
  expect(reads.get('tags')).toBe(1)
})
