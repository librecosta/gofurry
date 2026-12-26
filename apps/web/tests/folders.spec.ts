import { expect, test } from '@playwright/test'

const profile = {
  authenticated: true, session_tag: 'first', display_name: 'Cedar', uid: 85730461, avatar: null,
  membership: { product_tier: 'free', ecosystem_tier: 'none', effective_tier: 'free' },
}
const endpoint = '**/api/v1/gallery/folders**'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/gallery/tags', route => route.fulfill({ json: { tags: [] } }))
  await page.route('**/api/v1/gallery/images**', route => route.fulfill({ json: { images: [], next_cursor: null } }))
  await page.route('**/api/v1/gallery/storage', route => route.fulfill({json:{used_bytes:0,reserved_bytes:0,available_bytes:100000000,limit_bytes:100000000}}))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.route('**/api/v1/me', route => route.fulfill({ json: profile }))
})

test('one folder tree follows create, history, rename, move and recursive deletion', async ({ page }) => {
  let folders: { id: string; name: string; parent_id: string | null }[] = []
  await page.route(endpoint, route => {
    const req = route.request()
    expect(req.headers()['x-gofurry-session']).toBe('first')
    const id = req.url().split('/').pop()
    switch (req.method()) {
      case 'GET': return route.fulfill({ json: { folders } })
      case 'POST': {
        const folder = { id: crypto.randomUUID(), ...req.postDataJSON() }
        folders.push(folder)
        return route.fulfill({ json: folder })
      }
      case 'PATCH': {
        const folder = folders.find(item => item.id === id)!
        Object.assign(folder, req.postDataJSON())
        return route.fulfill({ json: folder })
      }
      case 'DELETE':
        folders = folders.filter(row => row.id !== id && row.parent_id !== id)
        return route.fulfill({ status: 204 })
    }
  })
  const main = page.getByRole('main')
  const side = page.getByRole('complementary')
  const modal = page.getByRole('dialog')
  const heading = (name: string) => main.getByRole('heading', { level: 1, name, exact: true })
  const card = (name: string) => main.locator('.cards').getByRole('link', { name, exact: true })
  async function create(name: string) {
    await main.getByRole('button', { name: 'New folder' }).click()
    await modal.getByRole('textbox').fill(name)
    await modal.getByRole('button', { name: 'Create' }).click()
    await expect(card(name)).toBeVisible()
  }
  async function action(name: string, kind: string) {
    await main.getByRole('button', { name: 'Folder actions ' + name, exact: true }).click()
    await page.getByRole('menuitem', { name: kind }).click()
  }
  await page.goto('/workspace/gallery/')
  await main.getByRole('button', { name: 'New folder' }).press('Enter')
  await expect(modal.getByRole('textbox')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(heading('Gallery')).toBeFocused()
  await create('Foxes')
  await expect(page).toHaveURL('/workspace/gallery/?folder=root')
  await create('Sketches')
  await card('Foxes').click()
  await create('Winter')
  await side.getByRole('button', { name: 'Collapse Foxes' }).click()
  await expect(side.getByText('Winter')).toHaveCount(0)
  await side.getByRole('button', { name: 'Expand Foxes' }).click()
  await side.getByRole('link', { name: 'Winter' }).click()
  const url = page.url()
  await page.reload()
  await expect(heading('Winter')).toBeVisible()
  await page.goBack()
  await expect(heading('Foxes')).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL(url)
  await action('Winter', 'Rename')
  await modal.getByRole('textbox').fill('Snow')
  await modal.getByRole('button', { name: 'Save' }).click()
  await expect(heading('Snow')).toBeVisible()
  await action('Snow', 'Move')
  await modal.getByRole('combobox').selectOption({ label: 'Sketches' })
  await modal.getByRole('button', { name: 'Move', exact: true }).click()
  const crumbs = page.getByRole('navigation', { name: 'Folder path' })
  await expect(crumbs.getByRole('link')).toHaveText(['Root', 'Sketches', 'Snow'])
  await expect(side.getByRole('link', { name: 'Snow' })).toHaveAttribute('aria-current', 'page')
  await crumbs.getByRole('link', { name: 'Sketches' }).click()
  await expect(card('Snow')).toBeVisible()
  await action('Sketches', 'Delete')
  await expect(modal.getByText('Snow')).toBeVisible()
  await modal.getByRole('button', { name: 'Delete' }).click()
  await expect(page).toHaveURL('/workspace/gallery/?folder=root')
  await expect(card('Foxes')).toBeVisible()
  await expect(side.getByText('Sketches')).toHaveCount(0)
  await page.goto(url)
  await expect(page.getByText('The folder no longer exists.')).toBeVisible()
  await expect(page).toHaveURL('/workspace/gallery/?folder=root')
  await expect(card('Foxes')).toBeVisible()
})

test('mobile folder errors and session replacement discard the old tree and draft', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.addInitScript(() => localStorage.setItem('gofurry.workspace.locale', 'zh'))
  let first = true
  let failed = false
  await page.route('**/api/v1/me', route => route.fulfill({ json: first ? profile : { ...profile, session_tag: 'next', uid: 12345678 } }))
  await page.route(endpoint, route => {
    if (!failed) {
      failed = true
      return route.fulfill({ status: 503, json: {} })
    }
    if (route.request().method() === 'POST') return route.fulfill({ status: 409, json: { error: { message: 'folder_name_taken' } } })
    return route.fulfill({ json: { folders: first ? [{ id: 'one', name: '私有目录', parent_id: null }] : [] } })
  })
  await page.goto('/workspace/gallery/?folder=one')
  await page.getByRole('button', { name: '重试' }).click()
  await expect(page.locator('h1')).toHaveText('私有目录')
  await page.getByRole('button', { name: '导航' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '新建文件夹' }).click()
  await page.getByRole('textbox').fill('未完成')
  await page.getByRole('button', { name: '创建' }).click()
  await expect(page.getByRole('alert')).toContainText('同名')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  first = false
  await page.evaluate(() => {
    const channel = new BroadcastChannel('gf-account')
    channel.postMessage('session')
    channel.close()
  })
  await expect(page).toHaveURL('/workspace/gallery/?folder=root')
  await expect(page.getByText('还没有文件夹')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: '导航' }).click()
  await expect(page.getByText('私有目录')).toHaveCount(0)
})

test('collapsing a long library preserves the branch, selection and scroll offset', async ({ page }) => {
  const folders = Array.from({ length: 45 }, (_, i) => ({ id: 'f' + i, name: 'Album ' + i, parent_id: null }))
  let reads = 0
  await page.route(endpoint, route => {
    reads++
    return route.fulfill({ json: { folders: [...folders, { id: 'art', name: 'Art', parent_id: 'f40' }] } })
  })
  await page.goto('/workspace/gallery/?folder=art')
  const side = page.getByRole('complementary')
  const selected = side.getByRole('link', { name: 'Art', exact: true })
  const toggle = side.getByRole('button', { name: 'Collapse sidebar' })
  await expect(selected).toHaveAttribute('aria-current', 'page')
  const before = await toggle.boundingBox()
  await selected.scrollIntoViewIfNeeded()
  const list = side.locator(':scope > div').first()
  const offset = await list.evaluate(node => node.scrollTop)
  expect(offset).toBeGreaterThan(0)
  expect(await toggle.boundingBox()).toEqual(before)
  await toggle.click()
  await expect(selected).toHaveCount(0)
  await expect(side.getByRole('link')).toHaveCount(2)
  const open = side.getByRole('button', { name: 'Folders', exact: true })
  await expect(open).toHaveAttribute('aria-current', 'page')
  await open.press('Enter')
  await expect(toggle).toBeFocused()
  await expect(selected).toHaveAttribute('aria-current', 'page')
  expect(await list.evaluate(node => node.scrollTop)).toBe(offset)
  await expect(page).toHaveURL('/workspace/gallery/?folder=art')
  expect(reads).toBe(1)
})
