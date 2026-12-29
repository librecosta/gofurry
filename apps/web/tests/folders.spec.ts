import { expect, test, type Page } from '@playwright/test'

const profile = {
  authenticated: true, session_tag: 'first', display_name: 'Cedar', uid: 85730461, avatar: null,
  membership: { product_tier: 'free', ecosystem_tier: 'none', effective_tier: 'free' },
}
const endpoint = '**/api/v1/gallery/folders**'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/gallery/tags', route => route.fulfill({ json: { tags: [] } }))
  await page.route('**/api/v1/gallery/images**', route => route.fulfill({ json: { images: [], next_cursor: null } }))
  await page.route('**/api/v1/gallery/storage', route => route.fulfill({json:{used_bytes:0,reserved_bytes:0,available_bytes:2_000_000_000,limit_bytes:2_000_000_000}}))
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
  const field = main.getByRole('textbox', { name: 'Folder name' })
  const heading = (name: string) => main.getByRole('heading', { level: 1, name, exact: true })
  const card = (name: string) => main.locator('[data-folders]').getByRole('link', { name, exact: true })
  async function create(name: string) {
    await main.getByRole('button', { name: 'New folder' }).click()
    await field.fill(name)
    await field.press('Enter')
    await expect(card(name)).toBeVisible()
  }
  async function action(name: string, kind: string) {
    await main.getByRole('button', { name: 'Folder actions ' + name, exact: true }).click()
    await page.getByRole('menuitem', { name: kind, exact: true }).click()
  }
  await page.goto('/workspace/gallery/')
  await main.getByRole('button', { name: 'New folder' }).press('Enter')
  await expect(field).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(field).toHaveCount(0)
  await expect(heading('All images')).toBeFocused()
  expect(folders).toHaveLength(0)
  await create('Foxes')
  await expect(page).toHaveURL('/workspace/gallery/?folder=root')
  await create('Sketches')
  await card('Foxes').click()
  await create('Winter')
  const foxes = side.getByRole('treeitem', { name: 'Foxes', exact: true })
  await expect(foxes).toHaveAttribute('aria-expanded', 'true')
  await foxes.locator('[data-disclosure]').click()
  await expect(foxes).toHaveAttribute('aria-expanded', 'false')
  await expect(side.getByText('Winter')).toHaveCount(0)
  await foxes.press('ArrowRight')
  await expect(foxes).toHaveAttribute('aria-expanded', 'true')
  await side.getByRole('link', { name: 'Winter' }).click()
  const url = page.url()
  await page.reload()
  await expect(heading('Winter')).toBeVisible()
  await page.goBack()
  await expect(heading('Foxes')).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL(url)
  await action('Winter', 'Rename')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('Winter')
  await field.fill('Snow')
  await field.press('Enter')
  await expect(heading('Snow')).toBeVisible()
  await action('Snow', 'Move')
  await modal.getByRole('treeitem', { name: 'Sketches', exact: true }).click()
  await modal.getByRole('button', { name: 'Move', exact: true }).click()
  const crumbs = page.getByRole('navigation', { name: 'Folder path' })
  await expect(crumbs.getByRole('link')).toHaveText(['Root', 'Sketches'])
  await expect(heading('Snow')).toBeVisible()
  await expect(side.getByRole('link', { name: 'Snow' })).toHaveAttribute('aria-current', 'page')
  await crumbs.getByRole('link', { name: 'Sketches' }).click()
  await expect(card('Snow')).toBeVisible()
  await page.route('**/gallery/images/lifecycle', r => {
    const data = r.request().postDataJSON()
    if(data.action==='destroy'){
      expect(data.preview).toBe(true)
      expect(data.folder_ids).toEqual([folders.find(f=>f.name==='Sketches')!.id])
      return r.fulfill({json:{image_count:0,folders:2,protected:0,bytes:0,snapshot:'confirm'}})
    }
    expect(data.action).toBe('trash')
    if (data.preview) return r.fulfill({json:{image_count:0,folders:2,bytes:0,protected:0,snapshot:'before'}})
    expect(data.snapshot).toBe('before')
    folders = folders.filter(row=>row.id!==data.folder_ids[0]&&row.parent_id!==data.folder_ids[0])
    return r.fulfill({json:{trash_id:'first'}})
  })
  const focused=side.getByRole('treeitem',{name:'Sketches',exact:true})
  await expect(main.getByRole('button',{name:'Folder actions Sketches'})).toBeEnabled()
  await focused.focus()
  await expect(focused).toBeFocused()
  await expect(page.locator('[role=dialog],[role=alertdialog],[role=menu],[role=listbox]')).toHaveCount(0)
  await page.keyboard.press('Shift+Delete')
  const destructive=page.getByRole('alertdialog',{name:/Delete permanently/})
  await expect(destructive.getByRole('button',{name:'Delete permanently'})).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(destructive).toHaveCount(0)
  await action('Sketches', 'Delete')
  await expect(page.getByRole('alertdialog').getByText('Snow')).toBeVisible()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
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
  await expect(page.getByRole('heading', { name: '文件夹为空' })).toBeVisible()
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
  const list = side.locator('[data-sidebar-scroll]')
  const offset = await list.evaluate(node => node.scrollTop)
  expect(offset).toBeGreaterThan(0)
  expect(await toggle.boundingBox()).toEqual(before)
  await toggle.click()
  await expect(selected).toHaveCount(0)
  await expect(side.getByRole('link')).toHaveCount(4)
  const guide = side.getByRole('button', { name: 'User guide' })
  const rail = await guide.boundingBox()
  expect(rail!.x + rail!.width / 2).toBe(before!.x + before!.width / 2)
  expect(rail!.y + rail!.height).toBeLessThanOrEqual(before!.y)
  await expect(side.getByRole('link',{name:'Albums'})).toHaveAttribute('href','/workspace/albums/')
  await expect(side.getByRole('link',{name:'Shared links'})).toHaveAttribute('href','/workspace/shares/')
  const open = side.getByRole('button', { name: 'Folders', exact: true })
  await expect(open).toHaveAttribute('aria-current', 'page')
  await open.press('Enter')
  await expect(toggle).toBeFocused()
  await expect(selected).toHaveAttribute('aria-current', 'page')
  expect(await list.evaluate(node => node.scrollTop)).toBe(offset)
  await expect(page).toHaveURL('/workspace/gallery/?folder=art')
  expect(reads).toBe(1)
})

test('inline names handle composition, blur, cancellation and edits after server errors', async ({
  page,
}) => {
  const rows = [{ id: 'a', name: 'Studio', parent_id: null }]
  const calls: string[] = []
  await page.route(endpoint, r => {
    const req = r.request()
    if (req.method() === 'GET') return r.fulfill({ json: { folders: rows } })
    const { name } = req.postDataJSON()
    calls.push(name)
    if (name === 'Error') return r.fulfill({ status: 503, json: {} })
    if (name === 'Studio')
      return r.fulfill({ status: 409, json: { error: { message: 'folder_name_taken' } } })
    const folder = { id: 'b', name, parent_id: null }
    rows.push(folder)
    return r.fulfill({ json: folder })
  })
  await page.goto('/workspace/gallery/?folder=root')
  const side = page.getByRole('complementary')
  const field = side.getByRole('textbox', { name: 'Folder name' })
  const create = side.getByRole('button', { name: 'New folder' })
  await create.click()
  await field.blur()
  await expect(field).toHaveCount(0)
  await create.click()
  await field.fill('白狼')
  await field.dispatchEvent('compositionstart')
  await field.press('Enter')
  await expect(field).toBeFocused()
  await field.dispatchEvent('compositionend')
  await field.press('Escape')
  expect(calls).toHaveLength(0)
  await create.click()
  await field.fill('Studio')
  await field.press('Enter')
  await expect(side.getByRole('alert')).toContainText('already')
  await expect(field).toHaveValue('Studio')
  await field.fill('Error')
  await field.blur()
  await expect(side.getByRole('alert')).toContainText('Could not')
  await expect(field).toHaveValue('Error')
  await field.fill('白狼')
  await field.blur()
  await expect(side.getByRole('link', { name: '白狼' })).toBeVisible()
  await side.getByRole('treeitem', { name: 'Studio', exact: true }).hover()
  await side.getByRole('button', { name: 'Folder actions Studio' }).click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await expect(field).toBeFocused()
  expect(await field.evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart!)).toBe(6)
  await field.press('Enter')
  await expect(field).toHaveCount(0)
  expect(calls).toEqual(['Studio', 'Error', '白狼'])
})

test('folder drops guard cycles, depth and same parents, expand on dwell and support root', async ({
  page,
}) => {
  const folders = [
    { id: 'a', name: 'Art', parent_id: null },
    { id: 'b', name: 'Beach', parent_id: null },
    { id: 'c', name: 'Coast', parent_id: 'a' },
    ...Array.from({ length: 15 }, (_, i) => ({
      id: 'd' + i,
      name: 'D' + i,
      parent_id: i ? 'd' + (i - 1) : null,
    })),
  ]
  const writes: string[] = []
  await page.route(endpoint, r => {
    const req = r.request()
    if (req.method() === 'GET') return r.fulfill({ json: { folders } })
    const id = req.url().split('/').pop()!
    const row = folders.find(f => f.id === id)!
    row.parent_id = req.postDataJSON().parent_id
    writes.push(id + '->' + row.parent_id)
    return r.fulfill({ json: row })
  })
  await page.goto('/workspace/gallery/?folder=root')
  const side = page.getByRole('complementary'),
    main = page.getByRole('main')
  const link = (name: string) => side.getByRole('link', { name, exact: true })
  const card = (name: string) => main.locator('[data-folders]').getByRole('link', { name, exact: true })
  await side.getByRole('treeitem', { name: 'Art', exact: true }).hover()
  await side.getByRole('button', { name: 'Folder actions Art' }).click()
  await page.getByRole('menuitem', { name: 'Move', exact: true }).click()
  const modal = page.getByRole('dialog')
  const dest = (name:string)=>modal.getByRole('treeitem',{name,exact:true})
  for(const name of ['Root','Art'])await expect(dest(name)).toHaveAttribute('data-unselectable','')
  await dest('Art').press('ArrowRight')
  await expect(dest('Coast')).toHaveAttribute('data-unselectable','')
  await dest('D0').press('ArrowRight')
  for(let i=1;i<=13;i++)await dest('D'+i).locator('[data-disclosure]').click()
  await expect(dest('D14')).toHaveAttribute('data-unselectable','')
  await modal.getByRole('button',{name:'Cancel'}).click()
  await card('Art').dragTo(link('Art'))
  await card('Art').dragTo(link('Root'))
  await link('Beach').hover()
  await page.mouse.down()
  await link('Art').hover()
  await expect(link('Coast')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(link('Coast')).toHaveCount(0)
  await side.getByRole('treeitem',{name:'Art',exact:true}).press('ArrowRight')
  await link('Art').dragTo(link('Coast'))
  expect(writes).toHaveLength(0)
  await card('Beach').dragTo(link('Art'))
  await expect(card('Beach')).toHaveCount(0)
  await link('Beach').dragTo(link('Root'))
  await expect(card('Beach')).toBeVisible()
  await card('Beach').dragTo(card('Art'))
  await expect(card('Beach')).toHaveCount(0)
  expect(writes).toEqual(['b->a', 'b->null', 'b->a'])
  await card('Art').click()
  await expect(page.getByRole('heading', { name: 'Art' })).toBeVisible()
})

test('a folder drag near the sidebar edge scrolls without navigation or a write', async ({ page }) => {
  const folders = Array.from({ length: 60 }, (_, i) => ({
    id: String(i),
    name: 'Album ' + i,
    parent_id: null,
  }))
  let writes = 0
  await page.route(endpoint, r => {
    if (r.request().method() !== 'GET') writes++
    return r.fulfill({ json: { folders } })
  })
  await page.goto('/workspace/gallery/?folder=root')
  const source = page.locator('[data-folders] a').first()
  await source.hover()
  const scroller = page.locator('[data-sidebar-scroll]')
  const rect = (await scroller.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(114, rect.y + rect.height - 10)
  await expect.poll(() => scroller.evaluate(e => e.scrollTop)).toBeGreaterThan(50)
  const liveTarget = page.locator('[data-tree-id][data-drop], [data-insert] > [data-tree-id]')
  const firstHit = await liveTarget.getAttribute('data-tree-id')
  await expect.poll(() => liveTarget.getAttribute('data-tree-id')).not.toBe(firstHit)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('[data-drop]')).toHaveCount(0)
  await expect(page).toHaveURL('/workspace/gallery/?folder=root')
  expect(writes).toBe(0)
})

test.describe('touch folder management', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('tap to rename and choose a nested destination without dragging', async ({ page }) => {
    const long = '海边与山野'.repeat(12)
    const folder = { id: 'source', name: 'Forest', parent_id: null }
    const folders = [folder, { id: 'p', name: 'Art', parent_id: null }, { id: 'q', name: long, parent_id: 'p' }]
    const changes: object[] = []
    await page.route(endpoint, route => {
      const request = route.request()
      if (request.method() === 'GET') return route.fulfill({ json: { folders } })
      changes.push(request.postDataJSON())
      Object.assign(folder, request.postDataJSON())
      return route.fulfill({ json: folder })
    })
    await page.goto('/workspace/gallery/?folder=root')
    const main = page.getByRole('main')
    const dialog = page.getByRole('dialog')
    await expect(main.getByRole('link', { name: 'Forest' })).toBeVisible()
    await page.getByRole('button', { name: 'Navigation' }).tap()
    const actions = dialog.getByRole('button', { name: 'Folder actions Forest' })
    await actions.tap()
    await page.getByRole('menuitem', { name: 'Rename' }).tap({ trial: true })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(actions).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Navigation' })).toBeFocused()
    await main.getByRole('button', { name: 'Folder actions Forest' }).tap()
    await page.getByRole('menuitem', { name: 'Rename' }).tap()
    await main.getByRole('textbox', { name: 'Folder name' }).fill('Ocean')
    await main.getByRole('button', { name: 'Save', exact: true }).tap()
    const move = async () => {
      await main.getByRole('button', { name: 'Folder actions Ocean' }).tap()
      await page.getByRole('menuitem', { name: 'Move', exact: true }).tap()
      await dialog.getByRole('treeitem', { name: 'Art',exact:true }).locator('[data-disclosure]').tap()
      const destination = dialog.getByRole('treeitem', { name: long })
      await destination.tap()
      await expect(destination).toHaveAttribute('aria-selected', 'true')
      expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
    }
    await move()
    await dialog.getByRole('button', { name: 'Cancel' }).tap()
    expect(changes).toEqual([{ name: 'Ocean' }])
    await move()
    await dialog.getByRole('button', { name: 'Move', exact: true }).tap()
    await expect(main.getByRole('link', { name: 'Ocean' })).toHaveCount(0)
    expect(changes).toEqual([{ name: 'Ocean' }, { parent_id: 'q' }])
  })
})

test('deep links expose parent links, tree context commands and keyboard editing', async ({ page }) => {
  const folders = [
    { id: 'a', name: 'Autumn', parent_id: null },
    { id: 'b', name: 'Evening', parent_id: 'a' },
  ]
  await page.route(endpoint, route => {
    expect(route.request().method()).toBe('GET')
    return route.fulfill({ json: { folders } })
  })
  await page.goto('/workspace/gallery/?folder=b')
  const main = page.getByRole('main')
  const tree = page.getByRole('tree')
  const node = tree.getByRole('treeitem', { name: 'Evening', exact: true })
  await expect(main.getByRole('heading', { name: 'Evening' })).toBeVisible()
  await page.reload()
  await expect(main.getByRole('link', { name: 'Autumn' })).toHaveAttribute(
    'href',
    '/workspace/gallery/?folder=a',
  )
  await expect(main.getByRole('link', { name: 'Root' })).toHaveAttribute(
    'href',
    '/workspace/gallery/?folder=root',
  )
  await expect(main.getByRole('link', { name: 'Evening' })).toHaveCount(0)
  await node.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'New subfolder' }).click()
  const field = tree.getByRole('textbox', { name: 'Folder name' })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(field).toBeFocused()
  await field.press('Escape')
  await node.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Rename' }).press('Enter')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('Evening')
  await field.press('Escape')
  await expect(node).toBeFocused()
  await node.press('ArrowLeft')
  await expect(tree.getByRole('treeitem', { name: 'Autumn', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(main.getByRole('heading', { name: 'Autumn' })).toBeVisible()
  await expect(main.getByText('This folder is empty')).toHaveCount(0)
  await page.goBack()
  await expect(main.getByRole('heading', { name: 'Evening' })).toBeVisible()
})

test('long paths and active folders fit a narrow header without losing actions', async ({ page }) => {
  const folders = Array.from({ length: 16 }, (_, i) => ({
    id: 'f' + i,
    parent_id: i ? 'f' + (i - 1) : null,
    name: 'Seascapes and sunsets '.repeat(2) + i,
  }))
  await page.route(endpoint, r => r.fulfill({ json: { folders } }))
  await page.goto('/workspace/gallery/?folder=f15')
  const main = page.getByRole('main')
  const title = main.getByRole('heading', { level: 1 })
  await expect(title).toHaveText(folders[15].name)
  for (const width of [1280, 960, 841, 390, 360]) {
    await page.setViewportSize({ width, height: 680 })
    await expect(main.getByRole('button', { name: 'Show ancestors' })).toBeVisible()
    await expect(title).toBeInViewport()
    await expect(main.locator('header').getByRole('button', { name: 'Upload images' })).toBeInViewport({
      ratio: 1,
    })
    const region = main.getByRole('region')
    await expect.poll(() => region.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
    expect((await title.boundingBox())!.width).toBeGreaterThan(32)
  }
  await main.getByRole('button', { name: 'Show ancestors' }).click()
  await page.getByRole('menuitem', { name: folders[8].name, exact: true }).click()
  await expect(title).toHaveText(folders[8].name)
})

test('list folder menu guards destinations and a rejected subtree deletion remains recoverable', async ({
  page,
}) => {
  const rows = [{ id: 'one', name: '唯一', parent_id: null }]
  let attempts = 0
  await page.route(endpoint, r => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { folders: rows } })
    attempts++
    return r.fulfill({ status: 409, json: { error: { message: 'folder_not_empty' } } })
  })
  await page.goto('/workspace/gallery/?folder=root')
  await page.getByRole('button', { name: 'List view' }).click()
  const folder = page.locator('[data-folders]').getByRole('link', { name: '唯一' })
  await folder.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Move', exact: true }).click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByText('No available destination.')).toBeVisible()
  await expect(modal.getByRole('button', { name: 'Move' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.route('**/gallery/images/lifecycle', r=>{
    if(r.request().postDataJSON().preview) return r.fulfill({json:{image_count:2,folders:1,protected:1,bytes:1024,snapshot:'initial'}})
    attempts++
    return r.fulfill({status:409,json:{error:{message:'gallery_changed'}}})
  })
  await folder.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('2 images')
  await confirm.getByRole('button', { name: 'Delete' }).click()
  await expect(confirm.getByRole('alert')).toContainText('gallery changed')
  await confirm.getByRole('button', { name: 'Cancel' }).click()
  await expect(folder).toBeVisible()
  expect(attempts).toBe(1)
})

async function orderFixture(page: Page, folder = 'root') {
  const rows: { id: string; name: string; parent_id: string | null }[] = [
    { id: 'art', name: 'Art', parent_id: null },
    { id: 'fox', name: 'Faolan', parent_id: 'art' },
    { id: 'other', name: 'Other', parent_id: 'art' },
    { id: 'wall', name: 'Wall 10', parent_id: null },
    { id: 'emoji', name: 'Wall 2', parent_id: null },
  ]
  const writes: unknown[] = []
  let reject = false
  await page.route(endpoint, async route => {
    const req = route.request()
    if (req.method() === 'GET') return route.fulfill({ json: { folders: rows } })
    expect(req.method()).toBe('PATCH')
    const id = req.url().split('/').pop()
    const data = req.postDataJSON()
    writes.push({ id, ...data })
    if (reject) return route.fulfill({ status: 409, json: { error: { message: 'folder_name_taken' } } })
    const [moved] = rows.splice(
      rows.findIndex(row => row.id === id),
      1,
    )
    moved.parent_id = data.parent_id
    const target = data.before_id ?? data.after_id
    const at = target ? rows.findIndex(r => r.id === target) + (data.after_id ? 1 : 0) : rows.length
    rows.splice(at, 0, moved)
    return route.fulfill({ json: moved })
  })
  await page.goto('/workspace/gallery/?folder=' + folder)
  const row = (id: string) => page.locator('[data-tree-id="' + id + '"]')
  const cards = page.locator('[data-folders] a')
  const idle = () => expect(page.getByRole('button', { name: /^Sort folders/ })).toBeEnabled()
  await expect(row('art')).toBeVisible()
  async function point(id: string, offset = 16) {
    const box = (await row(id).boundingBox())!
    await page.mouse.move(box.x + 84, box.y + offset)
  }
  async function drag(from: string, to: string, offset: number) {
    await idle()
    await point(from)
    await page.mouse.down()
    await point(to, offset)
    await expect(page.locator('[data-drag-preview]')).toHaveCount(1)
  }
  async function drop(n: number) {
    await page.mouse.up()
    await expect(page.locator('[data-drag-preview],[data-drop],[data-insert],[data-dragging]')).toHaveCount(0)
    await expect.poll(() => writes.length).toBe(n)
    await idle()
  }
  return {
    row,
    cards,
    point,
    drag,
    drop,
    writes,
    idle,
    fail: () => {
      reject = true
    },
  }
}

test('folder seams move across levels, mark the entire branch and reconcile with the server', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 720 })
  const { row, cards, point, drag, drop, writes, fail } = await orderFixture(page)
  await row('art').locator('[data-disclosure]').click()
  await drag('fox', 'wall', 4)
  const line = page.locator('[data-insert]')
  await expect(line).toHaveAttribute('data-insert', 'before')
  await expect(line).toHaveCSS('visibility', 'visible')
  expect(await line.evaluate(el => getComputedStyle(el, '::before').visibility)).toBe('visible')
  await expect(line.locator(':scope > [data-tree-id]')).toHaveAttribute('data-tree-id', 'wall')
  await point('wall', 9)
  await expect(line).toHaveAttribute('data-insert', 'before')
  await drop(1)
  expect(writes[0]).toEqual({ id: 'fox', parent_id: null, before_id: 'wall' })
  await expect(cards).toHaveText(['Art', 'Faolan', 'Wall 10', 'Wall 2'])
  await drag('emoji', 'art', 28)
  await expect(line).toHaveAttribute('data-insert', 'after')
  expect(await line.evaluate(el => getComputedStyle(el, '::after').visibility)).toBe('visible')
  expect(
    await line.evaluate(el => [el.getBoundingClientRect().bottom, getComputedStyle(el, '::after').height]),
  ).toEqual([await row('other').evaluate(el => el.getBoundingClientRect().bottom), '2px'])
  await drop(2)
  await expect(cards).toHaveText(['Art', 'Wall 2', 'Faolan', 'Wall 10'])
  await drag('emoji', 'art', 4)
  await drop(3)
  await expect(cards).toHaveText(['Wall 2', 'Art', 'Faolan', 'Wall 10'])
  await drag('fox', 'wall', 16)
  await expect(row('wall')).toHaveAttribute('data-drop', 'valid')
  await expect(line).toHaveCount(0)
  await drop(4)
  await expect(row('fox').getByRole('treeitem')).toHaveAttribute('aria-level', '3')
  await drag('fox', 'root', 15)
  await drop(5)
  await expect(cards).toHaveText(['Wall 2', 'Art', 'Wall 10', 'Faolan'])
  await drag('art', 'wall', 4)
  await expect(row('wall')).toHaveAttribute('data-drop', 'same')
  await drop(5)
  await drag('other', 'wall', 4)
  const nav = (await page.locator('[data-sidebar-scroll]').boundingBox())!
  await page.mouse.move(nav.x + 80, nav.y + nav.height - 60)
  await expect(line).toHaveAttribute('data-insert', 'after')
  await drop(6)
  await expect(cards).toHaveText(['Wall 2', 'Art', 'Wall 10', 'Faolan', 'Other'])
  await page.reload()
  await expect(cards).toHaveText(['Wall 2', 'Art', 'Wall 10', 'Faolan', 'Other'])
  fail()
  await drag('art', 'fox', 27)
  await drop(7)
  await expect(page.getByRole('alert')).toContainText('already exists')
  await expect(cards).toHaveText(['Wall 2', 'Art', 'Wall 10', 'Faolan', 'Other'])
})

test('folder sorting is a local projection and keyboard ordering preserves a deep link', async ({ page }) => {
  const { row, drag, drop, writes, idle } = await orderFixture(page, 'fox')
  const sort = page.getByRole('button', { name: /^Sort folders/ })
  const change = async (name: string) => {
    await sort.click()
    await page.getByRole('menuitemradio', { name }).click()
  }
  const roots = page.locator('[role=treeitem][aria-level="2"] a')
  await change('Name ascending')
  await expect(roots).toHaveText(['Art', 'Wall 2', 'Wall 10'])
  await page.reload()
  await expect(sort).toHaveAccessibleName(/Name ascending/)
  await change('Name descending')
  await expect(roots).toHaveText(['Wall 10', 'Wall 2', 'Art'])
  await row('art').getByRole('treeitem').press('Shift+F10')
  await expect(page.getByRole('menuitem', { name: 'Move', exact: true })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Move up' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await drag('wall', 'art', 4)
  await expect(page.locator('[data-insert]')).toHaveCount(0)
  await expect(row('art')).toHaveAttribute('data-drop', 'valid')
  await page.keyboard.press('Escape')
  await drop(0)
  await change('Custom order')
  await expect(roots).toHaveText(['Art', 'Wall 10', 'Wall 2'])
  await row('art').getByRole('treeitem').press('Shift+F10')
  await expect(page.getByRole('menuitem', { name: 'Move up' })).toHaveAttribute('aria-disabled', 'true')
  await page.getByRole('menuitem', { name: 'Move down' }).press('Enter')
  await expect.poll(() => writes.length).toBe(1)
  await idle()
  await expect(roots).toHaveText(['Wall 10', 'Art', 'Wall 2'])
  await drag('art', 'wall', 16)
  await drop(2)
  await expect(page).toHaveURL(/folder=fox$/)
  await expect(page.getByRole('main').getByRole('navigation').getByRole('link')).toHaveText([
    'Root',
    'Wall 10',
    'Art',
  ])
  await expect(row('fox').getByRole('treeitem')).toHaveAttribute('aria-current', 'true')
})
test.describe('mobile folder ordering', () => {
  test.use({
    hasTouch: true,
    viewport: { width: 390, height: 805 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  })
  test('touch actions move one sibling without entering the folder', async ({ page }) => {
    await page.setViewportSize({ width: 841, height: 805 })
    const { cards, writes } = await orderFixture(page)
    await page.setViewportSize({ width: 390, height: 805 })
    await page.getByRole('button', { name: 'Navigation', exact: true }).tap()
    const drawer = page.getByRole('dialog')
    await drawer.getByRole('button', { name: 'Folder actions Wall 2', exact: true }).tap()
    await page.getByRole('menuitem', { name: 'Move up' }).tap()
    await expect.poll(() => writes.length).toBe(1)
    await page.keyboard.press('Escape')
    await expect(cards).toHaveText(['Art', 'Wall 2', 'Wall 10'])
    await expect(page).toHaveURL(/folder=root$/)
  })
})

test('drag threshold, cancellation, stale anchors and name mode moves leave no transient state', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 860 })
  const { row, drag, point, drop, writes } = await orderFixture(page)
  const ephemeral = page.locator(
    '[data-insert],[data-drop],[data-drag-preview],[data-resource-drag],[data-dragging]',
  )
  await point('wall')
  const box = (await row('wall').boundingBox())!
  await page.mouse.down()
  await page.mouse.move(box.x + 87, box.y + 16)
  await expect(ephemeral).toHaveCount(0)
  await point('art', 4)
  await expect(page.locator('[data-insert]')).toHaveAttribute('data-insert', 'before')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(ephemeral).toHaveCount(0)
  for (const cause of ['blur', 'pointercancel', 'lostcapture']) {
    await drag('wall', 'art', 16)
    await page.evaluate(cause => {
      if (cause === 'blur') window.dispatchEvent(new Event('blur'))
      else if (cause === 'lostcapture') document.body.releasePointerCapture(1)
      else document.body.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 }))
    }, cause)
    await page.mouse.move(96, box.y + 16)
    await expect(ephemeral).toHaveCount(0)
    await page.mouse.up()
    await expect(row('art').getByRole('treeitem')).toHaveAttribute('aria-expanded', 'false')
  }
  expect(writes).toHaveLength(0)
  await page.getByRole('button', { name: /^Sort folders/ }).click()
  await page.getByRole('menuitemradio', { name: 'Name ascending' }).click()
  await drag('wall', 'art', 4)
  await expect(page.locator('[data-insert]')).toHaveCount(0)
  await drop(1)
  expect(writes).toEqual([{ id: 'wall', parent_id: 'art' }])
  await expect(row('wall').getByRole('treeitem')).toHaveAttribute('aria-level', '3')
  await page.route('**/gallery/folders/emoji', r =>
    r.fulfill({ status: 404, json: { error: { message: 'folder_not_found' } } }),
  )
  await drag('emoji', 'other', 16)
  await page.mouse.up()
  await expect(page.getByRole('status').filter({ hasText: 'no longer exists' })).toBeVisible()
  await expect(row('emoji').getByRole('treeitem')).toHaveAttribute('aria-level', '2')
  await expect(ephemeral).toHaveCount(0)
})

test('dragging back across the source and cancelling never activates its link', async ({ page }) => {
  const { row, drag, writes } = await orderFixture(page)
  await drag('wall', 'art', 16)
  await row('wall').getByRole('link').hover()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page).toHaveURL(/folder=root$/)
  await row('wall').getByRole('link').click()
  await expect(page).toHaveURL(/folder=wall$/)
  await expect(page.locator('[data-drag-preview]')).toHaveCount(0)
  expect(writes).toHaveLength(0)
})

test('invalid folder preference falls back to custom and changing the Chinese sort menu never writes to the server', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('gofurry.workspace.locale', 'zh')
    localStorage.setItem('gofurry.workspace.theme', 'dark')
    localStorage.setItem('gofurry.workspace.gallery.folderSort', 'invalid')
  })
  await page.setViewportSize({ width: 1440, height: 820 })
  const { cards, writes } = await orderFixture(page)
  const sort = page.getByRole('button', { name: /^文件夹排序/ })
  await expect(sort).toHaveAccessibleName(/自定义排序/)
  await expect(cards).toHaveText(['Art', 'Wall 10', 'Wall 2'])
  await sort.click()
  await page.getByRole('menuitemradio', { name: '名称升序' }).click()
  await expect(cards).toHaveText(['Art', 'Wall 2', 'Wall 10'])
  await sort.click()
  await expect(page.getByText('切换到自定义排序后可手动调整顺序。')).toBeVisible()
  await page.getByRole('menuitemradio', { name: '自定义排序' }).click()
  await expect(cards).toHaveText(['Art', 'Wall 10', 'Wall 2'])
  expect(writes).toHaveLength(0)
})

test('folder protection sends one recursive intent and reports atomic refusal', async ({ page }) => {
  await page.route(endpoint, route =>
    route.fulfill({
      json: {
        folders: [
          { id: 'a', name: 'Alpine', parent_id: null },
          { id: 'b', name: 'B', parent_id: 'a' },
        ],
      },
    }),
  )
  const actions: boolean[] = []
  await page.route('**/api/v1/gallery/images/protection', route => {
    const body = route.request().postDataJSON()
    expect(body.folder_ids).toEqual(['a'])
    expect(body.image_ids).toEqual([])
    actions.push(body.protected)
    return body.protected
      ? route.fulfill({ status: 409, json: { error: { message: 'protected_limit' } } })
      : route.fulfill({ json: { changed: 3 } })
  })
  await page.goto('/workspace/gallery/?folder=root')
  const menu = page.getByRole('main').getByRole('button', { name: 'Folder actions Alpine' })
  await menu.press('Enter')
  await page.getByRole('menuitem', { name: 'Protect images in this folder', exact: true }).press('Enter')
  await expect(page.getByText(/Not enough protected storage/)).toBeVisible()
  await menu.press('Enter')
  await page.getByRole('menuitem', { name: 'Unprotect images in this folder' }).press('Enter')
  await expect(page.getByText('Removed protection from 3 images')).toBeVisible()
  expect(actions).toEqual([true, false])
})
