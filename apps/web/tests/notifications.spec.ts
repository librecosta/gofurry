import { expect, test, type Page } from '@playwright/test'
const profile = {
  authenticated: true,
  uid: 85730461,
  display_name: 'Cedar',
  avatar: null,
  membership: { product_tier: 'free', ecosystem_tier: 'none', effective_tier: 'free' },
  created_at: '2026-01-02T12:00:00Z',
  session_tag: 'current',
  can_change_display_name: true,
  next_display_name_change_at: null,
  identity_account_url: 'https://identity.example.org/account',
}
const id = '00000000-0000-7000-8000-000000000001'
async function fixture(page: Page) {
  const requests: string[] = [],
    writes: Record<string, unknown>[] = []
  let read = false,
    deleted = false,
    updates = true
  await page.route('**/api/v1/me', r => r.fulfill({ json: profile }))
  await page.route('**/api/v1/me/notifications**', r => {
    const req = r.request(),
      params = new URL(req.url()).searchParams
    if (req.method() === 'POST') {
      const action = req.postDataJSON()
      writes.push(action)
      if (action.action === 'preferences' && action.field === 'updates') updates = action.enabled
      if (action.action === 'delete') deleted = true
      if (action.action.startsWith('read')) read = true
      return r.fulfill({ status: 204 })
    }
    const view = params.get('view')!
    requests.push(view)
    return r.fulfill({
      json: {
        through: 7,
        announcements: true,
        updates,
        unread: !read && !deleted,
        publisher: { id: 'gofurry', zh: 'GoFurry 官方', en: 'GoFurry Official' },
        items:
          deleted || view === 'summary'
            ? []
            : [
                {
                  id,
                  number: 7,
                  topic: 'announcement',
                  priority: 'normal',
                  read,
                  published_at: '2026-01-01T00:00:00Z',
                  texts: {
                    en: { title: 'Hello there', summary: 'Private preview', html: '<p>Official details</p>' },
                  },
                },
              ],
        more: false,
      },
    })
  })
  await page.route('**/community-data', r => {
    const { source, action } = r.request().postDataJSON()
    if (action !== 'messages') return r.fulfill({ json: {} })
    const event = {
      id,
      number: 7,
      source: 'official',
      topic: 'announcement',
      published_at: '2026-01-01T00:00:00Z',
      read,
      unread: read ? 0 : 1,
      texts: { en: { title: 'Hello there', summary: 'Private preview', html: '<p>Official details</p>' } },
    }
    return r.fulfill({
      json: source ? { items: deleted ? [] : [event] } : { through: 7, sources: deleted ? [] : [event] },
    })
  })
  return { requests, writes }
}

for (const path of ['/account', '/workspace/', '/start/']) {
  test('account shortcuts on demand ' + path, async ({ page }) => {
    const { requests, writes } = await fixture(page)
    await page.setViewportSize({ width: path === '/account' ? 390 : 960, height: 768 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(path)
    const user = page.getByRole('button', { name: /^(User menu|用户菜单)$/ })
    await expect(user).toBeVisible()
    await expect(page.getByRole('button', { name: /Messages|消息/ })).toHaveCount(0)
    await expect.poll(() => requests).toEqual(['summary'])
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await user.press('Enter')
    const workspace = path === '/workspace/'
    const link = workspace ? 'menuitem' : 'link'
    const notices = page.getByRole(link, { name: /Messages, unread|消息，有未读/ })
    const favorite = page.getByRole(workspace ? 'menuitem' : 'button', { name: /^(Favorites|收藏)$/ })
    const overview = page.getByRole(link, { name: /^(Workspace|工作空间)$/ })
    await expect(notices).toBeVisible()
    await expect(notices).toHaveAttribute('href', /^(\/zh)?\/messages$/)
    const dot = notices.locator('[data-unread]')
    await expect(dot).toBeVisible()
    const dotStyle = await dot.evaluate(el => {
      const style = getComputedStyle(el, '::after')
      return [style.width, style.height, style.backgroundColor]
    })
    expect(dotStyle.slice(0, 2)).toEqual(['6px', '6px'])
    expect(dotStyle[2]).not.toBe('rgba(0, 0, 0, 0)')
    for (const shortcut of [notices, favorite, overview]) {
      const icon = (await shortcut.locator('svg').boundingBox())!
      expect(icon.width).toBeGreaterThanOrEqual(20)
      expect(icon.width).toBeLessThanOrEqual(22)
      await expect(shortcut).toHaveCSS('flex-direction', 'column')
    }
    const support = page.getByRole(link, {
      name: path === '/account' ? /My tickets|我的工单/ : /帮助与反馈|Help & feedback/,
    })
    await expect(support).toHaveAttribute(
      'href',
      path === '/account' ? /\/account\/tickets$/ : /\/support\?from=/,
    )
    await expect(favorite).toBeDisabled()
    await expect(overview).toHaveAttribute('href', '/workspace/')
    await expect(
      page
        .getByRole(workspace ? 'menu' : 'dialog', { name: /^(User menu|用户菜单)$/ })
        .getByRole(workspace ? 'menuitem' : 'button', { name: /^(Copy UID|复制 UID)$/ }),
    ).toBeVisible()
    const boxes = await Promise.all([notices, favorite, overview].map(item => item.boundingBox()))
    const [a, b, c] = boxes.map(box => box!)
    expect(a.x < b.x && b.x < c.x && a.x >= 0 && c.x + c.width <= page.viewportSize()!.width).toBeTruthy()
    expect(a.y).toBeCloseTo(c.y, 0)
    expect(a.width).toBeCloseTo(b.width, 0)
    expect(c.width).toBeCloseTo(b.width, 0)
    expect(requests).toEqual(['summary', 'summary'])
    expect(writes).toEqual([])
    if (path === '/start/') await expect(notices).toHaveAttribute('target', '_blank')
    await page.keyboard.press('Escape')
    await expect(user).toBeFocused()
    await expect(notices).toHaveCount(0)
    await expect(page.getByText('Private preview')).toHaveCount(0)
  })
}

test('global read all stays in the center and updates the account shortcut', async ({ page }) => {
  const { writes } = await fixture(page)
  await page.goto('/notifications')
  await expect(page).toHaveURL('/messages')
  await page.getByRole('button', { name: 'Message actions' }).click()
  await page.getByRole('menuitem', { name: 'Mark all messages as read' }).click()
  await expect.poll(() => writes).toEqual([{ action: 'read_all', through: 7 }])
  await page.getByRole('button', { name: 'User menu' }).press('Enter')
  const link = page.getByRole('link', { name: 'Messages', exact: true })
  await expect(link).toBeVisible()
  await expect(link.locator('[data-unread]')).toHaveCount(0)
})

test('assistant reminders exclude muted sources and the reader marks only its own source', async ({
  page,
}) => {
  const { writes } = await fixture(page)
  const support = {
    topic: 'ticket',
    source: 'support',
    published_at: '2026-02-01T10:00:00Z',
    unread: 3,
    texts: { en: { title: 'New official reply' } },
  }
  const muted = {
    ...support,
    source: 'submission',
    unread: 4,
    muted: true,
    texts: { en: { title: 'Submission accepted' } },
  }
  await page.route('**/community-data', route => {
    const { source } = route.request().postDataJSON()
    return route.fulfill({
      json: source
        ? { items: [{ ...support, number: 6, read: true, id }] }
        : { sources: [support, muted], through: 7 },
    })
  })
  await page.goto('/messages')
  await expect(
    page.getByRole('button', { name: /My messages/ }).getByRole('img', { name: '3 unread messages' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: /Submissions/ }).getByRole('img', { name: '4 unread messages' }),
  ).toBeVisible()
  const menu = page.getByRole('button', { name: 'Support actions' })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Mark all as read' }).click()
  await expect.poll(() => writes).toEqual([{ action: 'read_all', source: 'support', through: 7 }])
})

test('account-only details and cloud preferences', async ({ page }) => {
  const { writes } = await fixture(page)
  const response = await page.goto('/notifications')
  expect(response?.headers()['cache-control']).toContain('no-store')
  expect(await response?.text()).not.toContain('Private preview')
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/)
  await page.getByRole('button', { name: /Announcements/ }).click()
  await page.getByText('Read message').click()
  await expect(page.getByText('Official details')).toBeVisible()
  await expect.poll(() => writes).toContainEqual({ action: 'read', ids: [id] })
  await page.getByRole('article').hover()
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete message' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByText('No messages')).toBeVisible()
  await page.goto('/account/preferences?tab=messages')
  await page.getByRole('switch', { name: 'Product updates' }).click()
  await expect
    .poll(() => writes)
    .toContainEqual({ action: 'preferences', field: 'updates', enabled: false })
})

test('empty reader stays centered across sections and excludes failed or unavailable messages', async ({ page }) => {
  await fixture(page)
  let denied = false
  await page.route('**/community-data', route => {
    const { source } = route.request().postDataJSON()
    if (denied && source) return route.fulfill({ status: 403, json: {} })
    return route.fulfill({ json: source ? { items: [] } : { sources: [], through: 0 } })
  })
  await page.goto('/messages')
  const empty = page.getByRole('heading', { name: 'No messages' })
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 820 })
    for (const name of width === 390 ? ['Inbox', 'Notices', 'System'] : ['My messages', 'Announcements', 'System messages']) {
      await page.getByRole('main').getByRole('button', { name, exact: true }).click()
      await expect(empty).toBeVisible()
      const offsets = await empty.evaluate(el => {
        const panel = el.parentElement!
        const icon = panel.querySelector('svg')!.getBoundingClientRect()
        const label = el.getBoundingClientRect()
        const frame = panel.parentElement!.getBoundingClientRect()
        const header = panel.parentElement!.firstElementChild!.getBoundingClientRect()
        return [icon.left + icon.right - frame.left - frame.right, icon.top + label.bottom - header.bottom - frame.bottom]
      })
      for (const delta of offsets) expect(Math.abs(delta)).toBeLessThan(2)
    }
  }
  await page.goto('/messages/' + id)
  await expect(page.getByText('Message unavailable')).toBeVisible()
  await expect(empty).toHaveCount(0)
  denied = true
  await page.goto('/messages?source=system')
  await expect(page.getByText(/do not have permission/)).toBeVisible()
  await expect(empty).toHaveCount(0)
  denied = false
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(empty).toBeVisible()
})

test('guest has no notification request', async ({ page }) => {
  const requests: string[] = []
  await page.route('**/api/v1/me', r => r.fulfill({ json: { authenticated: false } }))
  page.on('request', r => {
    if (r.url().includes('/me/notifications')) requests.push(r.url())
  })
  await page.goto('/zh/messages')
  await expect(page.getByRole('button', { name: '登录后查看' })).toBeVisible()
  expect(requests).toEqual([])
})

test('failed list requests can be retried and a new session does not reuse private items', async ({
  page,
}) => {
  let next = false,
    unavailable = true
  await page.route('**/api/v1/me', r =>
    r.fulfill({ json: next ? { ...profile, session_tag: 'changed', uid: 15738294 } : profile }),
  )
  await page.route('**/api/v1/me/notifications**', r => r.fulfill({ json: { unread: false, items: [] } }))
  await page.route('**/community-data', r => {
    if (unavailable) return r.fulfill({ status: 503, json: {} })
    const event = {
      id,
      number: 1,
      topic: 'ticket',
      source: 'support',
      read: true,
      unread: 0,
      texts: { en: { title: 'First session only' } },
      published_at: '2026-12-11T12:00:00Z',
    }
    const items = r.request().headers()['x-gofurry-session'] === 'current' ? [event] : []
    return r.fulfill({ json: { through: 1, items, sources: items } })
  })
  await page.goto('/messages')
  const retry = page.getByRole('button', { name: 'Retry' })
  await expect(retry).toBeVisible()
  unavailable = false
  await retry.click()
  await expect(page.getByRole('heading', { name: 'First session only' })).toBeVisible()
  next = true
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await expect(page.getByText('First session only')).toHaveCount(0)
  await expect(page.getByText('No messages', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'User menu' }).press('Enter')
  await expect(page.getByRole('link', { name: 'Messages', exact: true })).toBeVisible()
})

for (const path of ['/zh/announcements', '/workspace/', '/start/']) {
  test('Chinese shortcuts open the full center ' + path, async ({ page, context }) => {
    await context.route('**/api/v1/me', r => r.fulfill({ json: profile }))
    await context.route('**/api/v1/me/notifications**', r =>
      r.fulfill({
        json: { through: 0, unread: false, items: [], more: false, announcements: true, updates: true },
      }),
    )
    await context.route('**/community-data', r => r.fulfill({ json: { through: 0, sources: [] } }))
    await page.addInitScript(() => {
      localStorage.setItem('gofurry.workspace.locale', 'zh')
      localStorage.setItem('gofurry.start.preferences.v1', JSON.stringify({ language: 'zh-Hans' }))
      localStorage.setItem('gofurry.cookieNotice', 'seen')
    })
    await page.setViewportSize({ width: 390, height: 780 })
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(path)
    await page.getByRole('button', { name: '用户菜单' }).click()
    const role = path === '/workspace/' ? 'menuitem' : 'link'
    const menu = page.getByRole(path === '/workspace/' ? 'menu' : 'dialog', { name: '用户菜单' })
    await expect(menu.getByRole(role, { name: '工作空间', exact: true })).toBeVisible()
    const link = menu.getByRole(role, { name: '消息', exact: true })
    await expect(link).toHaveAttribute('href', '/zh/messages')
    const opened = path === '/start/' ? page.waitForEvent('popup') : page
    await link.click()
    const center = await opened
    await expect(center).toHaveURL('/zh/messages')
    await expect(center.getByText('暂无消息')).toBeVisible()
  })
}

test('Main signs out from the account menu', async ({ page }) => {
  await fixture(page)
  let logouts = 0
  await page.route('**/api/v1/auth/logout', r => {
    expect(r.request().method()).toBe('POST')
    logouts++
    return r.fulfill({ status: 204 })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'User menu' }).press('Enter')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'User menu' })).toHaveCount(0)
  expect(logouts).toBe(1)
})

test('announcements belong to the information links in the footer', async ({ page }) => {
  await page.goto('/zh')
  const information = page
    .locator('footer section')
    .filter({ has: page.getByRole('heading', { name: '信息', exact: true }) })
  await expect(information.getByRole('link', { name: '官方公告' })).toHaveAttribute(
    'href',
    '/zh/announcements',
  )
  await expect(page.locator('footer a[href="/zh/announcements"]')).toHaveCount(1)
})
