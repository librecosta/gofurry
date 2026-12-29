import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const edge = 'https://edge-dev.gofurry.com/v1/gallery/'
const body = readFileSync('../../services/edge/tests/images/still.png')
type Browsing = { motion?: boolean; photo?: boolean; size?: number; url?: string; manual?: boolean; defaults?: boolean }
async function setup(page: Page, count = 3, varied = false, browse?: Browsing) {
  // Cursor and long-scroll fixtures explicitly opt in on the first visit.
  if (!browse?.size && !browse?.defaults) await page.addInitScript(() => {
    const key = 'gofurry.workspace.gallery.browseMode'
    if (!localStorage.getItem(key)) localStorage.setItem(key, 'continuous')
  })
  const manual = browse?.manual
  // These cases explicitly exercise the manual cursor fallback on engines
  // without IntersectionObserver. Normal observer delivery is tested below.
  if (manual) await page.addInitScript(() => Reflect.deleteProperty(window, 'IntersectionObserver'))
  let tag = 'first'
  const access: string[] = [],
    reads: string[] = []
  const link = (id: string, variant: string, expired = false) => ({
    url: edge + id + '/' + variant + '?token=test',
    expires_at: new Date(Date.now() + (expired ? -1 : 300000)).toISOString(),
  })
  const queries: URLSearchParams[] = []
  if (browse?.size)
    await page.addInitScript(size => {
      if (!localStorage.getItem('gofurry.workspace.gallery.pageSize')) {
        localStorage.setItem('gofurry.workspace.gallery.browseMode', 'pagination')
        localStorage.setItem('gofurry.workspace.gallery.pageSize', String(size))
      }
    }, browse.size)
  let images = Array.from({ length: count }, (_, i) => ({
    id: String(i),
    content_id: 'content-' + i,
    protected: false,
    shared: i === 1,
    original_filename: varied && i === 3 ? '夜・猫'.repeat(70) + '.final.png' : 'Lake ' + i + '.png',
    folder_id: null as null | string,
    width: varied ? [2560, 32, 80, 64, 64, 80, 16384, 1][i % 8] : 64,
    height: varied ? [1280, 64, 80, 32, 32, 80, 1, 16384][i % 8] : 32,
    ...(browse?.motion && i < 2 ? { animation: { frames: 2, duration_ms: 200, loops: 1 } } : {}),
    mime: browse?.motion && i < 2 ? 'image/gif' : browse?.photo && i === 0 ? 'image/jpeg' : 'image/png',
    bytes: browse?.photo && i === 0 ? readFileSync('../../services/edge/tests/images/privacy.jpg').length : body.length,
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
    r.fulfill({
      json: {
        folders: [{ id: 'album', parent_id: null, name: 'Alpine' }],
        usage: [null, 'album'].map(folder_id => {
          const total_count = images.filter(row => tag === 'first' && row.folder_id === folder_id).length
          return { folder_id, total_count, total_bytes: total_count * body.length }
        }),
      },
    }),
  )
  await page.route('**/api/v1/gallery/storage', r =>
    r.fulfill({
      json: {
        used_bytes: count * body.length,
        available_bytes: 2_000_000_000 - count * body.length,
        limit_bytes: 2_000_000_000,
        reserved_bytes: 0,
      },
    }),
  )
  await page.route('**/api/v1/gallery/images**', r => {
    const req = r.request(),
      url = new URL(req.url())
    expect(req.headers()['x-gofurry-session']).toBe(tag)
    const id = url.pathname.split('/')[5]
    if(id==='lifecycle'){
      const data=req.postDataJSON()
      const rows=images.filter(row=>data.image_ids.includes(row.id))
      if(data.preview) return r.fulfill({json:{image_count:rows.length,folders:0,bytes:body.length*rows.length,protected:rows.filter(row=>row.protected).length,snapshot:'initial'}})
      expect(data.snapshot).toBe('initial')
      images=images.filter(row=>!rows.includes(row))
      return r.fulfill({json:{trash_id:'first'}})
    }
    if (id === 'protection') {
      const data = req.postDataJSON()
      const updated_at = new Date().toISOString()
      for (const image of images) if (data.image_ids.includes(image.id)) {
        expect(data.expected_updated_at[image.id]).toBe(image.updated_at)
        image.protected = data.protected
        image.updated_at = updated_at
      }
      return r.fulfill({ json: { changed: data.image_ids.length, updated_at } })
    }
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
    const all = images.filter(image => tag === 'first' && (!url.searchParams.has('protected') || image.protected) && (!folder || (image.folder_id ?? 'root') === folder))
    queries.push(url.searchParams)
    const size = browse && !manual ? Number(url.searchParams.get('limit')) : count > 3 ? 60 : 2
    const offset = url.searchParams.has('page')
      ? (Number(url.searchParams.get('page')) - 1) * size
      : Number(url.searchParams.get('cursor'))
    return r.fulfill({
      json: {
        ...(url.searchParams.has('include_stats')
          ? { total_count: all.length, total_bytes: all.length * body.length }
          : {}),
        images: all.slice(offset, offset + size),
        next_cursor:
          !url.searchParams.has('page') && offset + size < all.length ? String(offset + size) : null,
      },
    })
  })
  await page.route('**/images/options?*', r => r.fulfill({ json: { values: [] } }))
  await page.route(edge + '**', r => {
    reads.push(new URL(r.request().url()).pathname)
    expect(r.request().headers().referer).toBeUndefined()
    const index = Number(new URL(r.request().url()).pathname.split('/')[3])
    if (r.request().url().includes('/original') && (browse?.motion || (browse?.photo && index === 0))) {
      const name = browse.motion ? 'motion.gif' : 'privacy.jpg'
      return r.fulfill({
        body: readFileSync('../../services/edge/tests/images/' + name),
        contentType: browse.motion ? 'image/gif' : 'image/jpeg',
        headers: { 'Access-Control-Allow-Origin': '*' },
      })
    }
    const name = [
      'still.png',
      'exif6.jpg',
      'square.png',
      'still.png',
      'still.png',
      'square.png',
      'thin.png',
      'thin.png',
    ][index % 8]
    return r.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: varied ? readFileSync('../../services/edge/tests/images/' + name) : body,
      contentType: varied && name.endsWith('jpg') ? 'image/jpeg' : 'image/png',
    })
  })
  await page.goto(browse?.url ?? '/workspace/gallery/')
  await expect(page.locator('[data-results] img').first()).toBeVisible()
  return {
    queries,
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
async function command(page: Page, name: string) {
  await button(page, 'Image actions').click()
  await page.getByRole('menuitem', { name, exact: true }).click()
}
const loaded = (page: Page) => page.getByRole('checkbox', { name: 'Select all loaded images' })
test('renew a stale thumbnail, preview and reuse, original only on demand, reset on switch', async ({
  page,
}) => {
  const { access, switchAccount } = await setup(page, 3, false, { manual: true })
  await expect.poll(() => access).toEqual(['0/thumbnail'])
  await expect(page.locator('button[data-photo]')).toHaveCount(2)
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
  await expect(dialog.locator('output')).toHaveText('150%')
  await page.keyboard.press('ArrowRight')
  await expect(dialog.getByRole('heading', { name: 'Lake 1.png' })).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(dialog.locator('img')).toBeVisible()
  expect(access.filter(x => x === '0/preview')).toHaveLength(1)
  expect(access.some(v => v.includes('original'))).toBe(false)
  await command(page, 'View original')
  await expect.poll(() => access.includes('0/original')).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await button(page, 'Load more').click()
  await button(page, 'Lake 2.png').click()
  await switchAccount()
  await expect(page.getByText('Your gallery is empty')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-results]')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('token=')
})
test('move from all images, filter folder and delete with confirmation', async ({ page }) => {
  await setup(page)
  await button(page, 'Lake 0.png').click()
  const dialog = page.getByRole('dialog')
  await command(page, 'Move')
  await expect(dialog.getByRole('treeitem', { name: 'Root', exact: true })).toHaveAttribute(
    'data-unselectable',
    '',
  )
  await dialog.getByRole('treeitem', { name: 'Alpine', exact: true }).click()
  await button(page, 'Move').click()
  await expect(dialog).toHaveCount(0)
  const nav = page.getByRole('complementary')
  await expect(nav.getByRole('treeitem', { name: 'Root', exact: true })).toHaveAccessibleDescription('2')
  await expect(nav.getByRole('treeitem', { name: 'Alpine', exact: true })).toHaveAccessibleDescription('1')
  await expect(nav.getByRole('link', { name: 'All images' })).toHaveAccessibleDescription('3')
  await page.getByRole('link', { name: 'Root', exact: true }).click()
  await expect(button(page, 'Lake 0.png')).toHaveCount(0)
  await page.getByRole('complementary').getByRole('link', { name: 'Alpine' }).click()
  await button(page, 'Lake 0.png').click()
  await expect(dialog.getByText('Alpine')).toBeVisible()
  await command(page, 'Move')
  await expect(button(page, 'Move')).toBeDisabled()
  await dialog.getByRole('treeitem', { name: 'Root', exact: true }).click()
  await button(page, 'Cancel').click()
  await button(page, 'Close preview').click()
  await expect(dialog).toHaveCount(0)
  await button(page, 'Lake 0.png').click()
  await command(page, 'Protect')
  await button(page,'Image actions').click()
  await expect(page.getByRole('menuitem',{name:'Remove protection',exact:true})).toBeVisible()
  await page.getByRole('menuitem',{name:'Delete',exact:true}).click()
  await expect(page.getByRole('alertdialog').getByText(/Restore within 30 days/)).toBeVisible()
  await button(page, 'Cancel').click()
  await command(page, 'Delete')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('This folder is empty')).toBeVisible()
  await expect(page.getByRole('complementary')).toContainText('456')
  await expect(nav.getByRole('link', { name: 'All images' })).toHaveAccessibleDescription('2')
  await expect(page.locator('main header')).toContainText('0 images')
})
test('mobile grid defers distant thumbnails and exposes image details', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 680 })
  const { reads } = await setup(page, 60)
  expect(reads.length).toBeLessThan(30)
  await button(page, 'Lake 0.png').click()
  await button(page, 'Image details').click()
  await expect(page.getByRole('dialog', { name: 'Image details' })).toContainText('64 × 32')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Download original')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await button(page, 'Close preview').click()
  await page.getByRole('region',{name:'Private gallery'}).evaluate(el=>el.scrollTop=el.scrollHeight)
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
  const { switchAccount } = await setup(page, 3, false, { manual: true })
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
  await dialog.getByRole('combobox', { name: 'Format' }).click()
  await page.getByRole('option', { name: 'PNG' }).click()
  await dialog.getByRole('radio', { name: 'Landscape' }).click()
  await button(page, 'Apply filters').click()
  await expect(button(page, 'Lake 2.png')).toHaveCount(0)
  await expect
    .poll(() => Object.fromEntries(queries.at(-1)!))
    .toEqual({
      limit: '48',
      include_stats: 'true',
      q: 'Lake',
      author: 'Sky',
      mime: 'image/png',
      orientation: 'landscape',
    })
  await button(page, 'Load more').click()
  await button(page, 'Lake 2.png').click({ modifiers: ['Meta'] })
  await expect(page.getByText('1 selected')).toBeVisible()
  const count = queries.length
  await button(page, 'Collapse sidebar').click()
  await button(page, 'Expand sidebar').click()
  await expect(page.getByText('1 selected')).toBeVisible()
  await button(page, 'Exit selection').click()
  await expect(search).toHaveValue('Lake')
  await expect(page.getByRole('group', { name: 'Applied filters' })).toContainText('Sky')
  expect(queries).toHaveLength(count)
  await page.getByRole('button', { name: /Sort by/ }).click()
  await page.getByRole('menuitemradio', { name: 'Filename Z–A' }).click()
  await expect(page.getByRole('group', { name: 'Batch actions' })).toHaveCount(0)
  await expect.poll(() => queries.at(-1)?.get('sort')).toBe('name_desc')
  expect(queries.at(-1)?.has('cursor')).toBe(false)
  await button(page, 'Clear filters').click()
  await search.fill('nothing')
  await expect(page.getByText('No matching images')).toBeVisible()
  await page.getByRole('group', { name: 'Image tools' }).getByRole('button', { name: 'Clear search' }).click()
  await expect(button(page, 'Lake 0.png')).toBeVisible()
  await page.getByRole('complementary').getByRole('link', { name: 'Alpine' }).click()
  await search.fill('Lake')
  await expect
    .poll(() => Object.fromEntries(queries.at(-1)!))
    .toEqual({ limit: '48', include_stats: 'true', q: 'Lake', folder: 'album', sort: 'name_desc' })
  await switchAccount()
  await expect(search).toHaveValue('')
  await expect(page.getByText('This folder is empty')).toBeVisible()
})

test('add a private tag while editing metadata, filter by it and manage the library', async ({ page }) => {
  await setup(page, 3, false, { manual: true })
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
  await modal.getByRole('combobox', { name: 'Tags' }).fill('雲')
  await page.getByRole('option', { name: /Create tag · 雲/ }).click()
  await expect(page.getByRole('option', { name: '雲' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Remove 雲')).toBeVisible()
  await button(page, 'Save').click()
  await expect(modal.getByText('A-B')).toBeVisible()
  await expect(modal.getByRole('link')).toHaveAttribute('href', 'https://studio.example/art')
  await expect(modal.getByText('雲')).toBeVisible()
  await button(page, 'Close preview').click()
  await expect(page.locator('button[data-photo]')).toHaveCount(3)
  await button(page, 'More actions').click()
  await page.getByRole('menuitem', { name: 'Manage tags' }).click()
  await button(page, 'Rename · 雲').click()
  await modal.getByLabel('Tag name').fill('Cloud')
  await button(page, 'Save').click()
  await expect(modal.getByText('Cloud')).toBeVisible()
  await button(page, 'Close').click()
  await button(page, 'Filters').click()
  await modal.getByRole('combobox', { name: 'Tags' }).click()
  await page.getByRole('option', { name: 'Cloud' }).click()
  await page.keyboard.press('Escape')
  await expect(modal).toBeVisible()
  const query = page.waitForRequest(r => new URL(r.url()).searchParams.get('tags') === 'sky')
  await button(page, 'Apply filters').click()
  await query
  await button(page, 'More actions').click()
  await page.getByRole('menuitem', { name: 'Manage tags' }).click()
  await button(page, 'Delete · Cloud').click()
  await expect(page.getByRole('alertdialog').getByText(/Remove this tag/)).toBeVisible()
  await button(page, 'Delete').click()
  await expect(modal.getByText('No matching tags')).toBeVisible()
  await button(page, 'Close').click()
  expect(library).toHaveLength(0)
  await expect(page.getByRole('group', { name: 'Applied filters' })).toHaveCount(0)
})

test('range and touch selection send one atomic batch, preserve across pages, clear on switch', async ({
  page,
}) => {
  const { switchAccount } = await setup(page, 3, false, { manual: true })
  const modal = page.getByRole('dialog',{name:/^(Add tags|Remove tags|Move)$/})
  const calls: Array<{ action: string; image_ids: string[]; tag_ids?: string[]; folder_id?: string }> = []
  await page.route('**/gallery/images/lifecycle', r=>{
    const data=r.request().postDataJSON()
    if(data.preview)return r.fallback()
    expect(Object.keys(data.expected_updated_at)).toEqual(data.image_ids)
    calls.push(data)
    return r.fulfill({json:{trash_id:'abc'}})
  })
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
  await button(page, 'Tags').click()
  await page.getByRole('menuitem', { name: 'Add tags' }).click()
  await modal.getByRole('combobox', { name: 'Tags' }).fill('Forest')
  await page.getByRole('option', { name: /Create tag · Forest/ }).click()
  await expect(page.getByRole('option', { name: 'Forest' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Remove Forest')).toBeVisible()
  await modal.getByRole('button', { name: 'Add tags' }).click()
  await expect(modal).toHaveCount(0)
  expect(calls[0]).toMatchObject({ action: 'add_tags', image_ids: ['0', '2'], tag_ids: ['tag'] })
  await page.setViewportSize({ width: 360, height: 720 })
  for (const name of ['Remove tags', 'Move', 'Delete']) {
    await button(page, 'Select').click()
    await loaded(page).click()
    await expect(page.getByText('2 selected')).toBeVisible()
    await button(page, 'Batch actions').click()
    await page.getByRole('menuitem', { name, exact: true }).click()
    if (name === 'Move') await modal.getByRole('treeitem', { name: 'Alpine', exact: true }).click()
    if (name === 'Remove tags') {
      await modal.getByRole('combobox', { name: 'Tags' }).click()
      await page.getByRole('option', { name: 'Forest' }).click()
      await page.keyboard.press('Escape')
    }
    const panel = name === 'Delete' ? page.getByRole('alertdialog') : page.getByRole('dialog', {name,exact:true})
    if (name === 'Delete') await expect(panel.getByText(/2 images/)).toBeVisible()
    await panel.getByRole('button', { name, exact: true }).click()
    await expect(panel).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'Batch actions' })).toHaveCount(0)
  }
  expect(calls).toHaveLength(4)
  expect(calls[1]).toMatchObject({ action: 'remove_tags', tag_ids: ['tag'] })
  expect(calls[2]).toMatchObject({ action: 'move', folder_id: 'album' })
  expect(calls[3]).toMatchObject({ action: 'trash', image_ids: ['0', '1'] })
  await button(page, 'Select').click()
  await button(page, 'Lake 0.png').click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await switchAccount()
  await expect(page.getByRole('group', { name: 'Batch actions' })).toHaveCount(0)
})

test('do not truncate more than 100 loaded selections', async ({ page }) => {
  await setup(page, 101, false, { manual: true })
  await button(page, 'Load more').click()
  await expect(page.locator('[data-results]')).toHaveAttribute('data-loaded', '101')
  await page.getByRole('region',{name:'Private gallery'}).evaluate(el=>el.scrollTop=0)
  await button(page, 'Select').click()
  await loaded(page).click()
  await expect(page.getByText('101 selected')).toBeVisible()
  const remove = page.getByRole('menuitem', { name: 'Delete' })
  await button(page, 'Batch actions').click()
  await expect(remove).toBeDisabled()
  await page.keyboard.press('Escape')
  await button(page, 'Lake 0.png').click()
  await button(page, 'Batch actions').click()
  await expect(remove).toBeEnabled()
  await page.getByRole('menuitem', { name: 'Clear selection' }).click()
  await button(page, 'Batch actions').click()
  await expect(remove).toBeDisabled()
})

test('late searches cannot replace new results and a stale batch can refresh', async ({ page }) => {
  await setup(page, 3, false, { manual: true })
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
  await page.route('**/gallery/images/lifecycle', r =>
    r.request().postDataJSON().preview?r.fallback():r.fulfill({ status: 409, json: { error: { message: 'gallery_changed' } } }),
  )
  await button(page, 'Lake 0.png').click({ modifiers: ['Control'] })
  await button(page, 'Batch actions').click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(page.getByRole('alert')).toContainText('gallery changed')
  await button(page, 'Refresh gallery').click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.locator('button[data-photo]')).toHaveCount(2)
  await expect(page.getByRole('group', { name: 'Batch actions' })).toHaveCount(0)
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
  await page.getByRole('region',{name:'Private gallery'}).evaluate(el=>el.scrollTop=el.scrollHeight*.53)
  await next.evaluate(el => {
    const viewport = el.closest('[role="region"]')!
    viewport.scrollTop += el.getBoundingClientRect().top - viewport.getBoundingClientRect().bottom - 100
  })
  await expect(next).not.toBeInViewport()
  await expect.poll(() => reads.some(v => v.includes('/40/thumbnail'))).toBe(true)
  await page.getByRole('region',{name:'Private gallery'}).evaluate(el=>el.scrollTop=el.scrollHeight)
  await button(page, 'Lake 59.png').scrollIntoViewIfNeeded()
  await expect.poll(() => reads.some(v => v.includes('/59/thumbnail'))).toBe(true)
  expect(
    await page.getByRole('region', { name: 'Private gallery' }).evaluate(el => el.scrollTop),
  ).toBeGreaterThan(0)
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
  await setup(page, 3, false, { manual: true })
  await page.route('**/gallery/images/batch', r => r.fulfill({ status: 204 }))
  const side = page.getByRole('complementary')
  const alpine = side.getByRole('link', { name: 'Alpine' })
  const img = (i: number) => button(page, 'Lake ' + i + '.png')
  await img(0).dragTo(page.locator('main header'))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Load more').click()
  await img(0).click({ modifiers: ['Control'] })
  await img(1).click()
  await expect(page.getByText('2 selected')).toBeVisible()
  await img(2).hover()
  await page.mouse.down()
  await alpine.hover()
  await expect(page.getByText('Drop images here')).toHaveCount(0)
  await expect(page.locator('[data-drag-preview] canvas')).toHaveCount(1)
  await expect(page.locator('[data-drag-preview] strong')).toHaveCount(0)
  await page.mouse.up()
  await expect.poll(() => writes.length).toBe(1)
  expect(writes[0]).toMatchObject({ method: 'PATCH', body: { folder_id: 'album' } })
  await expect(page.getByText('2 selected')).toBeVisible()
  await button(page, 'Exit selection').click()
  await expect(img(2)).toHaveCount(0)
  await img(0).click({ modifiers: ['Meta'] })
  await img(1).click()
  await expect(page.getByText('2 selected')).toBeVisible()
  await img(0).hover()
  await page.mouse.down()
  await alpine.hover()
  const layer = page.locator('[data-drag-preview]')
  await expect(layer.locator('canvas')).toHaveCount(2)
  await expect(layer.locator('strong')).toHaveText('2')
  await expect(page.locator('[data-insert]')).toHaveCount(0)
  await expect(page.locator('[data-tree-id="album"]')).toHaveAttribute('data-drop', 'valid')
  await page.mouse.up()
  await expect(layer).toHaveCount(0)
  await expect.poll(() => writes.length).toBe(2)
  expect(writes[1]).toMatchObject({
    method: 'POST',
    body: { action: 'move', image_ids: ['0', '1'], folder_id: 'album' },
  })
  await side.getByRole('link', { name: 'Root' }).click()
  await img(0).dragTo(page.locator('[data-folders] a'))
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

test('the gallery fits the shell and switches sticky bands without repeating a query', async ({ page }) => {
  const reads: string[] = []
  page.on('request', req => {
    if (new URL(req.url()).pathname.endsWith('/gallery/images')) reads.push(req.url())
  })
  await page.addInitScript(() => localStorage.setItem('gofurry.workspace.scrollBehavior', 'pinned'))
  await setup(page, 60)
  const main = page.getByRole('main')
  const title = main.getByRole('heading', { name: 'All images' })
  const tools = main.getByRole('group', { name: 'Image tools' })
  const viewport = main.getByRole('region', { name: 'Private gallery' })
  for (const width of [1920, 1280, 841, 840, 390, 960]) {
    await page.setViewportSize({ width, height: 650 })
    await expect(button(page, width > 840 ? 'Collapse sidebar' : 'Navigation')).toBeVisible()
    await expect(button(page, 'Select')).toBeInViewport()
    await expect
      .poll(() =>
        tools.evaluate(el => {
          const r = el.getBoundingClientRect()
          return (
            [...el.querySelectorAll('input,button')].every(item => {
              const box = item.getBoundingClientRect()
              return box.left >= r.left && box.right <= r.right && box.top >= r.top && box.bottom <= r.bottom
            }) && r.height < 55
          )
        }),
      )
      .toBe(true)
    expect(await viewport.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
    expect(
      await page.evaluate(() => [
        document.documentElement.scrollWidth - innerWidth,
        document.documentElement.scrollHeight - innerHeight,
      ]),
    ).toEqual([0, 0])
  }
  await expect(main).toHaveAttribute('data-scrolling-mode', 'pinned')
  const firstY = await title.evaluate(el => el.getBoundingClientRect().top)
  const toolsY = await tools.evaluate(el => el.getBoundingClientRect().top)
  expect(toolsY).toBeGreaterThan(100)
  expect(toolsY).toBeLessThan(140)
  const inset = await page.locator('[data-results]').evaluate(el => el.getBoundingClientRect().top - 56)
  expect(inset).toBeGreaterThanOrEqual(110)
  expect(inset).toBeLessThanOrEqual(130)
  await button(page, 'Select').click()
  await button(page, 'Lake 0.png').click()
  await viewport.evaluate(el => {
    el.scrollTop = 700
  })
  await expect.poll(() => title.evaluate(el => el.getBoundingClientRect().top)).toBe(firstY)
  expect(await tools.evaluate(el => el.getBoundingClientRect().top)).toBe(toolsY)
  await button(page, 'User menu').press('Enter')
  await page.getByRole('menuitem', { name: 'Workspace settings' }).press('Enter')
  await page.getByRole('radio', { name: 'Compact' }).click()
  await page.goBack()
  await expect(main).toHaveAttribute('data-scrolling-mode', 'compact')
  await expect(title).not.toBeInViewport()
  await expect.poll(() => tools.evaluate(el => el.getBoundingClientRect().top)).toBe(56)
  expect(await viewport.evaluate(el => el.scrollTop)).toBe(700)
  await expect(page.getByText('1 selected')).toBeVisible()
  await viewport.evaluate(el => {
    el.scrollTop = 0
  })
  await expect.poll(() => title.evaluate(el => el.getBoundingClientRect().top)).toBe(firstY)
  await page.setViewportSize({ width: 960, height: 250 })
  await page.getByRole('region',{name:'Private gallery'}).evaluate(el=>el.scrollTop=el.scrollHeight)
  await button(page, 'Lake 59.png').scrollIntoViewIfNeeded()
  await expect(button(page, 'Lake 59.png')).toBeInViewport()
  expect(reads).toHaveLength(1)
})

test('filter edits are staged, tag chips are independent and every sort keeps the query', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 720 })
  await setup(page, 3, false, { manual: true })
  await page.route('**/api/v1/gallery/tags', route =>
    route.fulfill({
      json: {
        tags: [
          { id: 'a', name: 'Night' },
          { id: 'b', name: 'Plants' },
        ],
      },
    }),
  )
  await page.goto('/workspace/gallery/?folder=root')
  await expect(button(page, 'Lake 0.png')).toBeVisible()
  const queries: URLSearchParams[] = []
  await page.route('**/gallery/images?*', route => {
    queries.push(new URL(route.request().url()).searchParams)
    return route.fallback()
  })
  const input = page.getByRole('searchbox')
  await input.dispatchEvent('compositionstart')
  await input.fill('山')
  await expect(button(page, 'Lake 0.png')).toBeVisible()
  await input.fill('山水')
  await input.dispatchEvent('compositionend')
  await expect.poll(() => queries.length).toBe(1)
  expect(queries[0].get('q')).toBe('山水')
  await button(page, 'Filters').click()
  const dialog = page.getByRole('dialog', { name: 'Filter images' })
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
  expect(
    await dialog
      .getByRole('radio')
      .evaluateAll(options => options.every(el => el.scrollWidth === el.clientWidth)),
  ).toBe(true)
  await dialog.getByLabel('Author').fill('draft')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await button(page, 'Filters').click()
  await expect(dialog.getByLabel('Author')).toHaveValue('')
  await dialog.getByLabel('Source host').fill('x.com')
  await dialog.getByRole('combobox', { name: 'Tags' }).click()
  for (const name of ['Night', 'Plants']) await page.getByRole('option', { name }).click()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('Match all selected tags')).toBeVisible()
  expect(queries).toHaveLength(1)
  await button(page, 'Apply filters').click()
  await expect.poll(() => queries.at(-1)?.get('tags')).toBe('a,b')
  await button(page, 'Filters · 3').click()
  await button(page, 'Reset').click()
  await expect(dialog.getByLabel('Source host')).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(queries).toHaveLength(2)
  await button(page, 'Remove Night').click()
  await expect.poll(() => queries.at(-1)?.get('tags')).toBe('b')
  for (const [name, sort] of [
    ['Oldest first', 'oldest'],
    ['Filename A–Z', 'name_asc'],
    ['Filename Z–A', 'name_desc'],
    ['Largest first', 'size_desc'],
    ['Smallest first', 'size_asc'],
    ['Newest captured', 'taken_desc'],
    ['Oldest captured', 'taken_asc'],
    ['Newest first', ''],
  ]) {
    await page.getByRole('button', { name: /Sort by/ }).click()
    await page.getByRole('menuitemradio', { name }).click()
    await expect
      .poll(() => Object.fromEntries(queries.at(-1)!))
      .toEqual({
        limit: '48',
        folder: 'root',
        q: '山水',
        host: 'x.com',
        tags: 'b',
        ...(sort ? { sort } : {}),
      })
  }
  await button(page, 'Clear filters').click()
  await expect
    .poll(() => Object.fromEntries(queries.at(-1)!))
    .toEqual({ limit: '48', include_stats: 'true', folder: 'root', q: '山水' })
  await expect(input).toHaveValue('山水')
})

test.describe('mobile gallery controls', () => {
  test.use({
    hasTouch: true,
    viewport: { width: 390, height: 760 },
    locale: 'zh-CN',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  })
  test('the navigation and filter drawers remain usable with touch', async ({ page }) => {
    await setup(page)
    const drawer = page.getByRole('dialog')
    await button(page, '导航').tap()
    await expect(drawer.getByRole('meter', { name: '存储空间' })).toBeVisible()
    await drawer.getByRole('link', { name: '根目录' }).tap()
    await expect(drawer).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '根目录' })).toBeVisible()
    await button(page, '筛选').tap()
    await expect(drawer).toBeVisible()
    await drawer.getByRole('radio', { name: '竖图' }).tap()
    await drawer.getByRole('combobox', { name: '格式' }).tap()
    await page.getByRole('option', { name: 'WebP' }).tap()
    await expect(drawer.getByRole('button', { name: '应用筛选' })).toBeInViewport()
    expect(await drawer.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
    await button(page, '应用筛选').tap()
    await expect(drawer).toHaveCount(0)
    await expect(button(page, '筛选 · 2')).toBeVisible()
    await button(page, '另有 1 项筛选').tap()
    await button(page, '移除WEBP').tap()
    await expect(button(page, '筛选 · 1')).toBeVisible()
    await button(page, '选择').tap()
    await button(page, 'Lake 0.png').tap()
    await button(page, '批量操作').tap()
    await expect(page.getByRole('menuitem', { name: '移动' })).toBeVisible()
    await page.keyboard.press('Escape')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  })
})

test('page and tag failures retry independently and an empty query can clear both conditions', async ({
  page,
}) => {
  await setup(page, 3, false, { manual: true })
  const cursors: (string | null)[] = []
  let tags = 0
  await page.route('**/api/v1/gallery/tags', r => (++tags === 1 ? r.fulfill({ status: 503 }) : r.fallback()))
  await page.route('**/api/v1/gallery/images**', r => {
    const url = new URL(r.request().url())
    if (!url.pathname.endsWith('/images')) return r.fallback()
    cursors.push(url.searchParams.get('cursor'))
    if ([1, 3].includes(cursors.length)) return r.fulfill({ status: 503 })
    if (url.searchParams.has('author')) return r.fulfill({ json: { images: [], next_cursor: null } })
    return r.fallback()
  })
  await page.reload()
  const main = page.getByRole('main')
  await expect(main.getByText('Could not load images.')).toBeVisible()
  await expect(main.getByText('Your gallery is empty')).toHaveCount(0)
  await button(page, 'Retry').click()
  await expect(main.locator('header')).toContainText('3 images · ')
  await button(page, 'Load more').click()
  await expect(main.getByText('Could not load more items')).toBeVisible()
  await expect(button(page, 'Lake 1.png')).toBeVisible()
  await button(page, 'Retry').click()
  await expect(page.locator('button[data-photo]')).toHaveCount(3)
  expect(cursors).toEqual([null, null, '2', '2'])
  await button(page, 'Filters').click()
  const panel = page.getByRole('dialog', { name: 'Filter images' })
  await panel.getByRole('button', { name: 'Retry' }).click()
  await expect(panel.getByText('Could not load tags.')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('button[data-photo]')).toHaveCount(3)
  expect(cursors).toHaveLength(4)
  expect(tags).toBe(2)
  await page.getByRole('searchbox').fill('river')
  await expect(button(page, 'Load more')).toBeVisible()
  await button(page, 'Filters').click()
  await panel.getByLabel('Author').fill('Cloud')
  await button(page, 'Apply filters').click()
  await expect(main.getByText('No matching images')).toBeVisible()
  await expect(main.getByRole('button', { name: 'Upload images' })).toHaveCount(1)
  await button(page, 'Clear search and filters').click()
  await expect(page.getByRole('searchbox')).toHaveValue('')
  await expect(button(page, 'Filters')).toBeVisible()
  await expect(button(page, 'Lake 0.png')).toBeVisible()
})

test('photo grid, persistent list geometry and device settings preserve a visible resource without a query', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 740 })
  let queries = 0
  page.on('request', r => {
    if (new URL(r.url()).pathname.endsWith('/gallery/images')) queries++
  })
  const { access } = await setup(page, 60, true)
  const region = page.getByRole('region', { name: 'Private gallery' })
  const height = () => page.locator('[data-results]').evaluate(el => el.getBoundingClientRect().height)
  const normal = await height()
  await button(page, 'Thumbnail size').click()
  await expect(button(page, 'Reset size')).toBeDisabled()
  await page.getByRole('radio', { name: 'Small' }).click()
  await expect.poll(height).toBeLessThan(normal)
  await button(page, 'Reset size').click()
  await expect.poll(height).toEqual(normal)
  await page.getByRole('radio', { name: 'Medium' }).press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Large' })).toBeChecked()
  await expect.poll(height).toBeGreaterThan(normal)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Thumbnail size')).toBeFocused()
  await region.evaluate(el=>el.scrollTop=el.scrollHeight/2)
  await button(page, 'Lake 32.png').evaluate(el => el.scrollIntoView({ block: 'center' }))
  const visible = async () =>
    page
      .locator('[data-photo]')
      .evaluateAll(rows => rows.find(r => r.getBoundingClientRect().bottom > 180)?.getAttribute('data-photo'))
  const first = await visible()
  expect(Number(first)).toBeGreaterThan(0)
  await button(page, 'List view').click()
  await expect(page.locator('[data-results]')).toHaveAttribute('data-loaded','60')
  expect(await page.locator('[data-results] li').count()).toBeLessThan(60)
  await expect(page.locator('[data-photo="' + first + '"]')).toBeInViewport()
  await expect(button(page, 'Thumbnail size')).toHaveCount(0)
  await expect(page.locator('[data-results] [role=checkbox]')).toHaveCount(await page.locator('[data-results] li').count())
  for (const width of [1440, 960, 390]) {
    await page.setViewportSize({ width, height: 740 })
    const seen=new Set<string>()
    for (const offset of [0, 510, 1050, 1600, 2100, 2700]) {
      await region.evaluate((el, y) => (el.scrollTop = y), offset)
      await expect(region.locator('[data-photo="'+Math.floor(offset/54)+'"]')).toBeAttached()
      await expect
        .poll(() =>
          region.locator('[data-photo]').evaluateAll(
            rows =>
              rows.filter(el => {
                const r = el.getBoundingClientRect()
                return (
                  r.top >= 176 && r.bottom <= innerHeight && !el.querySelector('[data-image-state=ready]')
                )
              }).length,
          ),
        )
        .toBe(0)
      for(const id of await region.locator('[data-photo]:has(img)').evaluateAll(els=>els.map(el=>el.getAttribute('data-photo')!)))seen.add(id)
      const bad = await page.locator('[data-results] img').evaluateAll(
        nodes =>
          nodes.filter(el => {
            const b = el.getBoundingClientRect(),
              r = el.closest('li')!.getBoundingClientRect()
            return (
              b.width !== 36 ||
              b.height !== 36 ||
              b.y < r.y ||
              b.bottom >= r.bottom ||
              Math.abs(b.top + b.bottom - r.top - r.bottom) > 1 ||
              r.height !== 52 ||
              getComputedStyle(el).objectFit !== 'cover' ||
              getComputedStyle(el).borderRadius !== '4px'
            )
          }).length,
      )
      expect(bad).toBe(0)
    }
    expect(seen.size).toBe(60)
    expect(await region.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
  }
  await page.setViewportSize({ width: 1440, height: 740 })
  await button(page, 'Grid view').click()
  await expect(page.locator('[data-results] li')).toHaveCount(0)
  expect(await region.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  expect(access).toEqual(['0/thumbnail'])
  expect(queries).toBe(1)
  await button(page, 'List view').click()
  await page.reload()
  await expect(button(page, 'List view')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Grid view').click()
  await button(page, 'Thumbnail size').click()
  await expect(page.getByRole('radio', { name: 'Large' })).toBeChecked()
})

test('inspector, range and context targets remain independent across layout changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  const { access } = await setup(page)
  const img = button(page, 'Lake 0.png'),
    other = button(page, 'Lake 1.png')
  const mark = page.getByRole('checkbox', { name: 'Select Lake 0.png' })
  await expect(mark).toHaveCSS('pointer-events', 'none')
  await img.hover()
  await expect(mark).toHaveCSS('opacity', '1')
  await expect(mark.locator(':scope > [aria-hidden]')).toHaveCSS('width', '20px')
  await button(page, 'Show inspector').click()
  const side = page.getByRole('complementary', { name: 'Inspector' })
  await expect(side).toHaveCSS('width', '320px')
  await expect(side).toContainText('Select an image')
  await img.click()
  await expect(side).toContainText('Lake 0.png')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Select Lake 0.png' })).not.toBeChecked()
  await page.getByRole('separator', { name: 'Resize inspector' }).press('End')
  await expect(side).toHaveCSS('width', '480px')
  expect(access).toEqual(['0/thumbnail'])
  await img.dblclick()
  const viewer = page.locator('[data-viewer]')
  await expect(viewer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(img).toBeFocused()
  await img.hover()
  await mark.click()
  await expect(loaded(page)).toHaveAttribute('aria-checked', 'mixed')
  await expect(mark.locator(':scope > [aria-hidden]')).toHaveCSS('border-top-width', '2px')
  await expect.poll(() => img.evaluate(el => getComputedStyle(el, '::after').opacity)).toBe('0.14')
  await other.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'View image' }).click()
  await expect(viewer).toHaveAccessibleName('Lake 1.png')
  await button(page, 'Close preview').click()
  await expect(mark).toBeChecked()
  await other.click()
  await expect(side).toContainText('2 selected')
  await expect(side).toContainText('304')
  await button(page, 'Batch actions').click()
  await page.getByRole('menuitem', { name: 'View', exact: true }).press('ArrowRight')
  await page.getByRole('menuitemradio', { name: 'List view' }).click()
  await expect(page.locator('[data-results] li[data-selected]')).toHaveCount(2)
  await loaded(page).click()
  await expect(side).toContainText('3 selected')
  await expect(loaded(page)).toBeChecked()
  await loaded(page).click()
  await expect(side).toContainText('Select an image')
  await expect(loaded(page)).not.toBeChecked()
  await loaded(page).press('Escape')
  await expect(button(page, 'Select')).toBeFocused()
  await expect(side).toContainText('Lake 0.png')
  await page.setViewportSize({ width: 960, height: 600 })
  await expect(side).toHaveCount(0)
  await button(page, 'Show inspector').click()
  await expect(page.getByRole('dialog', { name: 'Inspector' })).toContainText('Lake 0.png')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Show inspector')).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 820 })
  await expect(side).toHaveCSS('width', '480px')
  await button(page, 'Close inspector').click()
  await other.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Show details' }).press('Enter')
  await expect(side).toContainText('Lake 1.png')
})

test('viewer respects native pixels, pan bounds, nested Escape, zoom reset and cursor boundaries', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 560 })
  const { access } = await setup(page, 3, true)
  await button(page, 'Lake 0.png').click()
  const viewer = page.locator('[data-viewer]'),
    stage = viewer.locator('[data-stage]'),
    photo = stage.locator('img')
  await expect(button(page, 'Previous image')).toBeDisabled()
  await expect(photo).toBeVisible()
  expect(access).toEqual(['0/thumbnail', '0/preview'])
  await button(page, 'Original size').click()
  await expect.poll(() => access).toContain('0/original')
  await expect(photo).toHaveCSS('width', '2560px')
  await expect(viewer.locator('output')).toHaveText('100%')
  const box = (await stage.boundingBox())!
  const x = box.x + box.width / 2 + 60,
    y = box.y + box.height / 2
  const before = (await photo.boundingBox())!
  await page.mouse.move(x, y)
  await page.mouse.wheel(0, -140)
  await expect.poll(async () => (await photo.boundingBox())!.width).toBeGreaterThan(before.width)
  const after = (await photo.boundingBox())!
  expect((x - after.x) / after.width).toBeCloseTo((x - before.x) / before.width, 3)
  await page.mouse.down()
  await page.mouse.move(x - 140, y - 75, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => (await photo.boundingBox())!.x).toBeCloseTo(after.x - 140, 0)
  await button(page, 'Fit image').click()
  await expect.poll(async () => (await photo.boundingBox())!.width).toBeLessThanOrEqual(box.width)
  await button(page, 'Edit details').click()
  await page.getByLabel('Source URL', { exact: true }).fill('javascript:invalid')
  await button(page, 'Save').click()
  await expect(page.getByLabel('Source URL', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  await page.keyboard.press('Escape')
  await expect(viewer).toBeVisible()
  await button(page, 'Next image').click()
  await expect(viewer.locator('output')).toHaveText('100%')
  await button(page, 'Next image').click()
  await expect(viewer).toHaveAccessibleName('Lake 2.png')
  await expect(button(page, 'Next image')).toBeDisabled()
  expect(access.filter(x => x.includes('original'))).toEqual(['0/original'])
  await page.keyboard.press('Escape')
  await expect(button(page, 'Lake 0.png')).toBeFocused()
})

test('a context edit keeps the draft on rejection, and a single delete leaves the other selected image alone', async ({
  page,
}) => {
  await setup(page)
  const img = button(page, 'Lake 1.png')
  await button(page, 'Lake 0.png').click({ modifiers: ['Control'] })
  await img.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Edit details' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit details' })
  await expect(edit).toContainText('Lake 1.png')
  let calls = 0
  await page.route('**/gallery/images/1', r => {
    if (r.request().method() === 'PATCH' && !calls++)
      return r.fulfill({ status: 400, json: { error: { message: 'invalid_source' } } })
    return r.fallback()
  })
  await edit.getByLabel('Source URL').fill('https://site.example/test')
  await edit.getByLabel('Author').fill('朝焼け · 雪狼')
  await button(page, 'Save').click()
  await expect(edit.getByLabel('Source URL')).toHaveAttribute('aria-invalid', 'true')
  await expect(edit.getByLabel('Author')).toHaveValue('朝焼け · 雪狼')
  await button(page, 'Save').click()
  await expect(edit).toHaveCount(0)
  expect(calls).toBe(2)
  await img.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Show details' }).click()
  await expect(page.getByRole('dialog', { name: 'Inspector' })).toContainText('朝焼け · 雪狼')
  await page.keyboard.press('Escape')
  await img.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Delete' }).press('Enter')
  await expect(page.getByText(/Moved to trash/)).toBeVisible()
  await expect(img).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Select Lake 0.png' })).toBeChecked()
  await expect(page.getByText('1 selected')).toBeVisible()
})

test('device fallbacks, failed thumbnails and tag counts never need an original', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('gofurry.workspace.gallery.view', 'unknown')
    localStorage.setItem('gofurry.workspace.gallery.thumbnailSize', 'huge')
  })
  const { access } = await setup(page)
  await expect(button(page, 'Grid view')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Thumbnail size').click()
  await expect(page.getByRole('radio', { name: 'Medium' })).toBeChecked()
  await page.keyboard.press('Escape')
  let broken = true
  await page.route(edge + '1/thumbnail**', r => (broken ? r.fulfill({ status: 410 }) : r.fallback()))
  await page.route('**/gallery/tags', r =>
    r.fulfill({
      json: { tags: Array.from({ length: 1000 }, (_, id) => ({ id: String(id), name: 'Tag ' + id })) },
    }),
  )
  await page.reload()
  const item = button(page, 'Lake 1.png')
  await expect(item.locator('[data-image-state=failed]')).toBeVisible()
  expect(access.filter(k => k === '1/thumbnail')).toHaveLength(1)
  broken = false
  await item.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Retry' }).click()
  await expect(item.locator('[data-image-state=ready]')).toBeVisible()
  expect(access.filter(k => k === '1/thumbnail')).toHaveLength(2)
  expect(access.every(k => k.endsWith('thumbnail'))).toBe(true)
  await button(page, 'More actions').click()
  await page.getByRole('menuitem', { name: 'Manage tags' }).click()
  await expect(button(page, 'Create tag')).toBeDisabled()
  await expect(page.getByText('You can have up to 1,000 tags.')).toBeVisible()
  const query = page.getByRole('dialog').getByRole('searchbox')
  await query.fill('missing')
  await expect(page.getByText('No matching tags')).toBeVisible()
  await query.fill('Tag 999')
  await button(page, 'Rename · Tag 999').click()
  await page.getByLabel('Tag name').fill('Tag 99')
  await button(page, 'Save').click()
  await expect(page.getByText('This tag already exists.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(query).toHaveValue('Tag 999')
})

test.describe('touch gallery resources', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 760 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  })
  test('list touch actions, nested viewer details, pinch and swipe on mobile and landscape', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const read = Storage.prototype.getItem,
        save = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('gofurry.workspace.gallery.')) throw new DOMException('Blocked', 'SecurityError')
        save.call(this, key, value)
      }
      Storage.prototype.getItem = function (key) {
        if (key.startsWith('gofurry.workspace.gallery.')) throw new DOMException('Blocked', 'SecurityError')
        return read.call(this, key)
      }
    })
    const { access } = await setup(page, 3, true)
    await button(page, 'More actions').tap()
    await page.getByRole('menuitem', { name: 'View', exact: true }).tap()
    await page.getByRole('menuitemradio', { name: 'List view' }).tap()
    await button(page, 'Image actions · Lake 0.png').tap()
    await page.getByRole('menuitem', { name: 'Show details' }).tap()
    const inspector = page.getByRole('dialog', { name: 'Inspector' })
    await expect(inspector).toContainText('2560 × 1280')
    await inspector.getByRole('button', { name: 'Close' }).tap()
    await button(page, 'Lake 0.png').tap()
    const viewer = page.locator('[data-viewer]')
    const client = await page.context().newCDPSession(page)
    async function gesture(start: number[], end: number[]) {
      const stage = (await viewer.locator('[data-stage]').boundingBox())!
      for (let n = 0; n <= 6; n++) {
        await client.send('Input.dispatchTouchEvent', {
          type: n ? 'touchMove' : 'touchStart',
          touchPoints: start.map((x, id) => ({
            x: x + ((end[id] - x) * n) / 6,
            y: stage.y + stage.height / 2,
            id,
          })),
        })
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    const width = () => viewer.locator('[data-stage] img').evaluate(el => el.getBoundingClientRect().width)
    const initial = await width()
    await gesture([145, 245], [75, 315])
    await expect.poll(width).toBeGreaterThan(initial * 1.5)
    await button(page, 'Fit image').tap()
    await gesture([290], [85])
    await expect(viewer).toHaveAccessibleName('Lake 1.png')
    await expect(viewer.getByRole('img', { name: 'Lake 1.png' })).toBeVisible()
    await expect(viewer.locator('[data-image-state]')).toHaveAttribute('data-image-state', 'ready')
    await button(page, 'Image details').tap()
    const details = page.getByRole('dialog', { name: 'Image details' })
    await details.getByRole('button', { name: 'Edit details' }).tap()
    await expect(page.getByLabel('Author')).toBeEditable()
    await page.keyboard.press('Escape')
    await expect(details).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(viewer).toBeVisible()
    await page.setViewportSize({ width: 812, height: 375 })
    await expect(button(page, 'Close preview')).toBeInViewport()
    await expect(button(page, 'Fit image')).toBeInViewport()
    expect(await viewer.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
    await button(page, 'Close preview').tap()
    await expect(button(page, 'Lake 1.png')).toBeInViewport()
    expect(access.filter(k => k.endsWith('original'))).toEqual([])
  })
})

test('late cursor completion cannot reopen the viewer after closing at the page boundary', async ({
  page,
}) => {
  await setup(page, 3, false, { manual: true })
  let release!: () => void
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  await page.route('**/gallery/images?cursor=*', async r => {
    await gate
    await r.fallback()
  })
  await button(page, 'Lake 1.png').click()
  const request = page.waitForRequest(r => new URL(r.url()).searchParams.has('cursor'))
  await button(page, 'Next image').click()
  await request
  await button(page, 'Close preview').click()
  release()
  await expect(button(page, 'Lake 2.png')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, 'Lake 1.png')).toBeFocused()
})

test('twenty assigned tags cannot silently overflow or replace the rest of the metadata', async ({
  page,
}) => {
  await setup(page)
  const tags = Array.from({ length: 21 }, (_, i) => ({ id: 't' + i, name: 'Tag ' + i }))
  await page.route('**/gallery/tags', r => r.fulfill({ json: { tags } }))
  await page.reload()
  await button(page, 'Lake 0.png').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Edit tags' }).click()
  const field = page.getByRole('combobox', { name: 'Tags' })
  await field.click()
  for (let n = 0; n < 20; n++) await page.getByRole('option', { name: 'Tag ' + n, exact: true }).click()
  await expect(page.getByRole('option', { name: 'Tag 20', exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toContainText('20 / 20')
  const writing = page.waitForRequest(r => r.method() === 'PATCH')
  await button(page, 'Save').click()
  const patch = (await writing).postDataJSON()
  expect(Object.keys(patch).sort()).toEqual(['expected_updated_at', 'tag_ids'])
  expect(patch.tag_ids).toEqual(tags.slice(0, 20).map(t => t.id))
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('image drops use the whole tree row and breadcrumb without new image reads or a viewer', async ({
  page,
}) => {
  const writes: unknown[] = []
  page.on('request', r => {
    if (r.method() === 'PATCH' && r.url().includes('/gallery/images/'))
      writes.push(r.postDataJSON().folder_id)
  })
  const { reads, access } = await setup(page)
  const image = button(page, 'Lake 0.png')
  await expect(image.locator('img')).toBeVisible()
  const row = page.locator('[data-tree-id="album"]')
  const target = (await row.boundingBox())!
  await image.hover()
  await page.mouse.down()
  const n = reads.length
  for (const offset of [4, 16, 28]) {
    await page.mouse.move(112, target.y + offset)
    await expect(row).toHaveAttribute('data-drop', 'valid')
    await expect(page.locator('[data-insert]')).toHaveCount(0)
    await expect
      .poll(() => page.locator('[data-drag-preview]').evaluate(el => el.getBoundingClientRect().x))
      .toBe(128)
  }
  expect(reads).toHaveLength(n)
  await page.mouse.up()
  await expect.poll(() => writes).toEqual(['album'])
  await row.getByRole('link').click()
  await expect(image).toBeVisible()
  await image.dragTo(page.locator('a[data-breadcrumb-id="root"]'))
  await expect.poll(() => writes).toEqual(['album', null])
  await expect(image).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(access.every(path => path.endsWith('/thumbnail'))).toBe(true)
})

test('paged results keep real totals across jumps, history, selection and page size changes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 686 })
  const { queries } = await setup(page, 121, false, {
    size: 24,
    url: '/workspace/gallery/?folder=root&from=bookmark&page=3',
  })
  const main = page.getByRole('main')
  const first = () => page.locator('[data-photo="48"]')
  await expect(first()).toBeVisible()
  expect(queries).toHaveLength(1)
  expect(Object.fromEntries(queries[0])).toEqual({
    folder: 'root',
    limit: '24',
    page: '3',
    include_stats: 'true',
  })
  await expect(main.locator('header')).toContainText('121 images')
  await expect(main.getByText('49–72 of 121 items')).toBeVisible()
  await button(page, 'Select').click()
  await page.getByRole('checkbox', { name: 'Select this page' }).click()
  await expect(page.getByText('24 selected')).toBeVisible()
  await button(page, 'Next page').click()
  await expect(button(page, 'Lake 72.png')).toBeVisible()
  await expect(button(page, 'Select')).toBeVisible()
  await page.goBack()
  await expect(first()).toBeVisible()
  await page.goForward()
  await expect(button(page, 'Lake 72.png')).toBeVisible()
  await button(page, 'Previous page').click()
  await expect(first()).toBeVisible()
  const jump = page.getByRole('textbox', { name: 'Go to page' })
  await jump.fill('99')
  await expect(button(page, 'Go')).toBeDisabled()
  await jump.fill('6')
  await jump.press('Enter')
  await expect(button(page, 'Lake 120.png')).toBeVisible()
  await expect(button(page, 'Next page')).toBeDisabled()
  await expect(page).toHaveURL(/folder=root&from=bookmark&page=6$/)
  await expect(page.locator('[data-photo]')).toHaveCount(1)
  await button(page, 'List view').click()
  await expect(page.locator('[data-results] li')).toHaveCount(1)
  expect(queries.filter(q => q.has('include_stats'))).toHaveLength(1)
  await page.reload()
  await expect(button(page, 'Lake 120.png')).toBeVisible()
  const size = page.getByRole('combobox', { name: 'Items per page' })
  for (const [n, p] of [
    [48, 3],
    [96, 2],
  ]) {
    await size.click()
    await page.getByRole('option', { name: n + ' per page' }).click()
    await expect.poll(() => queries.at(-1)?.get('limit')).toBe(String(n))
    await expect(page).toHaveURL(new RegExp('page=' + p + '$'))
    await expect(button(page, 'Lake 120.png')).toBeVisible()
    expect(queries.at(-1)?.has('include_stats')).toBe(false)
  }
  await page.getByRole('searchbox').fill('Lake')
  await expect(page).toHaveURL(/folder=root&from=bookmark$/)
  await expect(button(page, 'Lake 0.png')).toBeVisible()
  expect(queries.at(-1)?.get('include_stats')).toBe('true')
  expect(queries.every(q => !q.has('cursor'))).toBe(true)
})

test('page viewer steps both ways without remounting and deleting the last image corrects the URL', async ({
  page,
}) => {
  await setup(page, 49, false, { size: 24, url: '/workspace/gallery/?page=999' })
  await expect(page).toHaveURL(/page=3$/)
  await button(page, 'Lake 48.png').click()
  const viewer = page.locator('[data-viewer]')
  await viewer.evaluate(el => el.setAttribute('data-instance', 'kept'))
  await expect(button(page, 'Next image')).toBeDisabled()
  await page.keyboard.press('ArrowLeft')
  await expect(viewer).toHaveAccessibleName('Lake 47.png')
  await expect(viewer).toHaveAttribute('data-instance', 'kept')
  await expect(page).toHaveURL(/page=2$/)
  await page.route('**/gallery/images?*', r => r.fulfill({ status: 503 }), { times: 1 })
  await button(page, 'Next image').click()
  await expect(viewer.getByText('Could not load images.')).toBeVisible()
  await viewer.getByRole('button', { name: 'Retry' }).click()
  await expect(viewer).toHaveAccessibleName('Lake 48.png')
  await page.keyboard.press('ArrowLeft')
  await expect(viewer).toHaveAccessibleName('Lake 47.png')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Lake 47.png')).toBeFocused()
  await expect(button(page, 'Lake 47.png')).toBeInViewport()
  await button(page, 'Next page').click()
  await button(page, 'Lake 48.png').click()
  await command(page, 'Delete')
  await expect(page.getByText(/Moved to trash/)).toBeVisible()
  await expect(page).toHaveURL(/page=2$/)
  await expect(button(page, 'Lake 47.png')).toBeVisible()
  await expect(page.locator('main header')).toContainText('48 images')
})

test('automatic cursor append is local, recoverable and never adds to an existing selection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 600 })
  const { queries, access } = await setup(page, 115, false, {})
  const viewport = page.getByRole('region', { name: 'Private gallery' })
  await expect(page.locator('[data-results]')).toHaveAttribute('data-loaded', '48')
  await button(page, 'Select').click()
  await loaded(page).click()
  let attempt = 0
  await page.route('**/gallery/images?*', r => {
    if (new URL(r.request().url()).searchParams.get('cursor') === '48' && ++attempt === 1)
      return r.fulfill({ status: 503 })
    return r.fallback()
  })
  const bottom = () =>
    viewport.evaluate(el => {
      el.scrollTop = el.scrollHeight
    })
  await bottom()
  await expect(page.getByText('Could not load more items')).toBeVisible()
  await bottom()
  await button(page, 'Retry').click()
  await expect(page.locator('[data-results]')).toHaveAttribute('data-loaded', '96')
  expect(attempt).toBe(2)
  await expect(page.getByText('48 selected')).toBeVisible()
  expect(await viewport.evaluate(el => el.scrollTop)).toBeGreaterThan(1000)
  await bottom()
  await expect(page.locator('[data-results]')).toHaveAttribute('data-loaded', '115')
  await expect(page.locator('[data-load-edge]')).toHaveCount(0)
  expect(queries.map(q => q.get('cursor'))).toEqual([null, '48', '96'])
  expect(queries.every(q => q.get('limit') === '48' && !q.has('page'))).toBe(true)
  expect(queries.filter(q => q.has('include_stats'))).toHaveLength(1)
  expect(access.every(s => s.endsWith('/thumbnail'))).toBe(true)
  await page.getByRole('button', { name: 'Exit selection' }).click()
  await expect(page.locator('main header')).toContainText('115 images')
})

test('a settings round trip keeps the gallery scope and maps the visible image into pagination', async ({
  page,
}) => {
  const { queries } = await setup(page, 168, false, { url: '/workspace/gallery/?folder=root' })
  const input = page.getByRole('searchbox')
  await input.fill('Lake')
  await expect.poll(() => queries.at(-1)?.get('q')).toBe('Lake')
  await expect(button(page, 'Lake 0.png')).toBeVisible()
  const view = page.getByRole('region', { name: 'Private gallery' })
  await view.evaluate(el => {
    el.scrollTop = el.scrollHeight
  })
  await expect(page.locator('[data-results]')).toHaveAttribute('data-loaded','96')
  await view.evaluate(el=>el.scrollTop=el.scrollHeight*.72)
  await button(page, 'Lake 70.png').scrollIntoViewIfNeeded()
  await button(page, 'User menu').click()
  await page.getByRole('menuitem', { name: 'Workspace settings' }).click()
  await page.getByRole('link', { name: 'Private gallery' }).click()
  await page.getByRole('radio', { name: 'Pagination' }).click()
  await page.goBack()
  await page.goBack()
  await expect(input).toHaveValue('Lake')
  await expect(button(page, 'Lake 70.png')).toBeVisible()
  expect(queries.at(-1)?.get('page')).toBe('2')
  expect(queries.at(-1)?.get('folder')).toBe('root')
  expect(queries.at(-1)?.has('include_stats')).toBe(false)
})

test('directory properties aggregate direct counts on demand and a structural move reuses the groups', async ({
  page,
}) => {
  await setup(page, 1, false, {})
  const tree = [
    { id: 'album', parent_id: null, name: 'Alpine' },
    { id: 'child', parent_id: 'album', name: 'Snow' },
    { id: 'deep', parent_id: 'child', name: 'Winter' },
  ]
  const calls: string[] = []
  await page.route('**/gallery/folders**', r => {
    const req = r.request(),
      url = new URL(req.url())
    if (req.method() === 'PATCH') {
      tree[1].parent_id = null
      return r.fulfill({ json: tree[1] })
    }
    calls.push(url.search)
    return r.fulfill({
      json: {
        folders: tree,
        ...(url.search
          ? {}
          : {
              usage: [
                { folder_id: null, total_count: 1, total_bytes: 10 },
                { folder_id: 'album', total_count: 2, total_bytes: 20 },
                { folder_id: 'child', total_count: 4, total_bytes: 40 },
                { folder_id: 'deep', total_count: 5, total_bytes: 50 },
              ],
            }),
      },
    })
  })
  await page.reload()
  const side = page.getByRole('complementary')
  await expect(side.getByRole('link', { name: 'All images' })).toHaveAccessibleDescription('12')
  const parent = side.getByRole('treeitem', { name: 'Alpine', exact: true })
  await expect(parent).toHaveAccessibleDescription('2')
  await parent.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Properties' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('2 images · 20 byte')
  await expect(dialog).toContainText('11 images · 110 byte')
  await page.keyboard.press('Escape')
  await parent.locator('[data-disclosure]').click()
  await side.getByRole('link', { name: 'Snow' }).dragTo(side.getByRole('link', { name: 'Root', exact: true }))
  await expect.poll(() => calls).toEqual(['', '?structure_only=true'])
  await parent.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Properties' }).click()
  await expect(dialog).toContainText('2 images')
  await expect(dialog.getByText('Including subfolders')).toHaveCount(0)
})

test('narrow numbered pages keep the header, jump and size controls within the gallery', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gofurry.workspace.locale', 'zh'))
  const { queries } = await setup(page, 241, false, {
    size: 24,
    url: '/workspace/gallery/?folder=root&page=-2',
  })
  await expect(page).toHaveURL('/workspace/gallery/?folder=root')
  const heading = page.locator('main h1')
  await expect(heading).toHaveText('根目录')
  const header = page.locator('main header')
  const jump = page.getByRole('textbox', { name: '跳到指定页' })
  for (const width of [1920, 1440, 1280, 960, 841, 840, 390, 320, 812]) {
    await page.setViewportSize({ width, height: width === 812 ? 375 : 680 })
    await expect(page.getByRole('complementary')).toHaveCount(width > 840 ? 1 : 0)
    await expect(header).toContainText('241 张')
    await expect(heading).toBeVisible()
    await expect(header.getByRole('button', { name: '上传图片' })).toBeVisible()
    await jump.scrollIntoViewIfNeeded()
    await expect(jump).toBeInViewport()
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            [document.documentElement, ...document.querySelectorAll('main [role=region], main header')].every(
              el => el.scrollWidth <= el.clientWidth,
            ) && document.documentElement.scrollHeight === innerHeight,
        ),
      )
      .toBe(true)
  }
  expect(queries).toHaveLength(1)
  await jump.fill('11')
  await jump.press('Enter')
  await expect(page.locator('[data-photo="240"]')).toBeVisible()
  await expect(page).toHaveURL(/folder=root&page=11$/)
  await page.getByRole('combobox', { name: '每页数量' }).click()
  await page.getByRole('option', { name: '每页 48 项' }).click()
  await expect(page).toHaveURL(/folder=root&page=6$/)
})

test('cursor work is cancelled on a new scope and a late response cannot replace the new totals', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 610 })
  const { queries } = await setup(page, 117, false, {})
  let release!: () => void
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  let calls = 0
  await page.route('**/gallery/images?*', async r => {
    const q = new URL(r.request().url()).searchParams
    if (q.has('cursor')) {
      calls++
      await held
      return r.fallback()
    }
    if (q.has('q'))
      return r.fulfill({ json: { images: [], next_cursor: null, total_count: 0, total_bytes: 0 } })
    return r.fallback()
  })
  const region = page.getByRole('region', { name: 'Private gallery' })
  const cancelled = page.waitForEvent('requestfailed', req => req.url().includes('cursor=48'))
  await region.evaluate(el => {
    el.scrollTop = el.scrollHeight
  })
  await expect.poll(() => calls).toBe(1)
  await page.setViewportSize({ width: 960, height: 500 })
  await page.getByRole('searchbox').fill('Not present')
  await cancelled
  release()
  await expect(page.locator('main header')).toContainText('0 images')
  await expect(page.locator('[data-photo]')).toHaveCount(0)
  expect(calls).toBe(1)
  await page.getByRole('searchbox').clear()
  await expect(page.locator('main header')).toContainText('117 images')
  await expect(page.locator('[data-results]')).toHaveAttribute('data-loaded', '48')
  expect(queries.at(-1)?.get('include_stats')).toBe('true')
})

test('continuous list releases distant thumbnails and renews expired access on return', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gofurry.workspace.gallery.view', 'list'))
  await page.setViewportSize({ width: 960, height: 650 })
  const { queries, reads, access } = await setup(page, 144, false, {})
  const item = (n: number) => page.locator('[data-results] li:has([data-photo="' + n + '"])')
  const first = item(0)
  await expect(first.locator('img')).toBeVisible()
  for (let i = 10; i <= 140; i += 10) {
    const row = item(i)
    await page.locator('[data-results]').evaluate((el,n)=>el.closest('[role=region]')!.scrollTop=n*54,i)
    await row.scrollIntoViewIfNeeded()
    await expect(row.locator('[data-image-state=ready]')).toBeVisible()
  }
  await expect(first.locator('img')).toHaveCount(0)
  expect(queries.map(q => q.get('cursor'))).toEqual([null, '48', '96'])
  await page.clock.setFixedTime(new Date(Date.now() + 600000))
  await page.locator('[data-results]').evaluate(el=>el.closest('[role=region]')!.scrollTop=0)
  await first.scrollIntoViewIfNeeded()
  await expect(first.locator('[data-image-state=ready]')).toBeVisible()
  expect(access.filter(key => key === '0/thumbnail')).toHaveLength(2)
  expect(reads.every(key => key.endsWith('/thumbnail'))).toBe(true)
  expect(queries).toHaveLength(3)
})

test('protection follows the image through its menu, filter, inspector and bulk toolbar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 760 })
  await setup(page, 2)
  const lake = button(page, 'Lake 0.png')
  await lake.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Protect', exact: true }).click()
  await expect(page.getByText('Protected 1 image', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Protected', exact: true })).toHaveCount(1)
  await expect(page.getByRole('img', { name: 'In an active share' })).toHaveCount(1)
  await lake.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).press('Enter')
  await expect(page.getByRole('alertdialog')).toContainText('Includes protected images')
  await page.keyboard.press('Escape')
  await page.goto('/workspace/gallery/?protected=true')
  await expect(page.locator('button[data-photo]')).toHaveCount(1)
  await lake.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Show details' }).click()
  await button(page, 'Remove protection').click()
  await expect(page.locator('button[data-photo]')).toHaveCount(0)
  await page.goto('/workspace/gallery/')
  await expect(page.locator('button[data-photo]')).toHaveCount(2)
  await button(page, 'Select').click()
  await loaded(page).click()
  await button(page, 'Batch actions').click()
  await page.getByRole('menuitem', { name: 'Protect', exact: true }).press('Enter')
  await expect(page.getByText('Protected 2 images', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Protected', exact: true })).toHaveCount(2)
})

test('private motion plays a single original on request and restores the cover', async ({ page }) => {
  const { access } = await setup(page, 2, false, { motion: true })
  const grid = page.locator('[data-results]')
  const trigger = grid.getByRole('button', { name: 'Play animation' })
  const pause = grid.getByRole('button', { name: 'Pause animation' })
  await expect(trigger).toHaveCount(2)
  expect(access.some(x => x.includes('original'))).toBe(false)
  const tile = page.locator('[data-photo="0"]')
  const cover = (await tile.boundingBox())!
  const circle = (await trigger.first().boundingBox())!
  expect(circle.width).toEqual(circle.height)
  expect(Math.abs(cover.x + cover.width / 2 - circle.x - circle.width / 2)).toBeLessThan(1)
  expect(Math.abs(cover.y + cover.height / 2 - circle.y - circle.height / 2)).toBeLessThan(1)
  await expect(grid).not.toContainText('GIF')
  await trigger.first().press('Enter')
  await expect.poll(() => access.filter(x => x.endsWith('original'))).toEqual(['0/original'])
  await trigger.click()
  await expect.poll(() => access.filter(x => x.endsWith('original'))).toEqual(['0/original', '1/original'])
  await expect(page.locator('[data-viewer]')).toHaveCount(0)
  await pause.press('Space')
  await expect(trigger).toHaveCount(2)
  await tile.click({ position: { x: 45, y: 16 } })
  await page.getByRole('dialog').getByRole('button', { name: 'Play animation', exact: true }).click()
  await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src', /0\/original/)
  await button(page, 'Stop animation').click()
  await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src', /0\/preview/)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('private motion ignores quick traversal and stops on selection', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gofurry.workspace.gallery.playback', 'hover'))
  const { access } = await setup(page, 2, false, { motion: true })
  const position = { x: 45, y: 16 }
  await button(page, 'Lake 0.png').hover({ position })
  await button(page, 'Lake 1.png').hover({ position })
  await expect.poll(() => access.filter(x => x.endsWith('original'))).toEqual(['1/original'])
  await button(page, 'Lake 1.png').click({ position, modifiers: ['Control'] })
  await expect(button(page, 'Pause animation')).toHaveCount(0)
  await expect(button(page, 'Play animation')).toHaveCount(0)
  await expect(page.getByText('1 selected')).toBeVisible()
})

test('private original change compares locally before submitting the current content version', async ({
  page,
}) => {
  await setup(page)
  const calls: any[] = []
  await page.route('**/gallery/uploads', r => {
    calls.push(r.request().postDataJSON())
    return r.fulfill({ json: { status: 'unchanged' } })
  })
  await button(page, 'Lake 0.png').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Replace original' }).click()
  const dialog = page.getByRole('dialog', { name: 'Replace original' })
  await dialog
    .locator('input[type=file]')
    .setInputFiles({ name: 'chosen.png', mimeType: 'image/png', buffer: body })
  await expect(dialog.getByText(/Storage change/)).toBeVisible()
  expect(calls).toHaveLength(0)
  await button(page, 'Replace').click()
  await expect(page.getByText('No changes', { exact: true })).toBeVisible()
  expect(calls).toHaveLength(1)
  expect(calls[0]).toMatchObject({
    replace_image_id: '0',
    expected_content_id: 'content-0',
    original_filename: 'chosen.png',
  })
  expect(calls[0]).not.toHaveProperty('folder_id')
})

test('private metadata is opt-in and batch cleaning skips unchanged originals', async ({ page }) => {
  const { access } = await setup(page, 2, false, { photo: true })
  const calls: any[] = []
  await page.route('**/gallery/uploads', r => {
    calls.push(r.request().postDataJSON())
    return r.fulfill({ json: { status: 'unchanged' } })
  })
  await button(page, 'Lake 0.png').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Show details' }).click()
  expect(access.some(x => x.includes('original'))).toBe(false)
  await page.getByText('Photography', { exact: true }).click()
  await expect(page.getByText('Test Model', { exact: true })).toBeVisible()
  await expect(button(page, 'Copy coordinates')).not.toBeVisible()
  await page.getByText('Location', { exact: true }).click()
  await expect(button(page, 'Copy coordinates')).toBeVisible()
  await button(page, 'View all metadata').click()
  const d = page.getByRole('dialog', { name: 'View all metadata' })
  await d.getByPlaceholder('Search metadata').fill('Artist')
  await expect(d.getByText('Secret Artist')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(d.getByPlaceholder('Search metadata')).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(d).toHaveCount(0)
  await button(page, 'Lake 0.png').click({ modifiers: ['Control'] })
  await button(page, 'Lake 1.png').click()
  await button(page, 'Batch actions').click()
  await page.getByRole('menuitem', { name: 'Clean metadata' }).click()
  await expect(page.getByText(/Removed information cannot be recovered/)).toBeVisible()
  await button(page, 'Clean').click()
  await expect(page.getByText('No changes', { exact: true })).toHaveCount(2)
  expect(calls).toHaveLength(1)
  expect(calls[0]).toMatchObject({ replace_image_id: '0', expected_content_id: 'content-0' })
})

test('private original cleanup retries the failed file and evicts the old content link', async ({ page }) => {
  const { access } = await setup(page, 1, false, { photo: true })
  const uploads: any[] = []
  const sent: Buffer[] = []
  let published = false
  await page.route('**/gallery/images**', async r => {
    const url = new URL(r.request().url())
    if (!published) return r.fallback()
    if (url.pathname.endsWith('/access')) {
      expect(url.searchParams.get('content_id')).toBe('new')
      return r.fulfill({
        json: {
          url: edge + 'new/' + url.searchParams.get('variant'),
          expires_at: new Date(Date.now() + 300000),
        },
      })
    }
    return r.fulfill({
      json: {
        images: [
          {
            id: '0',
            content_id: 'new',
            original_filename: 'Lake 0.png',
            folder_id: null,
            protected: false,
            created_at: new Date(),
            updated_at: new Date(),
            tag_ids: [],
            mime: 'image/jpeg',
            width: 32,
            height: 64,
            bytes: sent[0].length,
            thumbnail: { url: edge + 'new/thumbnail', expires_at: new Date(Date.now() + 300000) },
          },
        ],
        total_count: 1,
        total_bytes: sent[0].length,
        next_cursor: null,
      },
    })
  })
  await page.route('**/gallery/uploads**', r => {
    if (r.request().url().endsWith('/complete')) {
      published = true
      return r.fulfill({ json: { status: 'confirmed', content_id: 'new' } })
    }
    uploads.push(r.request().postDataJSON())
    if (uploads.length === 1) return r.fulfill({ status: 503 })
    return r.fulfill({
      json: {
        status: 'pending',
        upload_id: 'candidate',
        upload_url: 'https://edge-dev.gofurry.com/v1/uploads/gallery',
        upload_tokens: { original: 'original', thumbnail: 'thumbnail', preview: 'preview' },
        expires_at: new Date(Date.now() + 900000),
        confirm_before: new Date(Date.now() + 1800000),
      },
    })
  })
  await page.route('**/v1/uploads/gallery', r => {
    const variant = r.request().headers().authorization.split(' ')[1]
    if (variant === 'original') sent.push(r.request().postDataBuffer()!)
    return r.fulfill({ json: { variant, receipt: variant } })
  })
  await button(page, 'Lake 0.png').click()
  await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src', /0\/preview/)
  await page.keyboard.press('Escape')
  await button(page, 'Lake 0.png').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Clean metadata' }).click()
  await page.getByRole('dialog').getByRole('combobox').click()
  await page.getByRole('option', { name: 'Clear all metadata' }).click()
  await button(page, 'Clean').click()
  await page.locator('[data-upload-tasks]').getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('[data-photo="0"] img')).toHaveAttribute('src', /new\/thumbnail/)
  expect(sent).toHaveLength(1)
  expect(sent[0].includes('Secret')).toBe(false)
  expect(access.filter(x => x.endsWith('/original'))).toHaveLength(1)
  expect(uploads).toHaveLength(2)
  expect(uploads[0]).toEqual(uploads[1])
  expect(uploads[1].taken_at).toBeUndefined()
  await button(page, 'Lake 0.png').click()
  await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src', /new\/preview/)
})

test('Shift+Delete requires a bound confirmation and ignores typing, trash undo uses the batch identity', async ({
  page,
}) => {
  await setup(page)
  const actions: string[] = []
  await page.route('**/gallery/images/lifecycle', r => {
    const data = r.request().postDataJSON()
    if (data.preview)
      return r.fulfill({ json: { folders: 0, protected: 0, bytes: 10, image_count: 1, snapshot: 'v1' } })
    actions.push(data.action)
    if (data.action === 'restore') expect(data.trash_id).toBe('batch')
    else expect(data.snapshot).toBe('v1')
    return r.fulfill({ json: { trash_id: 'batch' } })
  })
  await button(page, 'Lake 0.png').press('Shift+Delete')
  await expect(page.getByRole('alertdialog')).toContainText('cannot be undone')
  await button(page, 'Cancel').click()
  await page.getByRole('searchbox').press('Shift+Delete')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await button(page, 'Lake 0.png').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  await button(page, 'Undo').click()
  await expect.poll(() => actions).toEqual(['trash', 'restore'])
})

test('batch ZIP renews expired authorization and resumes an interrupted image without mixing content', async ({
  page,
}) => {
  await setup(page, 2)
  const images = ['0', '1']
  await page.route('**/gallery/images/manifest', r => {
    expect(r.request().postDataJSON().image_ids).toEqual(images)
    return r.fulfill({
      json: {
        count: 2,
        bytes: body.length * 2,
        items: images.map(id => ({
          kind: 'image',
          id,
          content_id: 'version-' + id,
          name: '../Lake.png',
          bytes: body.length,
          path: [],
        })),
      },
    })
  })
  let calls = 0
  await page.route('**/images/*/access?*', r => {
    const url = new URL(r.request().url())
    expect(url.searchParams.get('content_id')).toBe('version-' + url.pathname.split('/')[5])
    return r.fulfill({ json: { url: edge + 'download/' + ++calls } })
  })
  await page.route(edge + 'download/*', r => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' }
    if (calls === 1) return r.fulfill({ status: 403, headers })
    if (calls === 2) return r.fulfill({ body: body.subarray(0, 7), headers })
    if (calls === 3) {
      expect(r.request().headers().range).toBe('bytes=7-')
      return r.fulfill({
        body: body.subarray(7),
        status: 206,
        headers: { ...headers, 'Content-Range': 'bytes 7-' + (body.length - 1) + '/' + body.length },
      })
    }
    return r.fulfill({ body, headers })
  })
  await button(page, 'Select').click()
  await loaded(page).click()
  await button(page, 'Batch actions').click()
  await page.getByRole('menuitem', { name: 'Download selected' }).click()
  const downloaded = page.waitForEvent('download')
  await button(page, 'Download ZIP').click()
  const zip = readFileSync(await (await downloaded).path())
  expect(calls).toBe(4)
  expect(zip.includes(Buffer.from('Lake~0.png'))).toBe(true)
  expect(zip.includes(Buffer.from('Lake~1.png'))).toBe(true)
  expect(zip.indexOf(body)).toBeGreaterThan(0)
  expect(zip.lastIndexOf(body)).toBeGreaterThan(zip.indexOf(body))
  const retry = page.waitForEvent('download')
  await button(page, 'Download this part again').click()
  expect(readFileSync(await (await retry).path())).toEqual(zip)
  expect(calls).toBe(4)
})

test('a range spans unmounted rows, survives resizing and ends at the last loaded item', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const { queries } = await setup(page, 288, false, {})
  const region = page.getByRole('region', { name: 'Private gallery' })
  const results = region.locator('[data-results]')
  const first = button(page, 'Lake 0.png')
  await first.click({ modifiers: ['Control'] })
  for (const n of [96, 144, 192, 240, 288]) {
    await region.evaluate(el => el.scrollTop = el.scrollHeight)
    await expect(results).toHaveAttribute('data-loaded', String(n))
  }
  await region.evaluate(el => el.scrollTop = el.scrollHeight)
  await expect(first).toHaveCount(0)
  const shared = page.getByRole('img', { name: 'In an active share' })
  await expect(shared).toHaveCount(0)
  const last = button(page, 'Lake 287.png')
  await last.click({ modifiers: ['Shift'] })
  await expect(page.getByText('288 selected')).toBeVisible()
  await expect(loaded(page)).toBeChecked()
  expect(await results.locator('[data-photo]').count()).toBeLessThan(96)
  await page.setViewportSize({ width: 960, height: 720 })
  await expect(last).toHaveAttribute('aria-pressed', 'true')
  await region.evaluate(el => el.scrollTop = 0)
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await expect(shared).toHaveCount(1)
  await first.click()
  await expect(page.getByText('287 selected')).toBeVisible()
  expect(queries).toHaveLength(6)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Select')).toBeVisible()
})

test('default numbered albums can move across page boundaries without a cursor', async ({ page }) => {
  const id = crypto.randomUUID()
  const album = { id, name: 'Seasons', total: 97, version: 1, updated_at: new Date().toISOString() }
  await page.route('**/gallery/albums', r => r.fulfill({ json: { albums: [album], limit: 20 } }))
  const { queries } = await setup(page, 97, false, { defaults: true, url: '/workspace/albums/' + id + '/' })
  await expect(page.locator('main')).toHaveAttribute('data-scrolling-mode', 'compact')
  const earlier = page.getByRole('menuitem', { name: 'Move earlier' })
  const later = page.getByRole('menuitem', { name: 'Move later' })
  for (const [n, index] of [47, 95, 96].entries()) {
    if (n) await button(page, 'Next page').click()
    await page.locator('main [role=region]').first().evaluate(el => el.scrollTop = el.scrollHeight)
    await button(page, 'Lake ' + index + '.png').click({ button: 'right' })
    await expect(earlier).toBeEnabled()
    if (index === 96) await expect(later).toBeDisabled()
    else await expect(later).toBeEnabled()
    await page.keyboard.press('Escape')
  }
  expect(queries.map(q => q.get('page'))).toEqual(['1', '2', '3'])
  expect(queries.filter(q => q.has('include_stats'))).toHaveLength(1)
})
