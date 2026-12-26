import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const edge = 'https://edge-dev.gofurry.com/v1/gallery/'
const body = readFileSync('../../services/edge/tests/images/still.png')
async function setup(page: Page, count = 3) {
  let tag = 'first'
  const access: string[] = [],
    reads: string[] = []
  const link = (id: string, variant: string, expired = false) => ({
    url: edge + id + '/' + variant + '?token=test',
    expires_at: new Date(Date.now() + (expired ? -1 : 300000)).toISOString(),
  })
  let images = Array.from({ length: count }, (_, i) => ({
    id: String(i),
    original_filename: 'Lake ' + i + '.png',
    folder_id: null as null | string,
    width: 64,
    height: 32,
    mime: 'image/png',
    bytes: body.length,
    source_url: 'https://example.org/sky',
    author_name: null,
    tag_ids: [],
    updated_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    thumbnail: link(String(i), 'thumbnail', i === 0),
  }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.route('**/api/v1/me', r =>
    r.fulfill({
      json: { authenticated: true, uid: 12345678, display_name: 'River', avatar: null, session_tag: tag },
    }),
  )
  await page.route('**/api/v1/gallery/tags', route => route.fulfill({ json: { tags: [] } }))
  await page.route('**/api/v1/gallery/folders', r =>
    r.fulfill({ json: { folders: [{ id: 'album', parent_id: null, name: 'Alpine' }] } }),
  )
  await page.route('**/api/v1/gallery/storage', r =>
    r.fulfill({
      json: {
        used_bytes: images.length * body.length,
        available_bytes: 100000000 - images.length * body.length,
        limit_bytes: 100000000,
        reserved_bytes: 0,
      },
    }),
  )
  await page.route('**/api/v1/gallery/images**', r => {
    const req = r.request(),
      url = new URL(req.url())
    expect(req.headers()['x-gofurry-session']).toBe(tag)
    const id = url.pathname.split('/')[5]
    if (url.pathname.endsWith('/access')) {
      const variant = url.searchParams.get('variant')!
      access.push(id + '/' + variant)
      return r.fulfill({ json: link(id, variant) })
    }
    if (req.method() === 'DELETE') {
      images = images.filter(image => image.id !== id)
      return r.fulfill({ status: 204 })
    }
    if (req.method() === 'PATCH') {
      const patch = req.postDataJSON()
      const row = Object.assign(
        images.find(image => image.id === id)!,
        patch,
      )
      return 'author_name' in patch ? r.fulfill({ json: row }) : r.fulfill({ status: 204 })
    }
    const folder = url.searchParams.get('folder')
    const all = images.filter(image => tag === 'first' && (!folder || (image.folder_id ?? 'root') === folder))
    const offset = Number(url.searchParams.get('cursor')),
      size = count > 3 ? 60 : 2
    return r.fulfill({
      json: {
        images: all.slice(offset, offset + size),
        next_cursor: offset + size < all.length ? String(offset + size) : null,
      },
    })
  })
  await page.route(edge + '**', r => {
    reads.push(new URL(r.request().url()).pathname)
    expect(r.request().headers().referer).toBeUndefined()
    return r.fulfill({ body, contentType: 'image/png' })
  })
  await page.goto('/workspace/gallery/')
  await expect(page.locator('.photos img').first()).toBeVisible()
  return {
    access,
    reads,
    switchAccount: async () => {
      tag = 'second'
      await page.evaluate(() => {
        const bus = new BroadcastChannel('gf-account')
        bus.postMessage('session')
        bus.close()
      })
    },
  }
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
test('renew a stale thumbnail, preview and reuse, original only on demand, reset on switch', async ({
  page,
}) => {
  const { access, switchAccount } = await setup(page)
  await expect.poll(() => access).toEqual(['0/thumbnail'])
  await expect(page.locator('.photos button')).toHaveCount(2)
  await button(page, 'Lake 0.png').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('img')).toBeVisible()
  await expect(dialog.getByText('64 × 32')).toBeVisible()
  await expect(dialog.getByRole('link')).toHaveAttribute('rel', 'noreferrer noopener')
  await button(page, 'Full screen').click()
  await expect(button(page, 'Exit full screen')).toBeVisible()
  await button(page, 'Exit full screen').click()
  await expect(button(page, 'Full screen')).toBeVisible()
  await button(page, 'Zoom in').click()
  await expect(button(page, 'Fit image')).toHaveText('150%')
  await page.keyboard.press('ArrowRight')
  await expect(dialog.getByText('Lake 1.png')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(dialog.locator('img')).toBeVisible()
  expect(access.filter(x => x === '0/preview')).toHaveLength(1)
  expect(access.some(v => v.includes('original'))).toBe(false)
  await button(page, 'View original').click()
  await expect.poll(() => access.includes('0/original')).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await button(page, 'Load more').click()
  await button(page, 'Lake 2.png').click()
  await switchAccount()
  await expect(page.getByText('Your gallery is empty')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.photos')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('token=')
})
test('move from all images, filter folder and delete with confirmation', async ({ page }) => {
  await setup(page)
  await button(page, 'Lake 0.png').click()
  const dialog = page.getByRole('dialog')
  await button(page, 'Move').click()
  await expect(dialog.getByRole('button', { name: 'Root', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Alpine', exact: true }).click()
  await button(page, 'Move').click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('link', { name: 'Root', exact: true }).click()
  await expect(button(page, 'Lake 0.png')).toHaveCount(0)
  await page.getByRole('complementary').getByRole('link', { name: 'Alpine' }).click()
  await button(page, 'Lake 0.png').click()
  await expect(dialog.getByText('Alpine')).toBeVisible()
  await button(page, 'Move').click()
  await expect(button(page, 'Move')).toBeDisabled()
  await dialog.getByRole('button', { name: 'Root', exact: true }).click()
  await button(page, 'Cancel').click()
  await button(page, 'Close preview').click()
  await expect(dialog).toHaveCount(0)
  await button(page, 'Lake 0.png').click()
  await button(page, 'Delete').click()
  await expect(dialog.getByText(/cannot be undone/)).toBeVisible()
  await button(page, 'Cancel').click()
  await button(page, 'Delete').click()
  await button(page, 'Delete').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('This folder is empty')).toBeVisible()
  await expect(page.locator('.space')).toContainText('304')
})
test('mobile grid defers distant thumbnails and exposes image details', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 680 })
  const { reads } = await setup(page, 60)
  expect(reads.length).toBeLessThan(30)
  await button(page, 'Lake 0.png').click()
  await button(page, 'Image details').click()
  await expect(button(page, 'Download original')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await button(page, 'Close preview').click()
  await button(page, 'Lake 59.png').scrollIntoViewIfNeeded()
  await expect.poll(() => reads.some(v => v.includes('/59/thumbnail'))).toBe(true)
})

test('retry a failed resource and renew a previously cached preview on demand', async ({ page }) => {
  const { access } = await setup(page)
  const dialog = page.getByRole('dialog')
  let broken = true
  await page.route(edge + '0/preview**', r => (broken ? r.fulfill({ status: 404 }) : r.fallback()))
  await button(page, 'Lake 0.png').click()
  await expect(dialog.getByText(/Image unavailable/)).toBeVisible()
  broken = false
  await button(page, 'Retry').click()
  await expect(dialog.locator('img')).toBeVisible()
  const issued = access.length
  await button(page, 'Close preview').click()
  await page.evaluate(() => {
    const now = Date.now()
    Date.now = () => now + 600000
  })
  await button(page, 'Lake 0.png').click()
  await expect.poll(() => access.length).toBe(issued + 1)
  await expect(dialog.locator('img')).toBeVisible()
})

test('debounced search, scoped filters, reset and fresh cursors', async ({ page }) => {
  const { switchAccount } = await setup(page)
  const queries: URLSearchParams[] = []
  await page.route('**/gallery/images?*', route => {
    const params = new URL(route.request().url()).searchParams
    queries.push(params)
    if (params.get('q') === 'nothing') return route.fulfill({ json: { images: [], next_cursor: null } })
    return route.fallback()
  })
  await page.route('**/images/options?*', r => r.fulfill({ json: { values: ['Sky'] } }))
  const search = page.getByRole('searchbox', { name: 'Search images' })
  await search.pressSequentially('Lake', { delay: 15 })
  await expect.poll(() => queries.length).toBe(1)
  expect(queries[0].get('q')).toBe('Lake')
  await button(page, 'Load more').click()
  await expect(button(page, 'Lake 2.png')).toBeVisible()
  expect(queries.at(-1)?.get('cursor')).toBe('2')
  await button(page, 'Filters').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Author').fill('Sky')
  await dialog.getByLabel('Format').selectOption('image/png')
  await dialog.getByLabel('Orientation').selectOption('landscape')
  await button(page, 'Apply filters').click()
  await expect(button(page, 'Lake 2.png')).toHaveCount(0)
  await expect
    .poll(() => Object.fromEntries(queries.at(-1)!))
    .toEqual({ q: 'Lake', author: 'Sky', mime: 'image/png', orientation: 'landscape' })
  await button(page, 'Load more').click()
  await button(page, 'Lake 2.png').click({ modifiers: ['Meta'] })
  await expect(page.getByText('1 selected')).toBeVisible()
  const count = queries.length
  await button(page, 'Collapse sidebar').click()
  await button(page, 'Expand sidebar').click()
  await expect(page.getByText('1 selected')).toBeVisible()
  await expect(search).toHaveValue('Lake')
  await expect(page.locator('.applied')).toContainText('Sky')
  expect(queries).toHaveLength(count)
  await page.getByLabel('Sort by').selectOption('name_desc')
  await expect(page.locator('.selection-bar')).toHaveCount(0)
  await expect.poll(() => queries.at(-1)?.get('sort')).toBe('name_desc')
  expect(queries.at(-1)?.has('cursor')).toBe(false)
  await button(page, 'Reset filters').click()
  await search.fill('nothing')
  await expect(page.getByText('No matching images')).toBeVisible()
  await button(page, 'Clear search').click()
  await expect(button(page, 'Lake 0.png')).toBeVisible()
  await page.getByRole('complementary').getByRole('link', { name: 'Alpine' }).click()
  await search.fill('Lake')
  await expect.poll(() => Object.fromEntries(queries.at(-1)!)).toEqual({ q: 'Lake', folder: 'album' })
  await switchAccount()
  await expect(search).toHaveValue('')
  await expect(page.getByText('This folder is empty')).toBeVisible()
})

test('add a private tag while editing metadata, filter by it and manage the library', async ({ page }) => {
  await setup(page)
  const modal = page.getByRole('dialog')
  const library: string[] = []
  await page.route('**/gallery/tags**', r => {
    const req = r.request()
    expect(req.headers()['x-gofurry-session']).toBe('first')
    if (req.method() === 'DELETE') {
      library.pop()
      return r.fulfill({ status: 204 })
    }
    const name = req.postDataJSON().name
    library[0] = name
    return r.fulfill({ json: { name, id: 'sky' } })
  })
  await button(page, 'Load more').click()
  await button(page, 'Lake 2.png').click()
  await button(page, 'Edit details').click()
  await modal.getByLabel('Author').fill('A-B')
  await modal.getByLabel('Source URL').fill('https://studio.example/art')
  await modal.getByRole('searchbox').fill('雲')
  await button(page, 'Create tag').click()
  await expect(modal.getByRole('checkbox', { name: '雲' })).toBeChecked()
  await button(page, 'Save').click()
  await expect(modal.getByText('A-B')).toBeVisible()
  await expect(modal.getByRole('link')).toHaveAttribute('href', 'https://studio.example/art')
  await expect(modal.getByText('雲')).toBeVisible()
  await button(page, 'Close preview').click()
  await expect(page.locator('.photos button')).toHaveCount(3)
  await button(page, 'Manage tags').click()
  await button(page, 'Rename').click()
  await modal.getByLabel('Tag name').fill('Cloud')
  await button(page, 'Save').click()
  await expect(modal.getByText('Cloud')).toBeVisible()
  await button(page, 'Close').click()
  await button(page, 'Filters').click()
  await modal.getByRole('checkbox', { name: 'Cloud' }).check()
  const query = page.waitForRequest(r => new URL(r.url()).searchParams.get('tags') === 'sky')
  await button(page, 'Apply filters').click()
  await query
  await button(page, 'Manage tags').click()
  await button(page, 'Delete').click()
  await expect(modal.getByText(/Remove this tag/)).toBeVisible()
  await button(page, 'Delete').click()
  await expect(modal.getByText('No matching tags')).toBeVisible()
  await button(page, 'Close').click()
  expect(library).toHaveLength(0)
  await expect(page.locator('.applied')).toHaveCount(0)
})

test('range and touch selection send one atomic batch, preserve across pages, clear on switch', async ({
  page,
}) => {
  const { switchAccount } = await setup(page)
  const modal = page.getByRole('dialog')
  const calls: Array<{ action: string; image_ids: string[]; tag_ids?: string[]; folder_id?: string }> = []
  await page.route('**/gallery/images/batch', r => {
    const data = r.request().postDataJSON()
    expect(Object.keys(data.expected_updated_at)).toEqual(data.image_ids)
    calls.push(data)
    return r.fulfill({ status: 204 })
  })
  await page.route('**/gallery/tags', r => r.fulfill({ json: { id: 'tag', name: 'Forest' } }))
  await button(page, 'Lake 0.png').click({ modifiers: ['Control'] })
  await button(page, 'Load more').click()
  await expect(page.getByText('1 selected')).toBeVisible()
  await button(page, 'Lake 2.png').click({ modifiers: ['Shift'] })
  await expect(page.getByText('3 selected')).toBeVisible()
  await button(page, 'Lake 1.png').click()
  await button(page, 'Add tags').click()
  await modal.getByRole('searchbox').fill('Forest')
  await button(page, 'Create tag').click()
  await modal.getByRole('button', { name: 'Add tags' }).click()
  await expect(modal).toHaveCount(0)
  expect(calls[0]).toMatchObject({ action: 'add_tags', image_ids: ['0', '2'], tag_ids: ['tag'] })
  await page.setViewportSize({ width: 360, height: 720 })
  for (const name of ['Remove tags', 'Move', 'Delete']) {
    await button(page, 'Select images').click()
    await button(page, 'Select loaded').click()
    await expect(page.getByText('2 selected')).toBeVisible()
    await button(page, name).click()
    if (name === 'Move') await modal.getByRole('button', { name: 'Alpine', exact: true }).click()
    if (name === 'Remove tags') await modal.getByRole('checkbox').check()
    if (name === 'Delete') await expect(modal.getByText(/delete 2 images/)).toBeVisible()
    await modal.getByRole('button', { name }).click()
    await expect(modal).toHaveCount(0)
    await expect(page.locator('.selection-bar')).toHaveCount(0)
  }
  expect(calls).toHaveLength(4)
  expect(calls[1]).toMatchObject({ action: 'remove_tags', tag_ids: ['tag'] })
  expect(calls[2]).toMatchObject({ action: 'move', folder_id: 'album' })
  expect(calls[3]).toMatchObject({ action: 'delete', image_ids: ['0', '1'] })
  await button(page, 'Select images').click()
  await button(page, 'Lake 0.png').click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await switchAccount()
  await expect(page.locator('.selection-bar')).toHaveCount(0)
})

test('do not truncate more than 100 loaded selections', async ({ page }) => {
  await setup(page, 101)
  await button(page, 'Load more').click()
  await expect(page.locator('.photos button')).toHaveCount(101)
  await button(page, 'Select images').click()
  await button(page, 'Select loaded').click()
  await expect(page.getByText('101 selected')).toBeVisible()
  await expect(button(page, 'Delete')).toBeDisabled()
  await button(page, 'Lake 0.png').click()
  await expect(button(page, 'Delete')).toBeEnabled()
  await button(page, 'Clear selection').click()
  await expect(button(page, 'Delete')).toBeDisabled()
})

test('late searches cannot replace new results and a stale batch can refresh', async ({ page }) => {
  await setup(page)
  let release!: () => void
  const wait = new Promise<void>(resolve => {
    release = resolve
  })
  await page.route('**/gallery/images?*', async r => {
    const q = new URL(r.request().url()).searchParams.get('q')
    if (q === 'old') {
      await wait
      return r.fulfill({ json: { images: [], next_cursor: null } })
    }
    return r.fallback()
  })
  const input = page.getByRole('searchbox', { name: 'Search images' })
  const start = page.waitForRequest(r => new URL(r.url()).searchParams.get('q') === 'old')
  await input.fill('old')
  await start
  await input.fill('Lake')
  await expect(button(page, 'Lake 0.png')).toBeVisible()
  release()
  await page.route('**/gallery/images/batch', r =>
    r.fulfill({ status: 409, json: { error: { message: 'gallery_changed' } } }),
  )
  await button(page, 'Lake 0.png').click({ modifiers: ['Control'] })
  await button(page, 'Delete').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('alert')).toContainText('gallery changed')
  await button(page, 'Refresh gallery').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.photos button')).toHaveCount(2)
  await expect(page.locator('.selection-bar')).toHaveCount(0)
})

test('download requests an attachment grant only on explicit action', async ({ page }) => {
  await setup(page)
  await page.route(edge + '0/original**', r =>
    r.fulfill({
      body,
      contentType: 'image/png',
      headers: { 'Content-Disposition': 'attachment; filename="Lake 0.png"' },
    }),
  )
  await button(page, 'Lake 0.png').click()
  const grant = page.waitForRequest(r => new URL(r.url()).searchParams.get('disposition') === 'download')
  const download = page.waitForEvent('download')
  await button(page, 'Download original').click()
  expect(new URL((await grant).url()).searchParams.get('variant')).toBe('original')
  expect((await download).suggestedFilename()).toBe('Lake 0.png')
})

test('desktop gallery scroll loads distant images without moving the header or footer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const { reads } = await setup(page, 60)
  const header = page.getByRole('banner')
  const toggle = button(page, 'Collapse sidebar')
  const before = await toggle.boundingBox()
  expect(reads.length).toBeLessThan(30)
  const next = button(page, 'Lake 40.png')
  await next.evaluate(el => {
    const viewport = el.closest('main')!
    viewport.scrollTop += el.getBoundingClientRect().top - viewport.getBoundingClientRect().bottom - 100
  })
  await expect(next).not.toBeInViewport()
  await expect.poll(() => reads.some(v => v.includes('/40/thumbnail'))).toBe(true)
  await button(page, 'Lake 59.png').scrollIntoViewIfNeeded()
  await expect.poll(() => reads.some(v => v.includes('/59/thumbnail'))).toBe(true)
  expect(await page.getByRole('main').evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  expect((await header.boundingBox())?.y).toBe(0)
  expect(await toggle.boundingBox()).toEqual(before)
  await button(page, 'Lake 59.png').click()
  await expect(page.getByRole('dialog').locator('img')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Lake 59.png')).toBeInViewport()
})

test('internal image moves use only the dragged selection and never the external upload flow', async ({
  page,
}) => {
  const writes: { method: string; body: any }[] = []
  const uploads: string[] = []
  page.on('request', req => {
    const url = new URL(req.url())
    if (url.pathname.includes('/uploads')) uploads.push(req.method())
    if (url.pathname.includes('/gallery/images/') && ['PATCH', 'POST'].includes(req.method()))
      writes.push({ method: req.method(), body: req.postDataJSON() })
  })
  await setup(page)
  await page.route('**/gallery/images/batch', r => r.fulfill({ status: 204 }))
  const side = page.getByRole('complementary')
  const alpine = side.getByRole('link', { name: 'Alpine' })
  const img = (i: number) => button(page, 'Lake ' + i + '.png')
  await img(0).dragTo(page.locator('.drop'))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Load more').click()
  await img(0).click({ modifiers: ['Control'] })
  await img(1).click()
  await img(2).dragTo(alpine)
  await expect.poll(() => writes.length).toBe(1)
  expect(writes[0]).toMatchObject({ method: 'PATCH', body: { folder_id: 'album' } })
  await expect(page.locator('.selection-bar')).toHaveCount(0)
  await img(0).click({ modifiers: ['Control'] })
  await img(1).click()
  await img(0).dragTo(alpine)
  await expect.poll(() => writes.length).toBe(2)
  expect(writes[1]).toMatchObject({
    method: 'POST',
    body: { action: 'move', image_ids: ['0', '1'], folder_id: 'album' },
  })
  await side.getByRole('link', { name: 'Root' }).click()
  await img(0).dragTo(page.locator('.cards a'))
  await expect.poll(() => writes.length).toBe(3)
  await alpine.click()
  await button(page, 'Collapse sidebar').click()
  await img(0).hover()
  await page.mouse.down()
  await button(page, 'Folders').hover()
  const root = side.getByRole('link', { name: 'Root', exact: true })
  await expect(root).toBeVisible()
  await root.hover()
  await page.mouse.up()
  await expect.poll(() => writes.length).toBe(4)
  expect(writes.at(-1)).toMatchObject({ method: 'PATCH', body: { folder_id: null } })
  await expect(button(page, 'Expand sidebar')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('gofurry.workspace.sidebar'))).toBe('collapsed')
  expect(uploads).toEqual([])
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a temporary rail tree restores its preference on Escape and a failed image move stays visible', async ({
  page,
}) => {
  await setup(page)
  await page.route('**/gallery/images/0', r =>
    r.fulfill({ status: 409, json: { error: { message: 'gallery_changed' } } }),
  )
  await button(page, 'Collapse sidebar').click()
  await button(page, 'Lake 0.png').hover()
  await page.mouse.down()
  await button(page, 'Folders').hover()
  const alpine = page.getByRole('complementary').getByRole('link', { name: 'Alpine' })
  await expect(alpine).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(alpine).toHaveCount(0)
  await button(page, 'Expand sidebar').click()
  await button(page, 'Lake 0.png').dragTo(alpine)
  await expect(page.getByRole('alert')).toBeVisible()
  await button(page, 'Lake 0.png').click()
  await expect(page.getByRole('dialog').locator('img')).toBeVisible()
})
