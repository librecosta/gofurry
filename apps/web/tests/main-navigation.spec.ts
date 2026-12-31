import { expect, test, type Page } from '@playwright/test'
import { guestAccount, setContentMode } from './content-confirmation'

const web = process.env.CATALOG_PREVIEW_WEB!
const directory = '/games/directory'
const game = '/games/2000000000000000/game-0'
const link = (page: Page, path: string) => page.locator('a[href="' + path + '"]').first()
const serverFn = '**/_serverFn/**'

async function start(page: Page) {
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.route('https://**', route => route.abort())
  const reads: string[] = []
  const documents: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.pathname.startsWith('/_serverFn/')) reads.push(decodeURIComponent(url.search))
    if (request.isNavigationRequest()) documents.push(url.pathname)
  })
  await page.goto(web + directory)
  await expect(page.getByRole('button', { name: 'Preferences', exact: true })).toBeEnabled()
  return { reads, documents }
}

test('SSR, intent, click and Back share the same safe match without speculative delivery', async ({ page }) => {
  const { reads, documents } = await start(page)
  expect(reads).toEqual([])
  const effects: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (request.method() === 'POST' || url.pathname.endsWith('/random') || url.search.includes('games.overview')) effects.push(url.pathname)
  })
  const card = link(page, game)
  const response = page.waitForResponse(serverFn)
  await card.hover()
  const preload = await response
  expect(preload.headers()['cache-control']).toBe('private, no-store')
  expect(preload.headers()['cloudflare-cdn-cache-control']).toBe('no-store')
  await preload.finished()
  expect(reads).toHaveLength(1)
  expect(reads[0]).toContain('2000000000000000')
  expect(effects).toEqual([])
  await card.click()
  await expect(page).toHaveTitle(/Fox Atlas/)
  await page.mouse.move(1, 1)
  await page.goBack()
  await expect(card).toBeVisible()
  expect(reads).toHaveLength(1)

  const overview = page.waitForResponse(serverFn)
  await link(page, '/games').hover()
  const content = await (await overview).text()
  expect(content).not.toContain('games.overview.sidebar')
  expect(content).not.toContain('showcase')
  expect(reads).toHaveLength(2)
  await link(page, '/games').click()
  await expect(page.locator('[aria-label="Game Showcase"]')).toBeVisible()
  expect(reads).toHaveLength(3) // A real visit gets a fresh delivery only.
  expect(documents).toEqual([directory])
})

test('a stale directory stays visible while refreshing, then a new market discards it', async ({ page, context }) => {
  await page.clock.install()
  const { reads } = await start(page)
  await link(page, game).click()
  await expect(page).toHaveTitle(/Fox Atlas/)
  await page.mouse.move(1, 1)
  await page.clock.fastForward(6 * 60_000)
  let resume!: () => void
  const held = new Promise<void>(resolve => { resume = resolve })
  await page.route(serverFn, async route => {
    await held
    await route.continue()
  }, { times: 1 })
  const pending = page.waitForRequest(serverFn)
  const back = page.goBack()
  await pending
  try {
    await expect(link(page, game)).toBeVisible()
    await expect(page.locator('header').first()).toBeVisible()
  } finally {
    resume()
  }
  await back
  await link(page, game).click()
  await expect(page).toHaveTitle(/Fox Atlas/)
  await context.addCookies([{ name: 'gf-main-store', value: 'jp', url: web }])
  reads.length = 0
  await page.goBack()
  await expect(link(page, game)).toBeVisible()
  expect(reads.some(payload => payload.includes('directory'))).toBe(true)
  await page.getByRole('button', { name: 'Preferences', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Store region' })).toHaveText(/Japan/)
})

test('saving data suppresses speculation and restricted visits always revalidate', async ({ page, context }) => {
  await guestAccount(context, web)
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }))
  const { reads } = await start(page)
  await link(page, game).hover()
  await page.waitForTimeout(300)
  expect(reads).toEqual([])
  await setContentMode(context.request, web, 'NSFW')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'NSFW')
  await link(page, game).click()
  await expect(page).toHaveTitle(/Fox Atlas/)
  reads.length = 0
  await page.goBack()
  await expect(link(page, game)).toBeVisible()
  expect(reads.some(payload => payload.includes('"kind"'))).toBe(true)
})

test('only final anonymous static responses on the configured host opt in to edge reuse', async ({ request }) => {
  for (const path of ['/about', '/zh/legal', '/robots.txt', '/llms.txt', '/brand/gofurry-symbol.svg',
    '/workspace/guide/gallery/introduction/', '/zh/workspace/guide/workspace/introduction/']) {
    const result = await request.get(web + path)
    expect(result.status(), path).toBe(200)
    const ttl = path.includes('/guide/') || path.includes('/brand/') ? 86400 : 21600
    expect(result.headers()['cloudflare-cdn-cache-control'], path).toBe('public, max-age=' + ttl + ', must-revalidate')
    expect(result.headers()['cache-control']).toBe('public, max-age=0, must-revalidate')
    expect(result.headers()['set-cookie']).toBeUndefined()
  }
  for (const path of ['/', '/games', '/sites/directory', '/account', '/sitemap.xml', '/announcements', '/about?a=b', '/about/', '/missing']) {
    const result = await request.get(web + path, { maxRedirects: 0 })
    expect(result.headers()['cloudflare-cdn-cache-control'], path).toBe('no-store')
  }
  for (const [name, value] of [['Cookie', 'gf-main-store=jp'], ['Cookie', '__Host-gf_session=invalid'],
    ['Cookie', 'gf-nsfw-confirmation=invalid'], ['Cookie', 'unknown=value'], ['Authorization', 'Bearer invalid'],
    ['X-Forwarded-Host', 'different.example'], ['Host', 'different.example'], ['X-GoFurry-Content-Mode', 'NSFW']]) {
    const result = await request.get(web + '/about', { headers: { [name]: value } })
    expect(result.headers()['cloudflare-cdn-cache-control'], name).toBe('no-store')
  }
})

test('a superseded detail cannot replace a newer navigation or blank the mounted shell', async ({ page }) => {
  const { documents } = await start(page)
  const next = '/games/2000000000000001/game-1'
  let unblock!: () => void
  const held = new Promise<void>(resolve => { unblock = resolve })
  await page.route(serverFn, async route => {
    if (decodeURIComponent(route.request().url()).includes('2000000000000000')) await held
    await route.continue().catch(() => undefined)
  })
  const pending = page.waitForRequest(serverFn)
  await link(page, game).click()
  await pending
  try {
    await expect(page.locator('header').first()).toBeVisible()
    await expect(link(page, next)).toBeVisible()
    await link(page, next).click()
    await expect(page).toHaveURL(web + next)
    await expect(page).toHaveTitle(/Fox Signal/)
  } finally {
    unblock()
  }
  await expect(page).toHaveTitle(/Fox Signal/)
  expect(documents).toEqual([directory])
})

test('changing the store in another tab retires the previous market without losing filters', async ({ page, context }) => {
  await start(page)
  const second = await context.newPage()
  await second.goto(web + directory + '?q=Fox')
  const preferences = second.getByRole('button', { name: 'Preferences', exact: true })
  await expect(preferences).toBeEnabled()
  await page.bringToFront()
  await page.getByRole('button', { name: 'Preferences', exact: true }).click()
  await page.getByRole('combobox', { name: 'Store region' }).click()
  await Promise.all([
    second.waitForEvent('domcontentloaded'),
    page.getByRole('option', { name: 'Japan · JPY' }).click(),
  ])
  await second.bringToFront()
  await expect(second.getByRole('searchbox', { name: 'Search games' })).toHaveValue('Fox')
  await preferences.click()
  await expect(second.getByRole('combobox', { name: 'Store region' })).toHaveText(/Japan/)
})
