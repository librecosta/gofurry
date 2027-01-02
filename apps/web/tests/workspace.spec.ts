import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import type { Signed } from '@gofurry/account/client'

const profile: Signed = {
  authenticated: true, uid: 85730461, display_name: 'Cedar', avatar: null,
  membership: { product_tier: 'plus', ecosystem_tier: 'none', effective_tier: 'plus' },
  created_at: '2026-01-02T12:00:00Z', session_tag: 'current', can_change_display_name: true,
  next_display_name_change_at: null, identity_account_url: 'https://identity.example.org/account',
}
const me = '**/api/v1/me'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/gallery/tags', route => route.fulfill({ json: { tags: [] } }))
  await page.route('**/api/v1/gallery/images**', route => route.fulfill({ json: { images: [], next_cursor: null } }))
  await page.route('**/api/v1/gallery/storage', route => route.fulfill({json:{used_bytes:0,reserved_bytes:0,available_bytes:2_000_000_000,limit_bytes:2_000_000_000}}))
  await page.route('**/api/v1/gallery/folders', route => route.fulfill({ json: { folders: [] } }))
})

test('first visit keeps the account action clear of the notice on short screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route(me, route => route.fulfill({ json: { authenticated: false } }))
  await page.goto('/workspace/')
  await expect(button(page, 'Got it')).toBeVisible()
  await button(page, 'Sign in').click({ trial: true })
})

test('private Workspace shell, canonical path and immutable assets', async ({ request }) => {
  for (const section of ['settings', 'settings/gallery', 'settings/storage', 'settings/data']) {
    const redirect = await request.get('/workspace/' + section + '?keep=1', { maxRedirects: 0 })
    expect(redirect.status()).toBe(308)
    expect(redirect.headers().location).toBe('/workspace/' + section + '/?keep=1')
    expect((await request.get('/workspace/' + section + '/')).status()).toBe(200)
  }
  for (const path of ['/workspace', '/workspace/index.html']) {
    const redirect = await request.get(path + '?a=1&b=2', { maxRedirects: 0 })
    expect(redirect.status()).toBe(308)
    expect(redirect.headers().location).toBe('/workspace/?a=1&b=2')
  }
  const response = await request.get('/workspace/')
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toBe('private, no-store')
  expect(response.headers()['content-security-policy']).toContain("script-src 'self' 'sha256-")
  expect(response.headers()['x-robots-tag']).toContain('noindex')
  const html = await response.text()
  expect(html).toContain('name="robots" content="noindex, nofollow"')
  expect(html).not.toMatch(/session_tag|membership|display_name|identity_account_url/)
  const icon = html.match(/rel="icon"[^>]*href="([^"]+)"/)?.[1]
  expect(icon).toMatch(/^\/workspace\/assets\/gofurry-favicon-.+\.png$/)
  const brand = await request.get('/brand/gofurry-favicon.png')
  expect(brand.ok()).toBe(true)
  expect(await (await request.get(icon!)).body()).toEqual(await brand.body())
  expect(await (await request.get('/workspace/gallery/?folder=root')).text()).toContain(icon)
  const assets = [...html.matchAll(/(?:href|src)="(\/workspace\/assets\/[^"]+)"/g)]
  expect(assets.length).toBeGreaterThanOrEqual(2)
  for (const [, path] of assets) {
    const asset = await request.get(path)
    expect(asset.status()).toBe(200)
    expect(asset.headers()['cache-control']).toContain('max-age=31536000, immutable')
  }
  for (const path of ['/workspace/assets/missing.js', '/workspace/foo.css', '/workspace/missing/', '/workspace/lab/ui/', '/workspace/gallery/missing.js']) {
    const missing = await request.get(path, { maxRedirects: 0 })
    expect(missing.status()).toBe(404)
    expect(missing.headers()['cache-control']).toBe('no-store')
    expect(await missing.text()).not.toContain('<title>GoFurry Workspace</title>')
  }
})

test('guest sign-in preserves the full return path and logout uses the current session', async ({ page }) => {
  let signed = false
  let reads = 0
  await page.route(me, route => {
    reads++
    return route.fulfill({ json: signed ? profile : { authenticated: false } })
  })
  const target = '/workspace/gallery/?from=Main#gallery'
  await page.route('**/api/v1/auth/login?*', route => {
    const url = new URL(route.request().url())
    expect(url.searchParams.get('return_to')).toBe(target)
    signed = true
    return route.fulfill({ status: 302, headers: { Location: target } })
  })
  await page.route('**/api/v1/auth/logout', route => {
    expect(route.request().method()).toBe('POST')
    expect(route.request().headers()['x-gofurry-session']).toBe(profile.session_tag)
    signed = false
    return route.fulfill({ status: 204 })
  })
  await page.goto(target)
  await expect(page.getByRole('heading', { name: 'All images', exact: true })).toHaveCount(0)
  await button(page, 'Sign in').click()
  await expect(page.getByText('Your gallery is empty')).toBeVisible()
  await expect(page).toHaveURL(target)
  await expect(page.getByText(/plus|subscribe/i)).toHaveCount(0)
  await expect(page.locator('main header').getByRole('button', { name: 'Upload images' })).toBeVisible()
  await button(page, 'User menu').press('Enter')
  await expect(page.getByText('UID 85730461')).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'My account' })).toHaveAttribute('href', '/account')
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(button(page, 'Sign in')).toBeVisible()
  await expect(page.getByText('Cedar')).toHaveCount(0)
  expect(reads).toBe(2)
})

test('account checks, retry, replacement, expiry and recovery keep gallery private', async ({ page }) => {
  let ready!: () => void
  const gate = new Promise<void>(resolve => { ready = resolve })
  const responses = [
    [503, { error: { message: 'authorization_unavailable' } }],
    [200, profile],
    [200, { ...profile, session_tag: 'new', uid: 12345678, display_name: null }],
    [401, { error: { message: 'session_inactive' } }],
    [200, { authenticated: false, closure_at: '2027-01-20T00:00:00Z', session_tag: 'recovery' }],
  ] as const
  let index = 0
  await page.route(me, async route => {
    if (index === responses.length) return route.fulfill({ json: { authenticated: false } })
    await gate
    const [status, json] = responses[index++]
    await route.fulfill({ status, json })
  })
  const switchSession = () => page.evaluate(() => {
    const bus = new BroadcastChannel('gf-account')
    bus.postMessage('session')
    bus.close()
  })
  await page.goto('/workspace/')
  await expect(page.getByText('Checking your account…')).toBeVisible()
  ready()
  await expect(page.getByText('Sign-in is temporarily unavailable')).toBeVisible()
  await button(page, 'Retry').click()
  await expect(page.getByText('Cedar')).toBeVisible()
  await switchSession()
  await expect(page.getByText('User 12345678')).toBeVisible()
  await switchSession()
  await expect(page.getByText('Your session has expired')).toBeVisible()
  await switchSession()
  await expect(page.getByText('Your account is pending closure')).toBeVisible()
  await expect(page.getByText('Your gallery is empty')).toHaveCount(0)
  await expect(button(page, 'User menu')).toHaveCount(0)
  await button(page, 'My account').click()
  await expect(page).toHaveURL('/account')
})

test('network error retries the foreground read and renders the returned avatar', async ({ page }) => {
  const image = '/brand/gofurry-favicon.png'
  let attempts = 0
  await page.route(me, route => {
    if (++attempts === 1) return route.abort('connectionfailed')
    return route.fulfill({ json: { ...profile, avatar: { small: image, medium: image, large: image } } })
  })
  await page.goto('/workspace/')
  await expect(page.getByText('Account service unavailable')).toBeVisible()
  await button(page, 'Retry').click()
  const avatar = button(page, 'User menu').locator('img')
  await expect(avatar).toHaveAttribute('src', image)
  await expect.poll(() => avatar.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await button(page, 'User menu').click()
  await page.getByRole('menuitem', { name: 'My account' }).click()
  await expect(page).toHaveURL('/account')
})

test('mobile keyboard navigation, independent appearance and language', async ({ page }) => {
  await page.route(me, route => route.fulfill({ json: profile }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  const violations: string[] = []
  page.on('console', message => {
    if (/content security policy/i.test(message.text())) violations.push(message.text())
  })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 360, height: 720 })
  await page.goto('/workspace/')
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  const nav = button(page, 'Navigation')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await nav.press('Enter')
  await page.getByRole('dialog').getByRole('link', { name: 'Private gallery' }).click()
  await expect(page.getByText('Your gallery is empty')).toBeVisible()
  await nav.press('Enter')
  await expect(page.getByRole('dialog').getByRole('link', { name: 'All images' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(nav).toBeFocused()
  await button(page, 'User menu').press('Enter')
  await page.getByRole('menuitem', { name: 'Workspace settings' }).press('Enter')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.getByRole('radio', { name: 'Dark' }).click()
  await page.getByRole('radio', { name: '简体中文' }).click()
  await expect(page).toHaveURL('/workspace/settings/')
  await expect(page.getByRole('heading', { name: '通用' })).toBeVisible()
  await page.goBack()
  await expect(button(page, '用户菜单')).toBeVisible()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await button(page, '用户菜单').click()
  await expect(page.getByRole('menuitem', { name: '个人中心' })).toHaveAttribute('href', '/zh/account')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.locator('.positioner')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '全部图片', exact: true })).toBeVisible()
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => !k.startsWith('gofurry.workspace.')))).toEqual(['gofurry.cookieNotice'])
  expect(violations).toEqual([])
  for (const width of [320, 390, 768, 1024, 1920]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})

for (const path of ['/', '/start/']) test('signed menu opens Workspace from ' + path, async ({ page, context }) => {
  await context.route(me, route => route.fulfill({ json: profile }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.goto(path)
  await button(page, 'User menu').press('Enter')
  const opened = path === '/start/' ? page.waitForEvent('popup') : page
  await page.getByRole('link', { name: 'Workspace', exact: true }).click()
  const destination = await opened
  await expect(destination).toHaveURL('/workspace/')
  await expect(destination.getByRole('heading', { name: 'Overview' })).toBeVisible()
})

test('Overview is independent, gallery history and legacy folder bookmarks survive refresh', async ({ page }) => {
  const reads: string[] = []
  page.on('request', req => {
    const path = new URL(req.url()).pathname
    if (path.startsWith('/api/v1/gallery/') || path.includes('/assets/GallerySession-')) reads.push(path)
  })
  await page.route(me, route => route.fulfill({ json: profile }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  const overview = page.getByRole('heading', { name: 'Overview' })
  await page.goto('/workspace/')
  await expect(overview).toBeVisible()
  const product = page.getByRole('main').getByRole('link', { name: /Private gallery/ })
  await expect(product).toHaveAttribute('href', '/workspace/gallery/')
  await expect(product).toContainText('Manage images, folders and tags.')
  await expect(product).toHaveCSS('width', '384px')
  expect(reads).toEqual([])
  for (let i = 0; i < 3; i++) {
    if (i === 0) await product.press('Enter')
    else await page.getByRole('link', { name: 'Private gallery', exact: true }).click()
    await expect(page).toHaveURL('/workspace/gallery/')
    await expect(page.getByText('Your gallery is empty')).toBeVisible()
    await page.getByRole('link', { name: 'Back to overview' }).click()
    await expect(overview).toBeVisible()
  }
  expect(reads.filter(path => path.endsWith('/images'))).toHaveLength(3)
  expect(reads.filter(path => path.endsWith('/storage'))).toHaveLength(1)
  await page.goBack()
  await expect(page.getByText('Your gallery is empty')).toBeVisible()
  await page.goForward()
  await expect(overview).toBeVisible()
  await page.goto('/workspace/?folder=root&from=bookmark')
  await expect(page).toHaveURL('/workspace/gallery/?folder=root&from=bookmark')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Root', exact: true })).toBeVisible()
  await page.goto('/workspace/gallery')
  await expect(page).toHaveURL('/workspace/gallery/')
})

test('guest preferences use one keyboard-accessible gear and no sidebar', async ({ page }) => {
  await page.route(me, route => route.fulfill({ json: { authenticated: false } }))
  await page.goto('/workspace/')
  await expect(page.getByRole('complementary')).toHaveCount(0)
  const gear = button(page, 'Preferences')
  await expect(page.getByRole('banner').getByRole('button')).toHaveCount(1)
  await gear.hover()
  await expect(page.getByRole('tooltip')).toHaveText('Preferences')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await gear.press('Enter')
  await expect(page.getByRole('radio', { name: 'System' })).toBeChecked()
  await page.getByRole('radio', { name: 'Light' }).click()
  await page.keyboard.press('Escape')
  await expect(gear).toBeFocused()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('desktop rail keeps its geometry and preference across routes, refresh and mobile drawers', async ({ page }) => {
  await page.route(me, route => route.fulfill({ json: profile }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.setViewportSize({ width: 960, height: 960 })
  await page.goto('/workspace/')
  const header = page.getByRole('banner')
  const brand = header.getByRole('link', { name: 'GoFurry Workspace' })
  const sidebar = page.getByRole('complementary')
  const collapse = button(page, 'Collapse sidebar')
  const expand = button(page, 'Expand sidebar')
  const gallery = sidebar.getByRole('link', { name: 'Private gallery' })
  const geometry = async (width: number) => {
    await expect(brand).toHaveCSS('width', width + 'px')
    await expect(sidebar).toHaveCSS('width', width + 'px')
    await expect(sidebar).toHaveCSS('border-right', await brand.evaluate(el => getComputedStyle(el).borderRight))
    await expect(header).toHaveCSS('border-bottom-width', '1px')
    await expect(header).toHaveCSS('height', '56px')
    expect((await sidebar.boundingBox())?.y).toBe(56)
    expect((await page.getByRole('main').boundingBox())?.x).toBe(width)
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(960)
  }
  await expect(button(page, 'User menu')).toBeVisible()
  await expect(header.getByRole('button')).toHaveCount(1)
  await expect(header.getByRole('button', { name: 'User menu', exact: true })).toBeVisible()
  await geometry(248)
  const before = await collapse.boundingBox()
  await collapse.click()
  await geometry(56)
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  expect(await expand.boundingBox()).toEqual(before)
  await expect(brand.locator('strong')).toBeHidden()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('link', { name: 'Workspace settings' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('link',{name:'User guide'})).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(sidebar.getByRole('link',{name:'Trash'})).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(sidebar.getByRole('link',{name:'Shared links'})).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(sidebar.getByRole('link',{name:'Albums'})).toHaveCount(0)
  await expect(gallery).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveText('Private gallery')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await expect(gallery).toBeFocused()
  await page.reload()
  await expect(expand).toBeVisible()
  await gallery.click()
  await expect(page.getByText('Your gallery is empty')).toBeVisible()
  await geometry(56)
  await brand.click()
  await expect(gallery).toBeVisible()
  await page.goBack()
  await expect(button(page, 'Folders')).toBeVisible()
  for (const width of [768, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(sidebar).toHaveCount(0)
    await expect(brand.locator('strong')).toBeVisible()
    await button(page, 'Navigation').click()
    await expect(page.getByRole('dialog').getByRole('link', { name: 'Root' })).toBeVisible()
    await page.setViewportSize({ width: 960, height: 960 })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await geometry(56)
  }
  await expand.click()
  await geometry(248)
  await expect(collapse).toHaveAttribute('aria-expanded', 'true')
})

test('preferences stay anchored, follow the system and persist independently of the lab', async ({
  page,
}) => {
  const path = '/workspace/gallery/?folder=root'
  const key = 'gofurry.workspace.scrollBehavior'
  await page.addInitScript(key => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, 'unknown')
    localStorage.setItem('gofurry.workspace.lab.scrollBehavior', 'pinned')
    localStorage.setItem('gofurry.cookieNotice', 'seen')
  }, key)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.route(me, route => route.fulfill({ json: { authenticated: false } }))
  await page.goto(path)
  await expect(page.getByRole('heading', { name: 'Sign in to Workspace' })).toBeVisible()
  await expect(page.getByText('Use your GoFurry account to access your workspace.')).toBeVisible()
  await button(page, 'Preferences').click()
  const panel = page.getByRole('dialog')
  const choice = (name: string) => panel.getByRole('radio', { name, exact: true })
  await expect(choice('Compact')).toBeChecked()
  await choice('Pinned').click()
  await expect(choice('Pinned')).toBeChecked()
  await expect(panel).toHaveCSS('color-scheme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(panel).toHaveCSS('color-scheme', 'dark')
  await choice('Light').click()
  await expect(panel).toHaveCSS('color-scheme', 'light')
  await choice('Pinned').press('ArrowRight')
  await expect(choice('Compact')).toBeChecked()
  await choice('简体中文').click()
  await expect(panel).toHaveAccessibleName('偏好设置')
  await expect(panel).toContainText('向下滚动时收起标题，保留工具栏。')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page).toHaveURL(path)
  await button(page, '关闭').click()
  await expect(button(page, '偏好设置')).toBeFocused()
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe('compact')
  expect(await page.evaluate(() => localStorage.getItem('gofurry.workspace.lab.scrollBehavior'))).toBe(
    'pinned',
  )
  await page.reload()
  await expect(page.getByRole('heading', { name: '登录工作台' })).toBeVisible()
  await button(page, '偏好设置').click()
  await expect(choice('滚动收起')).toBeChecked()
  await expect(choice('浅色')).toBeChecked()
  await page.getByRole('main').click({ position: { x: 12, y: 12 } })
  await expect(panel).toHaveCount(0)
})

test('storage denial keeps settings usable in memory and a failed offline check can recover', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('denied', 'SecurityError')
      },
    })
    Object.defineProperty(navigator, 'onLine', { value: false })
  })
  await page.route(me, route => route.fulfill({ json: { authenticated: false } }))
  await page.route(me, route => route.abort(), { times: 1 })
  await page.goto('/workspace/')
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible()
  await button(page, 'Retry').click()
  await expect(button(page, 'Sign in')).toBeVisible()
  const gear = button(page, 'Preferences')
  await gear.click()
  const compact = page.getByRole('radio', { name: 'Compact' })
  await compact.click()
  await page.keyboard.press('Escape')
  await expect(gear).toBeFocused()
  await gear.press('Enter')
  await expect(compact).toBeChecked()
})

test('a pending logout cannot repeat and a failed write rechecks the current session', async ({ page }) => {
  let reads = 0,
    writes = 0
  let resume!: () => void
  const pending = new Promise<void>(resolve => {
    resume = resolve
  })
  await page.route(me, route => {
    reads++
    return route.fulfill({ json: profile })
  })
  await page.route('**/api/v1/auth/logout', async route => {
    writes++
    expect(route.request().headers()['x-gofurry-session']).toBe(profile.session_tag)
    await pending
    return writes === 1 ? route.abort() : route.fulfill({ status: 204 })
  })
  await page.goto('/workspace/')
  const open = button(page, 'User menu')
  const signOut = page.getByRole('menuitem', { name: 'Sign out' })
  await open.click()
  await signOut.click()
  await expect(signOut).toHaveCount(0)
  await page.getByRole('main').getByRole('link', { name: /Private gallery/ }).click()
  await expect(page.locator('main header').getByRole('button', { name: 'Upload images' })).toBeVisible()
  await open.click()
  await expect(signOut).toBeDisabled()
  await page.keyboard.press('Escape')
  resume()
  await expect(page.getByRole('alert')).toContainText('Could not confirm sign-out')
  expect([reads, writes]).toEqual([2, 1])
  await open.click()
  await signOut.click()
  await expect(button(page, 'Sign in')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(writes).toBe(2)
})

test.describe('touch shell', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 720 } })
  test('guest navigation, drawer teardown and long signed names across the breakpoint', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
    await page.addInitScript(() => localStorage.setItem('gofurry.workspace.scrollBehavior', 'pinned'))
    const name = 'Coastal海边绘画工作室'.repeat(8)
    await page.route(me, route => route.fulfill({ json: { ...profile, display_name: name } }))
    await page.route(me, route => route.fulfill({ json: { authenticated: false } }), { times: 1 })
    await page.goto('/workspace/')
    await expect(button(page, 'Sign in')).toBeVisible()
    const drawer = page.getByRole('dialog', { name: 'Navigation' })
    const nav = button(page, 'Navigation')
    await nav.tap()
    await expect(drawer.getByRole('link', { name: 'Main' })).toHaveAttribute('href', '/')
    await expect(drawer.getByRole('link', { name: 'Start' })).toHaveAttribute('href', '/start/')
    await button(page, 'Close').tap()
    await expect(nav).toBeFocused()
    await page.reload()
    const user = button(page, 'User menu')
    const header = page.locator('main header')
    await expect(header).toHaveCSS('position', 'sticky')
    await user.tap()
    const menu = page.getByRole('menu')
    await expect(menu.getByText(name)).toBeVisible()
    expect(await menu.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    await menu.getByRole('menuitem', { name: 'Workspace settings' }).tap()
    await expect(menu).toHaveCount(0)
    await page.getByRole('radio', { name: 'Dark' }).tap()
    await page.getByRole('radio', { name: 'Compact' }).tap()
    await expect(page.getByRole('main')).toHaveCSS('color-scheme', 'dark')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.goBack()
    await expect(user).toBeVisible()
    await expect(header).toHaveCSS('position', 'static')
    for (const width of [390, 840, 841, 960, 1440]) {
      await page.setViewportSize({ width, height: 400 })
      await expect(page.getByRole('complementary')).toHaveCount(width > 840 ? 1 : 0)
      await expect(page.getByRole('main').getByRole('link')).toBeVisible()
      expect(
        await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.scrollHeight,
        ]),
      ).toEqual([width, 400])
      if (width === 840) {
        await nav.tap()
        await expect(drawer).toBeVisible()
        await page.touchscreen.tap(700, 200)
        await expect(drawer).toHaveCount(0)
        await nav.tap()
        await expect(drawer).toBeVisible()
      }
      if (width === 841) {
        await expect(drawer).toHaveCount(0)
        await expect(page.locator('[data-base-ui-inert]')).toHaveCount(0)
        await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden')
        await user.tap()
        await expect(menu).toBeVisible()
        await page.keyboard.press('Escape')
      }
    }
  })
})

test('settings share device preferences, validate stored values and reset only their category', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('gofurry.cookieNotice', 'seen')
    localStorage.setItem('gofurry.workspace.lab.browseMode', 'untouched')
    for (const name of ['view', 'thumbnailSize', 'folderSort', 'imageSort', 'pageSize', 'browseMode']) {
      const key = 'gofurry.workspace.gallery.' + name
      if (!localStorage.getItem(key)) localStorage.setItem(key, 'bad')
    }
  })
  await page.route(me, r => r.fulfill({ json: profile }))
  const traffic: string[] = []
  page.on('request', req => {
    if (req.url().includes('/api/v1/gallery/')) traffic.push(new URL(req.url()).pathname)
  })
  await page.goto('/workspace/')
  const radio = (name: string) => page.getByRole('radio', { name, exact: true })
  const link = (name: string) => page.getByRole('link', { name, exact: true })
  await link('Workspace settings').press('Enter')
  await expect(page.getByRole('heading', { name: 'General' })).toBeFocused()
  await radio('Dark').click()
  await radio('Pinned').click()
  await link('Private gallery').click()
  await expect(page).toHaveURL('/workspace/settings/gallery/')
  await expect(radio('Pagination')).toBeChecked()
  await expect(radio('48')).toBeChecked()
  const restore = page.locator('main header').getByRole('button', { name: 'Restore defaults' })
  await expect(restore).toBeDisabled()
  await radio('Continuous scrolling').click()
  await expect(radio('48')).toHaveCount(0)
  await radio('Pagination').click()
  await expect(radio('48')).toBeChecked()
  for (const name of ['96', 'List', 'Large', 'On hover']) await radio(name).click()
  for (const [field, value] of [
    ['Upload metadata', 'Clear all metadata'],
    ['Folder order', 'Name descending'],
    ['Image order', 'Oldest first'],
  ]) {
    await page.getByRole('combobox', { name: field }).click()
    await page.getByRole('option', { name: value }).click()
  }
  await page.reload()
  await expect(radio('96')).toBeChecked()
  await expect(radio('On hover')).toBeChecked()
  await expect(page.getByRole('combobox', { name: 'Upload metadata' })).toContainText('Clear all metadata')
  for (const width of [1920, 1440, 1280, 960, 841, 840, 390, 320]) {
    await page.setViewportSize({ width, height: 560 })
    await expect(page.getByRole('complementary')).toHaveCount(width > 840 ? 1 : 0)
    await expect
      .poll(() =>
        page.evaluate(() =>
          [
            document.documentElement,
            ...document.querySelectorAll('main [role=region],main [role=radiogroup]'),
          ]
            .filter(el => el.scrollWidth > el.clientWidth)
            .map(el => [innerWidth, el.getAttribute('aria-label'), el.clientWidth, el.scrollWidth]),
        ),
      )
      .toEqual([])
  }
  await page.setViewportSize({ width: 1280, height: 820 })
  expect(traffic).toEqual([])
  await link('Back to overview').click()
  await page.getByRole('main').getByRole('link').click()
  await expect(button(page, 'List view')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /Sort by.*Oldest first/ })).toBeVisible()
  await button(page, 'Grid view').click()
  await button(page, 'Thumbnail size').click()
  await expect(radio('Large')).toBeChecked()
  await page.keyboard.press('Escape')
  await page.goBack()
  await page.goBack()
  await expect(radio('Grid')).toBeChecked()
  await restore.click()
  await expect(radio('Pagination')).toBeChecked()
  await expect(radio('Medium')).toBeChecked()
  await expect(radio('Manual')).toBeChecked()
  await expect(page.getByRole('combobox', { name: 'Upload metadata' })).toContainText('Keep original information')
  await link('General').click()
  await expect(radio('Pinned')).toBeChecked()
  await expect(radio('Dark')).toBeChecked()
  await restore.click()
  await expect(radio('System')).toBeChecked()
  await expect(radio('Compact')).toBeChecked()
  expect(await page.evaluate(() => localStorage.getItem('gofurry.workspace.lab.browseMode'))).toBe(
    'untouched',
  )
})

test('storage sign-in, retry and account replacement only request the summary', async ({ page }) => {
  let signed = false,
    account = profile,
    attempts = 0
  const target = '/workspace/settings/storage/'
  const traffic: string[] = []
  await page.addInitScript(() => {
    localStorage.setItem('gofurry.cookieNotice', 'seen')
    localStorage.setItem('gofurry.workspace.gallery.imageSort', 'oldest')
  })
  await page.route(me, r => r.fulfill({ json: signed ? account : { authenticated: false } }))
  await page.route('**/api/v1/auth/login?*', route => {
    expect(new URL(route.request().url()).searchParams.get('return_to')).toBe(target)
    signed = true
    return route.fulfill({ status: 302, headers: { Location: target } })
  })
  page.on('request', req => {
    if (req.url().includes('/api/v1/gallery/')) traffic.push(new URL(req.url()).pathname.split('/').at(-1)!)
  })
  await page.route('**/gallery/storage?summary=true', r => {
    expect(r.request().headers()['x-gofurry-session']).toBe(account.session_tag)
    if (++attempts === 1) return r.fulfill({ status: 503 })
    return r.fulfill({
      json: {
        limit_bytes: 2e9,
        used_bytes: 2.02e9,
        weekly_bytes: 10e9,
        weekly_files: 2000,
        uploaded_bytes: 250e6,
        uploaded_files: 25,
        pending_bytes: 1500000,
        pending_files: 1,
        protected_bytes: 50e6,
        protected_limit: 2e9,
        protected_files: 3,
        next_reset: '2030-01-07T00:00:00Z',
        over_since: '2026-12-28T00:00:00Z',
        reserved_bytes: 1500000,
        available_bytes: 0,
        total_count: attempts === 2 ? 1234 : 2,
        total_bytes: 50e6,
        folder_count: 33,
        tag_count: 75,
      },
    })
  })
  await page.goto(target)
  await button(page, 'Sign in').click()
  await expect(page).toHaveURL(target)
  await button(page, 'Retry').click()
  const main = page.getByRole('main')
  for (const value of [
    '2.02 GB / 2 GB',
    '9.75 GB / 10 GB',
    '1,974 / 2,000',
    'Next reset',
    '50 MB / 2 GB',
    '1.5 MB',
    '0 byte',
    '1,234',
    '50 MB',
    '33',
    '75',
    'Over capacity',
  ])
    await expect(main).toContainText(value)
  account = { ...profile, session_tag: 'second', uid: 12345678 }
  await page.evaluate(() => {
    const bus = new BroadcastChannel('gf-account')
    bus.postMessage('session')
    bus.close()
  })
  await expect.poll(() => attempts).toBe(3)
  await expect(main).not.toContainText('1,234')
  expect(traffic).toEqual(['storage', 'storage', 'storage'])
  await expect(main.getByRole('meter',{name:'Remaining upload volume'})).toHaveAttribute('aria-valuenow','9748500000')
  await expect(main.getByRole('meter',{name:'Remaining uploads'})).toHaveAttribute('aria-valuenow','1974')
  await expect(main.getByRole('link')).toHaveCount(0)
  await expect(main.getByRole('button', { name: 'Restore defaults' })).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('gofurry.workspace.gallery.imageSort'))).toBe(
    'oldest',
  )
  await page.getByRole('link', { name: 'Data management' }).click()
  await expect(main.getByText('Over storage limit')).toBeVisible()
  await expect(main.getByRole('link',{name:'Manage protected images'})).toHaveCount(0)
  await expect(main.getByRole('meter',{name:'Protected storage'})).toHaveAttribute('aria-valuenow','50000000')
  await expect(main.getByRole('button', { name: 'Restore defaults' })).toHaveCount(0)
})

test.describe('device settings on touch', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 768 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  })
  test('protected meter and direct protected scope work on touch in Chinese', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gofurry.cookieNotice', 'seen')
      localStorage.setItem('gofurry.workspace.locale', 'zh')
    })
    await page.route(me, r => r.fulfill({ json: profile }))
    await page.route('**/gallery/storage?summary=true', r =>
      r.fulfill({
        json: {
          limit_bytes: 50e9,
          used_bytes: 2e9,
          protected_limit: 2e9,
          protected_bytes: 2e9,
          protected_files: 40,
        },
      }),
    )
    await page.goto('/workspace/settings/data/')
    await expect(page.getByRole('main')).toContainText('2 GB / 2 GB')
    await expect(page.getByRole('main')).not.toContainText('存储空间已超额')
    const images = page.waitForRequest(r => r.url().includes('/gallery/images?'))
    await expect(page.getByRole('link',{name:'管理优先保留的图片'})).toHaveCount(0)
    await expect(page.getByRole('meter',{name:'已保护容量'})).toHaveAttribute('aria-valuenow','2000000000')
    await page.goto('/workspace/gallery/?protected=true')
    expect(new URL((await images).url()).searchParams.get('protected')).toBe('true')
    await expect(page.getByRole('main')).toContainText('仅显示优先保留的图片')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
  test('mobile navigation and in-memory gallery settings survive denied local storage', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Blocked', 'SecurityError')
        },
      }),
    )
    await page.route(me, r => r.fulfill({ json: profile }))
    await page.goto('/workspace/')
    await button(page, 'Got it').tap()
    const visit = async (name: string) => {
      await button(page, 'Navigation').tap()
      const dialog = page.getByRole('dialog', { name: 'Navigation' })
      await dialog.getByRole('link', { name }).tap()
      await expect(dialog).toHaveCount(0)
    }
    await visit('Workspace settings')
    await visit('Private gallery')
    await page.getByRole('radio', { name: 'Pagination' }).tap()
    await page.getByRole('radio', { name: '24' }).tap()
    await visit('General')
    await page.getByRole('radio', { name: '简体中文' }).tap()
    await page.goBack()
    await expect(page.getByRole('radio', { name: '分页浏览' })).toBeChecked()
    await expect(page.getByRole('radio', { name: '24' })).toBeChecked()
    await page.setViewportSize({ width: 812, height: 375 })
    await button(page, '恢复默认').tap()
    await expect(page.getByRole('radio', { name: '分页浏览' })).toBeChecked()
    await expect(page.getByRole('radio', { name: '48' })).toBeChecked()
  })
})

test('trash keeps owner-only previews, folder navigation, restore and a guarded purge', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 820 })
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.route(me, r => r.fulfill({ json: profile }))
  const folder = {
    id: 'one',
    name: '旅行',
    kind: 'folder',
    path: [],
    trash_id: 'batch',
    deleted_at: '2026-12-23T00:00:00Z',
  }
  const photo = {
    ...folder,
    kind: 'image',
    id: 'two',
    content_id: 'new',
    name: '海边.png',
    path: [folder],
    protected: true,
    bytes: 45,
  }
  const operations: string[] = []
  let restored = false,
    empty = false,
    renewed = 0
  await page.route('**/gallery/images/manifest', r => {
    const req = r.request().postDataJSON()
    expect(req.scope).toBe('trash')
    expect(req.thumbnails).toBe(true)
    const items = empty ? [] : req.parent_id ? (restored ? [] : [photo]) : [folder]
    const thumbnails = { new: { url: 'https://edge-dev.gofurry.com/v1/gallery/expired/thumbnail' } }
    return r.fulfill({ json: { items, thumbnails } })
  })
  await page.route('**/gallery/images/two/access?*', r => {
    renewed++
    const qp = new URL(r.request().url()).searchParams
    expect(qp.get('scope')).toBe('trash')
    expect(qp.get('content_id')).toBe('new')
    return r.fulfill({ json: { url: 'https://edge-dev.gofurry.com/v1/gallery/new/thumbnail' } })
  })
  await page.route('https://edge-dev.gofurry.com/**', r =>
    r.fulfill({ path: '../../services/edge/tests/images/still.png' }),
  )
  let expired = 0
  await page.route('**/v1/gallery/expired/thumbnail', r => {
    expired++
    return r.fulfill({ status: 403 })
  })
  await page.route('**/gallery/images/lifecycle', r => {
    const req = r.request().postDataJSON()
    if (req.preview)
      return r.fulfill({ json: { snapshot: 'bound', folders: 1, image_count: 0, protected: 0, bytes: 0 } })
    operations.push(req.action)
    if (req.action === 'restore') {
      expect(req.image_ids).toEqual(['two'])
      restored = true
    }
    if (req.action === 'empty') {
      expect(req.snapshot).toBe('bound')
      empty = true
    }
    return r.fulfill({ json: {} })
  })
  await page.goto('/workspace/trash/')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: /^旅行/ }).click()
  await expect(main.getByText('海边.png')).toBeVisible()
  await expect
    .poll(() => main.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0)
  expect([expired, renewed]).toEqual([1, 1])
  await main.getByRole('checkbox', { name: '海边.png' }).check()
  await button(page, 'Restore').click()
  await expect(main.getByText('No items')).toBeVisible()
  await main.getByRole('link', { name: 'Trash' }).click()
  await button(page, 'Empty trash').click()
  await expect(page.getByRole('alertdialog')).toContainText('cannot be undone')
  await expect(page.getByRole('alertdialog').getByRole('button', { name: 'Empty trash' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(operations).toEqual(['restore'])
  await button(page, 'Empty trash').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Empty trash' }).click()
  await expect(main.getByText('Trash is empty')).toBeVisible()
  await expect(main.getByRole('searchbox')).toHaveCount(0)
  await expect(main.getByRole('button')).toHaveCount(0)
  const blank = (await main.getByText('Trash is empty').boundingBox())!
  expect(blank.y).toBeGreaterThan(300)
  expect(operations).toEqual(['restore', 'empty'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('weekly meters drain, protection fills and metadata export excludes trash by default', async ({
  page,
}) => {
  await page.route(me, r => r.fulfill({ json: profile }))
  const summary = {
    limit_bytes: 2e9,
    used_bytes: 0,
    reserved_bytes: 0,
    available_bytes: 2e9,
    trash_count: 0,
    weekly_bytes: 1e10,
    weekly_files: 2000,
    uploaded_bytes: 0,
    uploaded_files: 0,
    pending_bytes: 0,
    pending_files: 0,
    protected_bytes: 0,
    protected_limit: 2e9,
    protected_files: 0,
    next_reset: '2030-01-07T00:00:00Z',
    total_count: 0,
    folder_count: 0,
    total_bytes: 0,
    tag_count: 0,
  }
  await page.route('**/gallery/storage?summary=true', r => r.fulfill({ json: summary }))
  await page.goto('/workspace/settings/storage/')
  const meter = (name: string) => page.getByRole('meter', { name, exact: true })
  await expect(meter('Remaining upload volume')).toHaveAttribute('aria-valuenow', '10000000000')
  await expect(meter('Remaining uploads')).toHaveAttribute('data-tone', 'normal')
  await expect(meter('Protected storage')).toHaveAttribute('aria-valuenow', '0')
  Object.assign(summary, {
    uploaded_bytes: 1e10 - 1,
    pending_bytes: 1,
    uploaded_files: 2001,
    protected_bytes: 1e9,
  })
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(meter('Remaining upload volume')).toHaveAttribute('aria-valuenow', '0')
  await expect(meter('Remaining uploads')).toHaveAttribute('aria-valuenow', '0')
  await expect(meter('Protected storage')).toHaveAttribute('aria-valuenow', '1000000000')
  await page.route('**/gallery/images/manifest', r => {
    expect(r.request().postDataJSON()).toEqual({ scope: 'all', include_trash: false })
    return r.fulfill({
      json: {
        count: 1,
        bytes: 3,
        items: [{ kind: 'image', path: [], id: 'one', name: '山.jpg', bytes: 3, content_id: 'c' }],
      },
    })
  })
  await page.goto('/workspace/settings/data/')
  await button(page, 'Export metadata only').click()
  const file = page.waitForEvent('download')
  await button(page, 'Download JSON').click()
  const download = await file
  expect(download.suggestedFilename()).toBe('manifest-0001.json')
  const { readFile } = await import('node:fs/promises')
  const json = JSON.parse(await readFile(await download.path(), 'utf8'))
  expect(json[0].export_path).toBe('山~one.jpg')
  await expect(page.getByRole('dialog').getByRole('status')).not.toContainText('3 B')
})

test('directory export cancels, resumes the failed entry and stops on a changed manifest', async ({
  page,
}) => {
  await page.route(me, r => r.fulfill({ json: profile }))
  await page.route('**/gallery/storage?summary=true', r =>
    r.fulfill({ json: { protected_bytes: 0, protected_files: 0, protected_limit: 2e9 } }),
  )
  await page.addInitScript(() => {
    const saved: string[] = []
    const directory = {
      getDirectoryHandle: async () => directory,
      getFileHandle: async (name: string) => ({
        createWritable: async () => ({
          write: async (data: Uint8Array) => {
            if (!data.length) throw Error('empty chunk')
          },
          close: async () => saved.push(name),
          abort: async () => {},
        }),
      }),
    }
    Object.assign(window, { showDirectoryPicker: async () => directory, saved })
  })
  const entry = (id: string) => ({
    kind: 'image',
    id,
    name: id + '.jpg',
    content_id: 'v-' + id,
    bytes: 3,
    path: [],
  })
  await page.route('**/gallery/images/manifest', r => {
    const data = r.request().postDataJSON()
    expect(data.include_trash).toBe(true)
    return r.fulfill({
      json: data.after
        ? { revision: '2', items: [entry('c')] }
        : { count: 3, bytes: 9, revision: '1', items: [entry('a'), entry('b')], next: 'b' },
    })
  })
  const grants: string[] = []
  await page.route('**/images/*/access?*', r => {
    const id = new URL(r.request().url()).pathname.split('/')[5]
    grants.push(id)
    return r.fulfill({ json: { url: 'https://edge-dev.gofurry.com/v1/gallery/' + id + '/original' } })
  })
  let release!: () => void
  const hold = new Promise<void>(resolve => (release = resolve))
  await page.route('https://edge-dev.gofurry.com/**', async r => {
    if (grants.length === 2) await hold
    return r.fulfill({ body: Buffer.from([1, 2, 3]), headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await page.goto('/workspace/settings/data/')
  await page.getByRole('checkbox', { name: 'Include trash' }).check()
  await button(page, 'Export all data').click()
  await button(page, 'Save to folder').click()
  await expect.poll(() => grants).toEqual(['a', 'b'])
  await button(page, 'Stop').click()
  release()
  await button(page, 'Resume').click()
  await expect(page.getByRole('alert')).toContainText('Export interrupted')
  expect(grants).toEqual(['a', 'b', 'b'])
  expect(await page.evaluate(() => Reflect.get(window, 'saved'))).toEqual([
    'a~a.jpg',
    'b~b.jpg',
    'manifest-0001.json',
  ])
})

test('overage view exposes the current plan without enabling removal', async ({ page }) => {
  await page.route(me, r => r.fulfill({ json: profile }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  let protectedImage = false
  await page.route('**/gallery/storage?summary=true', r =>
    r.fulfill({
      json: {
        protected_bytes: protectedImage ? 123 : 0,
        protected_files: protectedImage ? 1 : 0,
        protected_limit: 2e9,
        used_bytes: 2e9 + 1,
        limit_bytes: 2e9,
        over_since: '2026-01-01T00:00:00Z',
        pending_phase: true,
        notice_day: 203,
        earliest_review: '2026-09-30T00:00:00Z',
        plan_count: protectedImage ? 0 : 1,
        plan_bytes: 123,
      },
    }),
  )
  await page.route('**/gallery/images/manifest', r =>
    r.fulfill({
      json: {
        items: protectedImage
          ? []
          : [
              {
                id: 'original',
                content_id: 'new',
                kind: 'image',
                path: [],
                name: '冬.png',
                bytes: 123,
                pending_since: '2026-08-01T00:00:00Z',
              },
            ],
      },
    }),
  )
  await page.route('**/gallery/images/protection', r => {
    expect(r.request().postDataJSON()).toMatchObject({ protected: true, image_ids: ['original'] })
    protectedImage = true
    return r.fulfill({ json: { changed: 1 } })
  })
  await page.goto('/workspace/settings/data/')
  await expect(page.getByText(/Automatic removal is off/)).toBeVisible()
  await button(page, 'View affected images').click()
  await page.getByRole('checkbox', { name: '冬.png' }).check()
  await button(page, 'Protect').click()
  await expect(button(page, 'View affected images')).toHaveCount(0)
  await expect(page.getByRole('meter', { name: 'Protected storage' })).toHaveAttribute('aria-valuenow', '123')
})

test('trash header sorts by deletion, preserves empty searches and fits the content width', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.route(me, r => r.fulfill({ json: profile }))
  const requests: boolean[] = []
  await page.route('**/gallery/images/manifest', r => {
    const { descending, search } = r.request().postDataJSON()
    requests.push(descending)
    const items = search ? [] : [{ kind: 'folder', id: 'one', name: 'Travel', path: [] }]
    return r.fulfill({ json: { items, folders: items.length, count: 0 } })
  })
  await page.goto('/workspace/trash/')
  const main = page.getByRole('main')
  const search = main.getByRole('searchbox')
  const sort = main.getByRole('button', { name: /^Sort by/ })
  const empty = button(page, 'Empty trash')
  await expect(sort).toHaveAccessibleName('Sort by · Most recently deleted')
  expect(requests.at(-1)).toBe(true)
  const background = () => sort.evaluate(el => getComputedStyle(el).backgroundColor)
  for (const width of [960, 1440]) {
    await page.setViewportSize({ width, height: 720 })
    await page.emulateMedia({ colorScheme: width === 960 ? 'light' : 'dark' })
    for (const name of ['Collapse sidebar', 'Expand sidebar']) {
      const title = (await main.getByRole('heading', { name: 'Trash' }).boundingBox())!
      const input = (await search.boundingBox())!
      expect(input.width).toBeGreaterThan(120)
      for (const item of [search, sort, empty]) {
        const box = (await item.boundingBox())!
        expect(Math.abs(box.y + box.height / 2 - title.y - title.height / 2)).toBeLessThan(2)
        expect(box.x + box.width).toBeLessThan(width)
      }
      await button(page, name).click()
      await expect(page.getByRole('complementary')).toHaveCSS(
        'width',
        name.startsWith('Collapse') ? '56px' : '248px',
      )
    }
    const normal = await background()
    await sort.hover()
    await expect.poll(background).not.toBe(normal)
    await search.focus()
    await page.keyboard.press('Tab')
    await expect(sort).toBeFocused()
    expect(await sort.evaluate(el => el.matches(':focus-visible'))).toBe(true)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitemradio', { name: 'Most recently deleted' })).toBeChecked()
    await page.keyboard.press('Escape')
    await expect(sort).toBeFocused()
  }
  await sort.click()
  await page.getByRole('menuitemradio', { name: 'Oldest deleted' }).click()
  await expect.poll(() => requests.at(-1)).toBe(false)
  await expect(sort).toHaveAccessibleName('Sort by · Oldest deleted')
  await search.fill('not found')
  await expect(main.getByText('No matching items')).toBeVisible()
  await expect(search).toBeFocused()
  await button(page, 'Clear search').click()
  await expect(search).toBeFocused()
  await expect(main.getByText('Travel')).toBeVisible()
  for (const width of [520, 390, 320]) {
    await page.setViewportSize({ width, height: 720 })
    expect((await search.boundingBox())!.width).toBeGreaterThan(50)
    expect(await main.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
})

test('albums and private links share a compact navigation and produce a local QR', async ({page})=>{
 await page.route(me,r=>r.fulfill({json:profile}))
 await page.addInitScript(()=>localStorage.setItem('gofurry.cookieNotice','seen'))
 const id='018e8771-f56b-7000-8000-000000000002'
 const album={id,version:1,name:'Winter trip',total:3,updated_at:new Date().toISOString()}
 await page.route('**/api/v1/gallery/albums',r=>r.fulfill({json:{albums:[album],limit:20}}))
 let creates=0
 await page.route('**/api/v1/gallery/shares',r=>{
 const body=r.request().postDataJSON()
 if(body.action==='list')return r.fulfill({json:{links:[{...body,id,kind:'album',title:'Winter trip',total:3,status:'active',download:'view',visits:1,downloads:0,version:2}],used:1,limit:50,max:100}})
 expect(body.target).toBe(id)
 expect(body.sync).toBe(true)
 expect(body.options).not.toHaveProperty('nsfw')
 expect(body.options).toMatchObject({download:'view',allow_save:false,identity_visible:false,names:false,credits:false,strip:true})
 creates++
 return r.fulfill({json:{id:'00000000-0000-7000-8000-00000000abcd',slug:'a'.repeat(52),expires:null}})
 })
 await page.goto('/workspace/albums/')
 await page.getByRole('link',{name:'Winter trip'}).click()
 await expect(page.getByRole('heading',{name:/Winter trip/})).toBeVisible()
 await button(page,'Album actions').click()
 await page.getByRole('menuitem',{name:'Share album'}).click()
 const dialog=page.getByRole('dialog')
 await expect(dialog.getByRole('combobox',{name:'Highest content rating'})).toHaveCount(0)
 await dialog.getByRole('button',{name:'Create link'}).click()
 await expect(dialog.locator('canvas')).toBeVisible()
 expect(creates).toBe(1)
 await page.keyboard.press('Escape')
 await page.getByRole('link',{name:'Shared links'}).click()
 await expect(page.getByText('Winter trip')).toBeVisible()
})

test('private visitor SSR and password challenge never preload media',async({page})=>{
 let count=0
 await page.route('**/shared-access',r=>{
 const {password}=r.request().postDataJSON()
 return r.fulfill({json:password==='correct'?{items:[],total:0,download:'view',title:'Garden'}:{gate:password?'wrong':'password'}})
 })
 page.on('request',r=>{if(r.url().includes('shared-media'))count++})
 const doc=await page.goto('/s/'+'a'.repeat(52))
 expect(doc?.headers()['cache-control']).toContain('no-store')
 expect(doc?.headers()['referrer-policy']).toBe('no-referrer')
 expect(doc?.headers()['x-robots-tag']).toContain('noindex')
 expect(await doc!.text()).not.toContain('Garden')
 await expect(page.getByLabel('Password',{exact:true})).toBeVisible()
 await expect(page.locator('main [role="alert"]')).toHaveCount(0)
 await page.getByLabel('Password',{exact:true}).fill('incorrect')
 await button(page,'Continue').click()
 await expect(page.getByText('Incorrect password.')).toBeVisible()
 await page.getByLabel('Password',{exact:true}).fill('correct')
 await button(page,'Continue').click()
 await expect(page.getByText('Garden')).toBeVisible()
 expect(count).toBe(0)
 expect(page.url()).not.toContain('correct')
})

test('album and link tools stay inside the work area across sidebar widths', async ({ page }) => {
  await page.route(me, r => r.fulfill({ json: profile }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  const title = '夏日山海 Summer '.repeat(7)
  const id = '018e8771-f56b-7000-8000-000000000002'
  const record = { id, name: title, title, status: 'active', version: 1, total: 4, kind: 'album',
    updated_at: new Date().toISOString(), description: '旅途 '.repeat(72), download: 'original',
    expires: '2030-01-02T12:00:00Z', locked: true, visits: 123456, downloads: 1234, slug: 'd'.repeat(52) }
  await page.route('**/gallery/albums', r => r.fulfill({ json: { albums: [record], limit: 20 } }))
  await page.route('**/gallery/shares', r => r.fulfill({ json: { links: [record], limit: 50, used: 1 } }))
  for (const path of ['albums/' + id, 'shares']) {
    await page.goto('/workspace/' + path + '/')
    const main = page.getByRole('main')
    const action = path === 'shares' ? button(page, 'Copy link') : button(page, 'Album actions')
    await expect(action).toBeVisible()
    for (const width of [1440, 1024, 960, 768, 390, 360]) {
      await page.setViewportSize({ width, height: 800 })
      await expect.poll(() => main.evaluate(el =>
        [document.documentElement, el, ...el.querySelectorAll('header, [role="region"], [role="listitem"]')]
          .every(row => row.scrollWidth <= row.clientWidth + 1))).toBe(true)
      if (path !== 'shares' && width <= 390) {
        await expect.poll(async () => {
          const add = await page.getByRole('group', { name: 'Album tools' })
            .getByRole('button', { name: 'Add from library' }).boundingBox()
          const gear = await action.boundingBox()
          return add && gear && Math.abs(add.y - gear.y) < 6
        }).toBe(true)
      }
      await expect.poll(() => action.evaluate(el => {
        const box = el.getBoundingClientRect(), area = el.closest('main')!.getBoundingClientRect()
        return box.x >= area.x && box.right < Math.min(innerWidth, area.right)
      })).toBe(true)
    }
  }
  await page.getByRole('button', { name: /^Link actions/ }).click()
  await page.getByRole('menuitem', { name: 'Link and QR code' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('textbox')).toHaveValue(new URL('/s/' + record.slug, page.url()).href)
  await expect(dialog.getByText('Manage links')).toHaveCount(0)
  await expect(dialog.locator('canvas')).toBeVisible()
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('visitor access distinguishes terminal states from a recoverable network failure', async ({ page }) => {
  let gate = 'expired'
  await page.route(me, r => r.fulfill({ json: { authenticated: false } }))
  await page.route('**/shared-access', r => gate ? r.fulfill({ json: { gate } }) : r.abort())
  for (const value of ['expired', 'paused', 'revoked', 'missing', '']) {
    gate = value
    await page.goto('/s/' + 'a'.repeat(52))
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(button(page, 'Retry')).toHaveCount(value ? 0 : 1)
    await expect(page.locator('[data-photo]')).toHaveCount(0)
  }
  gate = 'expired'
  await button(page, 'Retry').click()
  await expect(page.getByText('This link has expired.')).toBeVisible()
})

test('visitor selection covers later pages and single view never exposes private controls', async ({ page }) => {
  await page.route(me, r => r.fulfill({ json: { authenticated: false } }))
  const photos = Array.from({ length: 41 }, (_, i) => ({
    id: String(i), width: 180, height: 120, path: null, grant: 'photo', mime: 'image/png', bytes: 32,
  }))
  let single = false
  const requests: string[] = []
  await page.route('**/shared-access', r => {
    const { action, asset, page = 0 } = r.request().postDataJSON()
    if (action === 'download') requests.push(asset)
    const list = single ? photos.slice(0, 1) : photos
    return r.fulfill({ json: { title: 'Forest', total: list.length,
      items: asset ? list.filter(i => i.id === asset) : list.slice(page * 36, page * 36 + 36),
      download: single ? 'view' : 'preview', bulk: !single, endpoint: '/shared-media' } })
  })
  await page.route('**/shared-media', r => r.fulfill({ path: '../../services/edge/tests/images/still.png' }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/s/' + 'a'.repeat(52))
  await expect(page.locator('[data-loaded]')).toHaveAttribute('data-loaded','36')
  expect(await page.locator('[data-photo]').count()).toBeLessThan(36)
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  await button(page, 'Select').click()
  await expect(button(page, 'Download selected')).toBeDisabled()
  await button(page, 'Select all').click()
  await expect(page.getByText('Selected 41 / 41')).toBeVisible()
  await button(page, 'Deselect all').click()
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight))
  await page.locator('[data-photo="40"]').click()
  await expect(page.locator('[data-photo="40"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-photo="39"]')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('article:has([data-photo="40"])')).toHaveCSS('outline-style', 'none')
  await expect(page.locator('article:has([data-photo="39"]) img')).toHaveCSS('opacity', '1')
  await button(page, 'Download selected').click()
  await expect.poll(() => requests).toEqual(['40'])
  await button(page, 'Exit selection').click()
  const last = page.locator('[data-photo="40"]')
  await last.click()
  await expect(page.getByText('41 / 41')).toBeVisible()
  await expect(button(page, 'Back')).toBeVisible()
  await expect(button(page, 'Save to my gallery')).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByText('40 / 41')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(last).toBeInViewport()
  single = true
  await page.goto('/s/' + 'b'.repeat(52))
  await expect(button(page, 'Zoom in')).toBeVisible()
  await expect(page.getByText('1 / 1')).toHaveCount(0)
  const image = page.locator('img[src^="blob:"]').first()
  await expect(image).toBeVisible()
  const source = await image.getAttribute('src')
  await button(page, 'Zoom in').click()
  await button(page, 'Fit to window').click()
  await button(page, 'Enter web fullscreen').click()
  await expect(button(page, 'Exit web fullscreen')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Enter web fullscreen')).toBeVisible()
  await expect(image).toHaveAttribute('src', source!)
  await expect(page.getByText(/report this photo|cookie|original file/i)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /download|save|select|inspector|delete/i })).toHaveCount(0)
})

test('visitor preview pages on demand and returns through fullscreen to the original tile', async ({ page }) => {
  await page.route(me, r => r.fulfill({ json: { authenticated: false } }))
  const items = Array.from({ length: 40 }, (_, n) => ({
    id: String(n), name: 'Photo ' + n, path: ['Private'], width: n % 2 ? 120 : 180,
    height: 120, grant: 'preview', mime: 'image/png', bytes: 32,
  }))
  const pages: number[] = []
  const downloads: string[] = []
  await page.route('**/shared-access', r => {
    const { action, asset, page = 0 } = r.request().postDataJSON()
    if (action === 'page') pages.push(page)
    if (action === 'download') downloads.push(asset)
    return r.fulfill({ json: {
      title: 'Hills'.repeat(24), total: items.length, download: 'preview', save: true, bulk: false,
      items: asset ? items.filter(item => item.id === asset) : items.slice(page * 36, page * 36 + 36),
      endpoint: '/shared-media',
    } })
  })
  await page.route('**/shared-media', r => r.fulfill({ path: '../../services/edge/tests/images/still.png' }))
  await page.setViewportSize({ width: 390, height: 740 })
  await page.goto('/s/' + 'f'.repeat(52))
  const grid = page.locator('[data-loaded]')
  const first = page.locator('[data-photo="0"]')
  await expect(first).toBeVisible()
  await expect(grid).toHaveCSS('gap', '4px')
  await expect(grid.locator('article').first()).toHaveCSS('border-radius', '2px')
  await expect(grid.locator('small')).toHaveCount(0)
  await first.click()
  await expect(button(page, 'Back')).toBeVisible()
  await expect(button(page, 'Save to my gallery')).toBeVisible()
  await expect(button(page, 'Download preview')).toHaveText('')
  for (let i = 1; i < 36; i++) await page.keyboard.press('ArrowRight')
  await expect(page.getByText('36 / 40')).toBeVisible()
  expect(await button(page, 'Back').evaluate(el => el.nextElementSibling?.textContent)).toBe('Save to my gallery')
  await page.setViewportSize({ width: 320, height: 740 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const back = (await button(page, 'Back').boundingBox())!
  const save = (await button(page, 'Save to my gallery').boundingBox())!
  expect(back.x + back.width).toBeLessThanOrEqual(save.x)
  expect(back.y + back.height / 2).toBeCloseTo(save.y + save.height / 2)
  await page.setViewportSize({ width: 390, height: 740 })
  expect(pages).toEqual([])
  await button(page, 'Next').click()
  await expect(page.getByText('37 / 40')).toBeVisible()
  expect(pages).toEqual([1])
  await button(page, 'Download preview').click()
  await expect.poll(() => downloads).toEqual(['36'])
  await button(page, 'Enter web fullscreen').click()
  await button(page, 'Previous').click()
  await expect(page.getByText('36 / 40')).toBeVisible()
  await page.goBack()
  await expect(button(page, 'Enter web fullscreen')).toBeVisible()
  await button(page, 'Back').click()
  await expect(first).toBeFocused()
  await expect(grid).toHaveAttribute('data-loaded', '40')
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const last = page.locator('[data-photo="39"]')
  await expect(last).toBeInViewport()
  const top = await page.evaluate(() => window.scrollY)
  for (const input of ['keyboard', 'browser']) {
    await last.click()
    await expect(page.getByText('40 / 40')).toBeVisible()
    if (input === 'keyboard') await page.keyboard.press('Escape')
    else await page.goBack()
    await expect(last).toBeFocused()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(top)
  }
  expect(pages).toEqual([1])
})

test('long collections scroll inside the shell through overlays, navigation and sidebar changes', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 955 })
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.route(me, r => r.fulfill({ json: profile }))
  const id = '018e8771-f56b-7000-8000-000000000002'
  const album = { id, name: 'Forest', total: 41, version: 1, updated_at: new Date().toISOString() }
  const links = Array.from({ length: 30 }, (_, i) => ({
    id: String(i), title: 'Forest ' + i, kind: 'album', total: 41, status: 'active', download: 'view',
    visits: 100, downloads: 0, version: 1, slug: String(i).padStart(52, '0'),
  }))
  const photos = Array.from({ length: album.total }, (_, i) => ({
    id: String(i), content_id: 'item-' + i, original_filename: i + '.png', tag_ids: [], folder_id: null,
    width: 64, height: 32, mime: 'image/png', bytes: 128, created_at: album.updated_at, updated_at: album.updated_at,
    thumbnail: { url: 'https://edge-dev.gofurry.com/v1/gallery/' + i, expires_at: '2030-01-01T00:00:00Z' },
  }))
  await page.route('https://edge-dev.gofurry.com/v1/gallery/*', r =>
    r.fulfill({ path: '../../services/edge/tests/images/still.png' }))
  await page.route('**/api/v1/gallery/images**', r => r.fulfill({ json: { images: photos, next_cursor: null } }))
  await page.route('**/api/v1/gallery/albums', r => r.fulfill({ json: { albums: [album], limit: 20 } }))
  await page.route('**/api/v1/gallery/shares', r =>
    r.fulfill({ json: { links, used: links.length, limit: 50 } }))
  const main = page.getByRole('main')
  const side = page.getByRole('complementary')
  const check = async () => {
    await expect.poll(() => page.evaluate(() => {
      const doc = document.scrollingElement!
      const header = document.querySelector('#root > header')!.getBoundingClientRect()
      const sidebar = document.querySelector('aside')!.getBoundingClientRect()
      const content = document.querySelector('main')!
      return [doc.scrollHeight - doc.clientHeight, doc.scrollWidth - doc.clientWidth,
        content.scrollWidth - content.clientWidth, window.scrollY, header.top, sidebar.top - header.bottom,
        sidebar.bottom - innerHeight].map(Math.abs)
    })).toEqual([0, 0, 0, 0, 0, 0, 0])
  }
  async function scrollList(view: typeof main) {
    const box = (await view.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -10000)
    await expect.poll(() => view.evaluate(el => el.scrollTop)).toBe(0)
    await check()
    const remaining = () => view.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)
    const distance = await remaining()
    expect(distance).toBeGreaterThan(box.height)
    await page.mouse.wheel(0, Math.floor(distance / 2))
    await expect.poll(remaining).toBeLessThan(distance)
    expect(await remaining()).toBeGreaterThan(0)
    await check()
    await page.mouse.wheel(0, 10000)
    await expect.poll(remaining).toBeLessThanOrEqual(1)
    await page.mouse.wheel(0, 1500)
    await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
    await check()
  }
  await page.goto('/workspace/shares/')
  await expect(main.getByRole('listitem')).toHaveCount(30)
  await scrollList(main)
  const menu = main.getByRole('button', { name: /^Link actions/ }).last()
  await menu.click()
  await page.getByRole('menuitem', { name: 'Link and QR code' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await check()
  await button(page, 'Collapse sidebar').click()
  await expect(side).toHaveAttribute('data-compact', 'true')
  await scrollList(main)
  await button(page, 'Expand sidebar').click()
  await expect(side).toHaveAttribute('data-compact', 'false')
  await check()
  await side.getByRole('link', { name: 'Albums', exact: true }).click()
  await main.getByRole('link', { name: album.name }).click()
  await expect(main.locator('[data-photo]').last()).toBeAttached()
  await scrollList(main.getByRole('region').first())
  await side.getByRole('link', { name: 'Shared links' }).click()
  await expect(main.getByRole('listitem')).toHaveCount(30)
  await check()
})

test('hidden gallery preference labels stay inside the settings scrollport', async ({ page }) => {
  await page.route(me, r => r.fulfill({ json: profile }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.goto('/workspace/settings/gallery/')
  const region = page.locator('main [role="region"]').first()
  for (const [width, height] of [[960, 450], [360, 800]]) {
    await page.setViewportSize({ width, height })
    await expect(page.getByRole('combobox', { name: 'Image order' })).toBeAttached()
    const remaining = () => region.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)
    await region.hover()
    await page.mouse.wheel(0, -3000)
    await expect.poll(remaining).toBeGreaterThan(10)
    await page.mouse.wheel(0, 3000)
    await expect.poll(remaining).toBeLessThanOrEqual(1)
    await page.mouse.wheel(0, 800)
    await expect.poll(() => page.evaluate(() => {
      const doc = document.scrollingElement!
      return [window.scrollY, doc.scrollHeight - doc.clientHeight, doc.scrollWidth - doc.clientWidth]
    })).toEqual([0, 0, 0])
  }
})

test('guest ZIPs retain earlier entries on 429 and stop before a revoked item', async ({ page }) => {
  test.setTimeout(90000)
  await page.route(me, r => r.fulfill({ json: { authenticated: false } }))
  const photos = Array.from({ length: 144 }, (_, i) => ({
    id: String(i), width: 64, height: 32, path: [], grant: 'photo', mime: 'image/png', bytes: 128,
  }))
  const accepted: string[] = []
  let attempts = 0
  let mode = 'rate'
  await page.route('**/shared-access', r => {
    const { action, asset, page: index = 0 } = r.request().postDataJSON()
    if (action === 'download') {
      if (mode === 'revoked') return r.fulfill({ json: { gate: 'revoked' } })
      if (mode === 'cancel' || (asset === '116' && !attempts++))
        return r.fulfill({ status: 429, headers: { 'Retry-After': mode === 'cancel' ? '60' : '1' } })
      accepted.push(asset)
    }
    return r.fulfill({ json: { title: 'Lake', total: photos.length, download: 'preview', bulk: true,
      items: asset ? [photos[Number(asset)]] : photos.slice(index * 36, index * 36 + 36), endpoint: '/shared-media' } })
  })
  await page.route('**/shared-media', r => r.fulfill({ path: '../../services/edge/tests/images/still.png' }))
  await page.goto('/s/' + 'b'.repeat(52))
  const downloads: string[] = []
  const entries: Promise<number>[] = []
  page.on('download', file => {
    downloads.push(file.suggestedFilename())
    entries.push(file.path().then(path => readFile(path)).then(bytes => bytes.readUInt16LE(bytes.length - 12)))
  })
  await button(page, 'Download all').click()
  await expect.poll(() => downloads, { timeout: 35000 }).toEqual(['GoFurry-1-100.zip'])
  const next = page.getByRole('button', { name: /^Next ZIP/ })
  await next.click()
  await expect(page.getByRole('status').filter({ hasText: 'Retrying in 1s' })).toBeVisible()
  await expect.poll(() => downloads, { timeout: 30000 }).toEqual(['GoFurry-1-100.zip', 'GoFurry-101-144.zip'])
  expect(await Promise.all(entries)).toEqual([100, 44])
  expect(accepted).toEqual(photos.map(p => p.id))
  mode = 'cancel'
  await button(page, 'Download all').click()
  await expect(page.getByText(/Retrying in 60s/)).toBeVisible()
  await button(page, 'Stop').click()
  mode = 'revoked'
  await page.getByRole('button', { name: /^Retry ZIP/ }).click()
  await expect(button(page, 'Download all')).toHaveCount(0)
  expect(downloads).toHaveLength(2)
})

test('expired links expose the recovery window and delete only their history', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.route(me, r => r.fulfill({ json: profile }))
  const current = { id: '1', title: 'Bay', kind: 'image', status: 'active', total: 1,
    version: 1, download: 'view', visits: 3, downloads: 0, slug: 'a'.repeat(52) }
  const expired = { ...current, id: '2', title: 'Park', status: 'expired', phase: 'paused',
    expires: '2026-02-01T08:00:00Z', recover_until: '2026-05-02T08:00:00Z' }
  let links = [current, expired, { ...current, id: '3', title: 'Walk', status: 'revoked' }]
  const writes: string[] = []
  await page.route('**/api/v1/gallery/shares', route => {
    const request = route.request().postDataJSON()
    if (request.action === 'list') return route.fulfill({ json: { links, used: 1, limit: 50 } })
    writes.push(request.action)
    expect(request).toMatchObject({ action: 'forget', version: 1, id: '2' })
    links = links.filter(l => l.id !== request.id)
    return route.fulfill({ json: { id: request.id } })
  })
  await page.goto('/workspace/shares/')
  const actions = (title: string) => button(page, 'Link actions · ' + title)
  await actions('Bay').click()
  await expect(page.getByRole('menuitem', { name: 'Delete record' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await actions('Walk').click()
  await expect(page.getByRole('menuitem')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await actions('Park').click()
  await page.getByRole('menuitem', { name: 'Extend link' }).click()
  await expect(page.getByText(/Recover by .*Stays paused/)).toBeVisible()
  await page.keyboard.press('Escape')
  await actions('Park').click()
  await page.getByRole('menuitem', { name: 'Delete record' }).click()
  await expect(page.getByText(/original link cannot be restored/)).toBeVisible()
  expect(writes).toEqual([])
  await button(page, 'Delete record').click()
  await expect(actions('Park')).toHaveCount(0)
  await expect(actions('Walk')).toBeVisible()
  await expect(actions('Bay')).toBeVisible()
  expect(writes).toEqual(['forget'])
})

test('album covers coalesce visible IDs, omit unavailable covers and reuse the signed tree', async ({ page }) => {
  await page.route(me, r => r.fulfill({ json: profile }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  let trees = 0
  await page.route('**/gallery/folders', r => {
    trees++
    return r.fulfill({ json: { folders: [] } })
  })
  const albums = Array.from({length: 8}, (_, n) => ({
    id: crypto.randomUUID(), cover: String(n % 2), name: 'Trip ' + n, version: 1, total: 1,
    updated_at: new Date().toISOString(),
  }))
  await page.route('**/gallery/albums', r => r.fulfill({ json: { albums, limit: 24 } }))
  const groups: string[][] = []
  await page.route('**/gallery/images/thumbnails', r => {
    expect(r.request().headers()['x-gofurry-session']).toBe(profile.session_tag)
    groups.push(r.request().postDataJSON().images)
    return r.fulfill({ json: { thumbnails: { 0: { url: '/cover.png' } } } })
  })
  await page.route('**/cover.png', r => r.fulfill({path:'../../services/edge/tests/images/still.png'}))
  await page.route('**/gallery/shares', r => r.fulfill({json:{links:[],used:0,limit:20}}))
  await page.goto('/workspace/albums/')
  await expect(page.locator('main img[src="/cover.png"]')).toHaveCount(4)
  expect(groups).toEqual([['0','1']])
  await page.getByRole('link', {name:'Shared links',exact:true}).click()
  await expect(page).toHaveURL(/shares\/$/)
  await page.goBack()
  await expect(page.locator('main img[src="/cover.png"]')).toHaveCount(4)
  expect(trees).toBe(1)
  expect(groups).toHaveLength(2)
})

test('returning to nearby thumbnails reuses bytes without replaying visits or original grants', async ({page}) => {
  const items = Array.from({ length: 18 }, (_, i) => ({
    id: String(i), name: 'Hill '+i, width: 180, height: 120, path: null, grant: 'photo'+i, mime: 'image/png',
  }))
  const actions:string[] = []
  let first=0
  await page.route(me, r => r.fulfill({ json: {authenticated:false} }))
  await page.route('**/shared-access',r=>{
    const {action}=r.request().postDataJSON()
    actions.push(action)
    return r.fulfill({json:{items,total:items.length,download:'view',title:'Hills',endpoint:'/shared-media'}})
  })
  await page.route('**/shared-media',r=>{
    if(r.request().headers().authorization==='Bearer photo0')first++
    return r.fulfill({path:'../../services/edge/tests/images/still.png'})
  })
  await page.setViewportSize({width:360,height:650})
  await page.goto('/s/'+'d'.repeat(52))
  const cover=page.locator('article').filter({has:button(page,'Hill 0')}).locator('img')
  await expect(cover).toBeVisible()
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight))
  await expect(cover).toHaveCount(0)
  await page.evaluate(()=>window.scrollTo(0,0))
  await expect(cover).toBeVisible()
  expect(first).toBe(1)
  expect(actions).toEqual(['visit'])
})

test('the product guide tool sits beside the toggle and opens a two-document tree', async ({ page }) => {
  await page.route(me, r => r.fulfill({ json: profile }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.goto('/workspace/')
  const sidebar = page.locator('aside')
  const link = (name: string) => sidebar.getByRole('link', { name, exact: true })
  const node = (name: string) => sidebar.getByRole('treeitem', { name, exact: true })
  const root = 'Introduction to Workspace'
  const gallery = 'Introduction to Private Gallery'
  const folder = node('Private Gallery')
  const article = page.locator('main article')
  const checkArticle = async (name: string) => {
    await expect(article.locator('h1')).toHaveText(name)
    await expect(node(name)).toHaveAttribute('aria-current', 'true')
    await expect(article.locator('h1')).toHaveCount(1)
    await expect(article.locator('time')).toHaveAttribute('datetime', '2026-12-30')
    await expect(article.getByRole('navigation')).toHaveCount(2)
    await expect(article.locator('ul > li')).toHaveCount(4)
    await expect(article.locator('nav').last().locator('a')).toHaveCount(1)
  }
  await expect(link('Albums')).toHaveCount(0)
  await link('User guide').click()
  await checkArticle(root)
  await expect(sidebar.getByRole('treeitem')).toHaveCount(3)
  await expect(node(root)).toHaveAttribute('aria-level', '1')
  await expect(node(root)).not.toHaveAttribute('aria-expanded')
  await expect(folder).toHaveAttribute('aria-level', '1')
  await expect(node(gallery)).toHaveAttribute('aria-level', '2')
  await expect(node(gallery)).not.toHaveAttribute('aria-expanded')
  await folder.click()
  await expect(node(gallery)).toHaveCount(0)
  await folder.press('ArrowRight')
  await node(gallery).press('Enter')
  await checkArticle(gallery)
  await link('Back to overview').click()
  await link('Private gallery').click()
  await expect(link('Albums')).toBeVisible()
  const toggle = button(page, 'Collapse sidebar')
  const guide = button(page, 'User guide')
  await expect(guide).toBeVisible()
  const box = (await toggle.boundingBox())!
  const target = (await guide.boundingBox())!
  expect(target).toMatchObject({ y: box.y, width: box.width, height: box.height })
  expect(target.x - box.x - box.width).toBeGreaterThanOrEqual(4)
  expect(target.x - box.x - box.width).toBeLessThanOrEqual(8)
  await guide.click()
  await checkArticle(gallery)
  await node(root).click()
  await checkArticle(root)
  await page.goBack()
  await checkArticle(gallery)
  await page.goForward()
  await checkArticle(root)
  await page.reload()
  await link('Back to private gallery').click()
  await expect(page).toHaveURL('/workspace/gallery/')
  await page.addInitScript(() => localStorage.setItem('gofurry.workspace.locale', 'zh'))
  await page.goto('/workspace/guide/gallery/introduction/')
  await checkArticle(gallery)
  await page.goto('/workspace/gallery/')
  await button(page, '使用指南').click()
  await expect(page).toHaveURL('/zh/workspace/guide/gallery/introduction/')
  await checkArticle('认识私人图库')
  await page.goto('/workspace/')
  await link('使用指南').click()
  await expect(page).toHaveURL('/zh/workspace/guide/workspace/introduction/')
  await checkArticle('认识工作台')
  const missing = await page.goto('/workspace/guide/gallery/albums/')
  expect(missing?.status()).toBe(404)
  expect(missing?.headers()['x-robots-tag']).toContain('noindex')
  await expect(page.locator('h1')).toHaveText('Article not found')
  await expect(link('文件夹与相册')).toHaveCount(0)
})

test('direct album drag saves once, coalesces pending orders and reconciles a conflict', async ({ page }) => {
  await page.route(me, r => r.fulfill({ json: profile }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  const albums = ['A', 'B', 'C'].map(name => ({
    name, id: crypto.randomUUID(), version: 1, total: 0, updated_at: new Date().toISOString(),
  }))
  const ids = albums.map(a => a.id)
  const writes: { previous: string[]; arrangement: string[] }[] = []
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let saved = ids
  await page.route('**/gallery/albums', async r => {
    const body = r.request().postDataJSON()
    if (body.action === 'list') return r.fulfill({ json: { albums: saved.map(id => albums.find(a => a.id === id)), limit: 20 } })
    expect(body.action).toBe('reorder')
    writes.push(body)
    if (writes.length === 1) await gate
    if (writes.length === 3) {
      saved = [ids[1], ids[2], ids[0]]
      return r.fulfill({status:409, json:{error:{message:'gallery_changed'}}})
    }
    expect(body.previous).toEqual(saved)
    saved = body.arrangement
    return r.fulfill({ json: { order: saved } })
  })
  const cards = page.locator('main article strong')
  const first = page.getByRole('link', {name:'A', exact:true})
  const url = '/workspace/albums/'
  await page.goto(url)
  await expect(cards).toHaveText(['A', 'B', 'C'])
  await expect(button(page, 'Reorder')).toHaveCount(0)
  const a = (await first.boundingBox())!
  await page.mouse.move(a.x + 20, a.y + 22)
  await page.mouse.down()
  await page.mouse.move(a.x + 23, a.y + 22)
  await expect(page.locator('[data-moving]')).toHaveCount(0)
  await page.mouse.up()
  await expect(page).toHaveURL(url + ids[0] + '/')
  await page.goto(url)
  await expect(cards).toHaveText(['A', 'B', 'C'])
  const drag = async () => {
    await first.hover({ position: { x: 25, y: 32 } })
    const end = (await page.getByRole('link', {name:'C', exact:true}).boundingBox())!
    await page.mouse.move(a.x + 25, a.y + 32)
    await page.mouse.down()
    await page.mouse.move(end.x + 25, end.y + 32, { steps: 12 })
    await expect(page.locator('[data-moving]')).toHaveCount(1)
    expect(writes).toHaveLength(0)
  }
  await drag()
  // Only the drop slot is bounded. The card must stay under the original grab point.
  const edge = page.viewportSize()!.width - 46
  await page.mouse.move(edge, a.y + 12, { steps: 6 })
  await expect.poll(async () => {
    const box = (await first.boundingBox())!
    return [Math.round(box.x + 25), Math.round(box.y + 32), box.width, box.height]
  }).toEqual([edge, Math.round(a.y + 12), a.width, a.height])
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(cards).toHaveText(['A', 'B', 'C'])
  await drag()
  await page.mouse.up()
  await expect(cards).toHaveText(['B', 'C', 'A'])
  await expect.poll(() => writes.length).toBe(1)
  await first.press('Control+Home')
  await first.press('Control+ArrowRight')
  await expect(cards).toHaveText(['B', 'A', 'C'])
  expect(writes).toHaveLength(1)
  release()
  await expect.poll(() => writes.length).toBe(2)
  expect(writes[1].previous).toEqual([ids[1], ids[2], ids[0]])
  expect(writes[1].arrangement).toEqual([ids[1], ids[0], ids[2]])
  await first.press('Control+Home')
  await expect(page.getByText('Albums changed. Reloading.')).toBeVisible()
  await expect(cards).toHaveText(['B', 'C', 'A'])
  await page.reload()
  await expect(cards).toHaveText(['B', 'C', 'A'])
  expect(writes).toHaveLength(3)
})
