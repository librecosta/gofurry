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
      if (action.action === 'preferences') updates = action.updates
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
  return { requests, writes }
}

for (const path of ['/account', '/workspace/', '/start/']) {
  test('bell on demand ' + path, async ({ page }) => {
    const { requests, writes } = await fixture(page)
    await page.setViewportSize({ width: path === '/account' ? 390 : 960, height: 768 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(path)
    const bell = page.getByRole('button', { name: /Notifications, unread|通知，有未读/ })
    await expect(bell).toBeVisible()
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await bell.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Hello there', { exact: true })).toBeVisible()
    const area = await page.getByRole('dialog', { name: /Notifications|通知/ }).boundingBox()
    expect(area && area.x >= 0 && area.x + area.width <= page.viewportSize()!.width).toBeTruthy()
    expect(requests).toEqual(['summary', 'recent'])
    expect(writes).toEqual([])
    if (path === '/start/')
      await expect(page.getByRole('link', { name: /Hello there/ })).toHaveAttribute('target', '_blank')
    await page.getByRole('button', { name: /Mark all as read|全部已读/ }).click()
    await expect(page.getByRole('button', { name: /Mark all as read|全部已读/ })).toBeDisabled()
    expect(writes).toEqual([{ action: 'read_all', through: 7 }])
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: /^(Notifications|通知)$/ })).toBeFocused()
    await expect(page.getByText('Private preview')).toHaveCount(0)
  })
}

test('account-only details and cloud preferences', async ({ page }) => {
  const { writes } = await fixture(page)
  const response = await page.goto('/notifications')
  expect(response?.headers()['cache-control']).toContain('no-store')
  expect(await response?.text()).not.toContain('Private preview')
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/)
  await page.getByRole('link', { name: 'Hello there' }).click()
  await expect(page.getByText('Official details')).toBeVisible()
  await expect.poll(() => writes).toContainEqual({ action: 'read', ids: [id] })
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByText('No notifications available')).toBeVisible()
  await page.goto('/account')
  await page.getByRole('checkbox', { name: 'Product updates' }).click()
  await expect
    .poll(() => writes)
    .toContainEqual({ action: 'preferences', announcements: true, updates: false })
})

test('guest has no notification request', async ({ page }) => {
  const requests: string[] = []
  await page.route('**/api/v1/me', r => r.fulfill({ json: { authenticated: false } }))
  page.on('request', r => {
    if (r.url().includes('/me/notifications')) requests.push(r.url())
  })
  await page.goto('/zh/notifications')
  await expect(page.getByRole('button', { name: '登录后查看' })).toBeVisible()
  expect(requests).toEqual([])
})

test('failed recent requests can be retried and a new session does not reuse private items', async ({
  page,
}) => {
  let next = false,
    attempts = 0
  await page.route('**/api/v1/me', r =>
    r.fulfill({ json: next ? { ...profile, session_tag: 'changed', uid: 15738294 } : profile }),
  )
  await page.route('**/api/v1/me/notifications**', r => {
    const tag = r.request().headers()['x-gofurry-session']
    const recent = new URL(r.request().url()).searchParams.get('view') === 'recent'
    if (recent && ++attempts === 1) return r.fulfill({ status: 503, json: {} })
    return r.fulfill({
      json: {
        through: 1,
        unread: tag === 'current',
        announcements: true,
        updates: true,
        publisher: { id: 'gofurry', en: 'GoFurry Official', zh: 'GoFurry 官方' },
        items:
          tag === 'current' && recent
            ? [
                {
                  id,
                  number: 1,
                  priority: 'normal',
                  topic: 'update',
                  texts: { en: { title: 'First session only' } },
                  published_at: '2026-12-11T12:00:00Z',
                },
              ]
            : [],
      },
    })
  })
  await page.goto('/notifications')
  await page.getByRole('button', { name: /Notifications, unread/ }).click()
  await page.getByRole('button', { name: 'Unable to load. Retry' }).click()
  await expect(page.getByRole('link', { name: /First session only/ })).toBeVisible()
  next = true
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await expect(page.getByRole('link', { name: /First session only/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Notifications', exact: true }).click()
  await expect(page.getByText('No notifications', { exact: true })).toBeVisible()
})
