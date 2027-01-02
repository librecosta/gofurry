import { publicHead } from './metadata'
import { expect, test, type Page } from '@playwright/test'

const me = '**/api/v1/me'
const profile = {
  authenticated: true, uid: 85730461, display_name: 'Cedar', avatar: null,
  membership: { product_tier: 'free', ecosystem_tier: 'none', effective_tier: 'free' },
  created_at: '2026-01-02T12:00:00Z', session_tag: 'current', can_change_display_name: true,
  next_display_name_change_at: null, identity_account_url: 'https://identity.example.org/account',
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('account metadata is private and public HTML contains no profile', async ({ request }) => {
  for (const path of ['/account', '/zh/account/profile', '/account/reviews', '/account/tickets']) {
    const response = await request.get(path)
    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toContain('private, no-store')
    expect(response.headers()['x-robots-tag']).toBe('noindex')
    const html = await response.text()
    expect(html).toContain('name="robots" content="noindex, follow"')
    expect(html).not.toMatch(/session_tag|Faolan Grey|data-gallery-section/)
  }
  const home = await request.get('/')
  expect(home.headers()['cache-control']).toContain('public')
  expect(await home.text()).not.toMatch(/session_tag|identity_account_url/)
})

test('signed-in account navigation clears public metadata and restores it on Back', async ({ page }) => {
  await page.route(me, route => route.fulfill({ json: profile }))
  await page.goto('/')
  const home = page.url()
  const initial = await publicHead(page, home)
  await button(page, 'User menu').click()
  await button(page, 'My account').click()
  await expect(page.getByRole('main').getByText('Cedar', { exact: true })).toBeVisible()
  await expect(page.locator('head meta[name=robots]')).toHaveAttribute('content', 'noindex, follow')
  await expect(page.locator('head link[rel=canonical], head link[hreflang], head meta[name=description], head meta[property^="og:"], head script[type="application/ld+json"]')).toHaveCount(0)
  await page.goBack()
  expect(await publicHead(page, home)).toEqual(initial)
})

test('one foreground read serves the menu and account route, including retries and revocation', async ({ page }) => {
  // Keep all session-tagged reads on the same simulated authority.
  await page.route('**/api/v1/me/notifications*', r => r.fulfill({ json: { unread: false, items: [] } }))
  await page.route('**/api/v1/gallery/storage', route => route.fulfill({ json: { used_bytes: 0, limit_bytes: 2e9 } }))
  await page.route('**/community-data', route => route.fulfill({ status: 503, json: {} }))
  let reads = 0
  await page.route(me, route => {
    reads++
    if (reads === 1 || reads === 3) return route.fulfill({ status: 503, json: { error: { message: 'authorization_unavailable' } } })
    if (reads === 4) return route.fulfill({ status: 401, json: { error: { message: 'session_inactive' } } })
    return route.fulfill({ json: profile })
  })
  await page.goto('/account')
  await expect(page.getByText('LibreCosta sign-in is temporarily unavailable')).toBeVisible()
  await button(page, 'Try again').click()
  await button(page, 'User menu').hover()
  await expect(button(page, 'My account')).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'User menu').press('Enter')
  await button(page, 'My account').click()
  await expect(page.getByRole('main').getByText('Cedar', { exact: true })).toBeVisible()
  expect(reads).toBe(2)
  const resume = () => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await resume()
  await expect.poll(() => reads).toBe(3)
  await expect(page.getByText('LibreCosta sign-in is temporarily unavailable')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Edit profile' })).toHaveCount(0)
  await resume()
  await expect(page.getByText('Your session has expired.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Edit profile' })).toHaveCount(0)
})

test('stale edits refresh the profile and reauthentication never replays closure', async ({ page }) => {
  let locked = false
  let attempts = 0
  await page.route(me, route => route.fulfill({ json: locked ? {
    ...profile, display_name: 'Pine', can_change_display_name: false, next_display_name_change_at: '2027-03-01T00:00:00Z',
  } : profile }))
  await page.route(me + '/display-name', route => {
    expect(route.request().headers()['x-gofurry-session']).toBe('current')
    expect(route.request().postDataJSON()).toEqual({ display_name: 'Aspen' })
    locked = true
    return route.fulfill({ status: 409, json: { error: { message: 'display_name_cooldown' } } })
  })
  await page.route(me + '/closure', route => {
    attempts++
    expect(route.request().postDataJSON()).toEqual({ action: 'request', confirm: true })
    return route.fulfill({ status: 401, json: { error: { message: 'reauthentication_required' } } })
  })
  const path = '/account/security'
  await page.route('**/api/v1/auth/login?*', route => {
    const query = new URL(route.request().url()).searchParams
    expect(query.get('return_to')).toBe(path)
    expect(query.get('reauthenticate')).toBe('1')
    return route.fulfill({ status: 303, headers: { location: path } })
  })
  await page.goto('/account/profile')
  await button(page, 'Got it').click()
  await button(page, 'Edit display name').click()
  const field = page.getByRole('textbox', { name: 'Display name' })
  await field.fill('Aspen')
  await field.press('Enter')
  await expect(page.getByText('Pine')).toBeVisible()
  await page.getByRole('link', { name: 'Account management' }).click()
  await button(page, 'Close GoFurry account').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close GoFurry account' }).click()
  await Promise.all([page.waitForEvent('domcontentloaded'), button(page, 'Verify with LibreCosta').click()])
  await expect(button(page, 'Close GoFurry account')).toBeVisible()
  expect(attempts).toBe(1)
})

test('Main invalidates Start on rename and logout without sharing a profile', async ({ page, context }) => {
  let signed = true
  let name = profile.display_name
  await context.route(me, route => route.fulfill({ json: signed ? { ...profile, display_name: name } : { authenticated: false } }))
  await context.route(me + '/display-name', route => {
    name = route.request().postDataJSON().display_name
    return route.fulfill({ json: { ...profile, display_name: name } })
  })
  await context.route('**/api/v1/auth/logout', route => {
    signed = false
    return route.fulfill({ status: 204 })
  })
  await page.goto('/account/profile')
  await button(page, 'Got it').click()
  const start = await context.newPage()
  await start.goto('/start')
  await expect(button(start, 'User menu')).toBeVisible()
  await start.evaluate(() => {
    const channel = new BroadcastChannel('gf-account')
    channel.onmessage = event => { document.body.dataset.signal = JSON.stringify(event.data) }
  })
  await page.bringToFront()
  await button(page, 'Edit display name').click()
  const field = page.getByRole('textbox', { name: 'Display name' })
  await field.fill('Maple')
  await field.press('Enter')
  await expect(page.getByText('Maple')).toBeVisible()
  await start.bringToFront()
  await expect(start.locator('body')).toHaveAttribute('data-signal', 'null')
  await button(start, 'User menu').press('Enter')
  await expect(start.getByText('Maple')).toBeVisible()
  await page.bringToFront()
  await page.getByRole('link', { name: 'Account management' }).click()
  await button(page, 'Sign out of GoFurry').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'My account' })).toHaveCount(0)
  await start.bringToFront()
  await expect(button(start, 'Sign in')).toBeVisible()
  await expect(start.getByText('Maple')).toHaveCount(0)
})

test('avatar failures preserve the crop, and a lost receipt response only retries confirmation', async ({ page }) => {
  await page.addInitScript(() => {
    for (const key of ['any', 'timeout']) Reflect.deleteProperty(AbortSignal, key)
    Reflect.deleteProperty(AbortSignal.prototype, 'throwIfAborted')
    const decode = window.createImageBitmap.bind(window)
    window.createImageBitmap = ((image: ImageBitmapSource, options?: ImageBitmapOptions) => {
      if (options?.imageOrientation === 'from-image') throw new TypeError('Unknown image orientation')
      return decode(image, options)
    }) as typeof createImageBitmap
  })
  let grants = 0
  let sends = 0
  let confirmations = 0
  const events: string[] = []
  const uploads = me + '/avatar/uploads'
  await page.route(me, route => {
    events.push('read')
    return route.fulfill({ json: profile })
  })
  await page.route(uploads, route => {
    grants++
    expect(route.request().postData()).toBeNull()
    if (grants === 1) return route.fulfill({ status: 429, json: { error: { message: 'avatar_upload_limit' } } })
    return route.fulfill({ json: {
      upload_id: 'intent', upload_url: new URL('/test/upload', page.url()).href, upload_token: 'test-only',
    } })
  })
  await page.route('**/test/upload', route => {
    sends++
    const req = route.request()
    expect(req.headers()['authorization']).toBe('Bearer test-only')
    expect(req.headers().cookie).toBeUndefined()
    expect(req.headers()['content-type']).toContain('multipart/form-data')
    if (sends === 1) return route.fulfill({ status: 401 })
    if (sends === 2) return route.abort()
    if (sends === 3) return route.fulfill({ status: 503 })
    return route.fulfill({ json: { receipt: 'done' } })
  })
  await page.route(uploads + '/intent/complete', route => {
    events.push('confirm')
    expect(route.request().postDataJSON()).toEqual({ receipt: 'done' })
    if (++confirmations === 1) return route.abort()
    return route.fulfill({ json: { avatar: { small: '/64.webp', medium: '/256.webp', large: '/512.webp' } } })
  })
  await page.route(/\/(64|256|512)\.webp$/, route => route.abort())
  await page.goto('/account/profile')
  await button(page, 'Change avatar').waitFor()
  const image = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 300
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(file => resolve(file!)))
    return [...new Uint8Array(await blob.arrayBuffer())]
  })
  await page.locator('main input[type=file]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(image) })
  const selection = page.getByRole('group', { name: /Crop selection/ })
  await selection.press('Shift+-')
  await expect(page.getByText('Your avatar is accessible through a public URL.')).toBeVisible()
  expect(grants).toBe(0)
  const crop = await selection.getAttribute('style')
  for (let attempt = 1; attempt <= 4; attempt++) {
    await button(page, 'Save avatar').click()
    await expect.poll(() => grants).toBe(attempt)
    await expect(page.getByText(attempt === 1 ? /Too many uploads/ : /save your avatar/)).toBeVisible()
    await expect(selection).toHaveAttribute('style', crop!)
  }
  await button(page, 'Save avatar').click()
  await expect(page.getByRole('dialog', { name: 'Crop avatar' })).toHaveCount(0)
  expect(sends).toBe(4)
  expect(events).toEqual(['read', 'confirm', 'read', 'confirm'])
})

test('overview reads only counts and capacity and drops both on a session switch', async ({ page }) => {
  let switched = false
  await page.route(me, r => r.fulfill({ json: switched ? {
    ...profile, uid: 86730462, display_name: 'Willow', session_tag: 'next',
  } : profile }))
  const commands = new Set<string>()
  await page.route('**/community-data', r => {
    const action = r.request().postDataJSON().action
    commands.add(action)
    if (action === 'settings') return r.fulfill({ json: { profile: !switched } })
    if (switched) return r.fulfill({ status: 503, json: {} })
    return r.fulfill({ json: {
      reviews: { total: 9, recommended: 6 }, contributions: { total: 7, sites: 3 },
      tickets: { total: 18, active: 3, waiting: 2 },
    } })
  })
  await page.route('**/api/v1/gallery/storage', r => r.fulfill({
    json: { used_bytes: switched ? 0 : 1400000000, limit_bytes: switched ? 0 : 100000000 },
  }))
  await page.goto('/account')
  const main = page.getByRole('main')
  await expect(main.getByText('2 awaiting your reply')).toBeVisible()
  await expect(main.getByText('1.3 GB over quota')).toBeVisible()
  await expect(main.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  await expect(main.getByRole('link', { name: 'View profile' })).toHaveAttribute('href', '/users/85730461')
  expect(commands).toEqual(new Set(['settings', 'overview']))
  switched = true
  await page.evaluate(() => {
    const channel = new BroadcastChannel('gf-account')
    channel.postMessage('session')
    channel.close()
  })
  await expect(main.getByText('Willow')).toBeVisible()
  await expect(main.getByText('Storage usage unavailable')).toBeVisible()
  await expect(main.getByText('Could not load community statistics')).toBeVisible()
  await expect(main.getByText('1.3 GB over quota')).toHaveCount(0)
  await expect(main.getByText('2 awaiting your reply')).toHaveCount(0)
  await expect(main.getByRole('link', { name: 'View profile' })).toHaveCount(0)
})

test('profile gauge follows the native viewport through append and tab restoration', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 780 })
  await page.route(me, r => r.fulfill({ json: { authenticated: false } }))
  await page.route('**/community-data', r => {
    const { tab, page: index } = r.request().postDataJSON()
    const items = tab === 'reviews' ? Array.from({ length: 12 }, (_, i) => ({
      id: String(index * 12 + i), positive: true, created: '2026-01-01', body: 'Public review',
      target: { kind: 'game', id: '0123456789abcdef', slug: 'demo', name: 'Demo' }, likes: 0,
    })) : []
    return r.fulfill({ json: {
      author: { name: 'Cedar', uid: profile.uid, tier: null, profile: true },
      joined: '2026-12', tab, reviews: 24, contributions: 0, items, total: items.length ? 24 : 0,
    } })
  })
  await page.goto('/users/85730461?tab=reviews')
  const viewport = page.getByRole('region', { name: 'Profile', exact: true })
  const gauge = page.getByRole('slider', { name: 'Page scroll progress' })
  await expect(gauge).toBeVisible()
  await expect(page.locator('main [data-axis] > [data-orientation="vertical"]:visible')).toHaveCount(0)
  await gauge.press('End')
  await expect(page.locator('main article')).toHaveCount(24)
  const progress = () => viewport.evaluate(el => Math.round(el.scrollTop * 100 / (el.scrollHeight - el.clientHeight)))
  await expect.poll(progress).toBeGreaterThan(0)
  await expect(gauge).toHaveAttribute('aria-valuenow', String(await progress()))
  await gauge.press('Home')
  await gauge.press('PageDown')
  await expect.poll(progress).toBe(10)
  const before = await viewport.evaluate(el => el.scrollTop)
  await page.getByRole('tab', { name: 'Contributions' }).click()
  await expect(page.getByText('No public contributions yet')).toBeVisible()
  await page.goBack()
  await expect(page.locator('main article')).toHaveCount(24)
  await expect.poll(() => viewport.evaluate(el => el.scrollTop)).toBe(before)
  await expect(gauge).toHaveAttribute('aria-valuenow', '10')
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.setViewportSize({ width: 390, height: 780 })
  await expect(gauge).toBeHidden()
})

test('visitor preview uses one public profile request without the owner session header', async ({ page }) => {
  await page.route(me, r => r.fulfill({ json: profile }))
  const commands: string[] = []
  await page.route('**/community-data', r => {
    const action = r.request().postDataJSON().action
    commands.push(action)
    expect(r.request().headers()['x-gofurry-session']).toBeUndefined()
    return r.fulfill({json:{
      author:{name:'Cedar',uid:profile.uid,tier:null,profile:true},
      joined:'2026-12',tab:'reviews',reviews:0,items:[],total:0,
    }})
  })
  await page.goto('/users/85730461?preview=visitor')
  await expect(page.getByRole('heading',{name:'Cedar'})).toBeVisible()
  await expect(page.getByText('No public reviews yet')).toBeVisible()
  await expect(page.getByRole('tab',{name:'Contributions'})).toHaveCount(0)
  expect(commands).toEqual(['profile'])
})
