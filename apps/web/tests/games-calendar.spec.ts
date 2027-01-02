import { expect, test, type Page } from '@playwright/test'
import { guestAccount, setContentMode } from './content-confirmation'

const sfw = process.env.CATALOG_SFW_WEB!
const preview = process.env.CATALOG_PREVIEW_WEB!
const february = '/games/calendar?year=2020&month=2'
const date = (page: Page, day: string) => page.locator(`button[data-date="${day}"]`)
const bar = (page: Page, name: RegExp) => page.getByRole('button', { name }).and(page.locator('[data-presentation="bar"]'))
const artifacts = process.env.CALENDAR_SCREENSHOTS

async function screenshot(page: Page, name: string) {
  if (artifacts) await page.screenshot({ path: `${artifacts}/${name}.png`, fullPage: true, animations: 'disabled' })
}

test('calendar SSR localizes links and content and separates published counts by content mode', async ({ request }) => {
  const regular = await request.get(preview + february)
  const english = await regular.text()
  expect(regular.status()).toBe(200)
  expect(regular.headers().vary).toMatch(/cookie/i)
  expect(english).toContain('name="robots" content="noindex, follow"')
  expect(english).not.toContain('rel="canonical"')
  const landing = await request.get(preview + '/games/calendar')
  expect(landing.status()).toBe(200)
  const calendar = await landing.text()
  expect(calendar).toContain('name="robots" content="index, follow, max-image-preview:large"')
  expect(calendar).toContain('rel="canonical" href="' + preview + '/games/calendar"')
  expect(calendar).toContain('/zh/games/calendar')
  expect(english).toContain('Across the Burrow Jam')
  expect(english).not.toMatch(/Restricted Night|Unpublished calendar event/)
  const legacy = await request.get(preview + february, { headers: { cookie: 'gf-main-content=NSFW' } })
  expect(await legacy.text()).not.toContain('Restricted Night')
  await setContentMode(request, preview, 'NSFW')
  const optIn = await request.get(preview + february)
  await setContentMode(request, preview, 'SFW')
  expect(optIn.headers()['cache-control']).toBe('private, no-store')
  expect(await optIn.text()).toContain('Restricted Night')
  const chinese = await request.get(sfw + '/zh' + february, { headers: { cookie: 'gf-main-content=NSFW', 'X-GoFurry-Content-Mode': 'NSFW' } })
  expect(chinese.status()).toBe(200)
  expect(chinese.headers()['cache-control']).toBe('public, max-age=0, must-revalidate')
  const html = await chinese.text()
  expect(html).toContain('<html lang="zh"')
  expect(html).toContain('穿越地洞 Game Jam')
  expect(html).not.toContain('Restricted Night')
  const redirect = await request.get(sfw + '/en' + february, { maxRedirects: 0 })
  expect(redirect.status()).toBe(301)
  expect(redirect.headers().location).toBe(february)
})

test('month clips exclusive event spans, exposes overflow and opens real event details', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 1080 })
  await page.goto(preview + february)
  await expect(page.getByRole('navigation', { name: 'Games', exact: true }).getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('main[data-centered] > div')).toHaveCSS('width', '1200px')
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('clip-path', 'inset(50%)')
  const jam = bar(page, /Across the Burrow Jam/)
  await expect(jam).toHaveCSS('grid-column', '1 / 7')
  await expect(bar(page, /Foxlight Festival/)).toHaveCSS('grid-row', '2')
  await expect(bar(page, /Cancelled Showcase.*Cancelled/)).toBeVisible()
  await date(page, '2020-02-28').click()
  await page.keyboard.press('ArrowRight')
  await expect(date(page, '2020-02-29')).toBeFocused()
  await expect(date(page, '2020-02-29')).toHaveAttribute('aria-pressed', 'true')
  const day = page.getByRole('region', { name: 'February 29' })
  await expect(day.getByRole('button', { name: /Campfire Meetup/ })).toBeVisible()
  await expect(day.getByRole('link', { name: /A Short Hike/ })).toHaveAttribute('href', /\/games\/7000000000000001\//)
  await expect(day.getByRole('link', { name: /Pine Observatory.*Early Access/ })).toBeVisible()
  await expect(day.getByRole('link', { name: /Harbor Signals.*Planned release date passed/ })).toBeVisible()
  await expect(day.getByText('No cover available').first()).toBeVisible()
  const card = day.getByRole('link', { name: /A Short Hike/ })
  await expect(card).toContainText('Feb 29, 2020')
  expect(await card.evaluate(el => el.clientWidth === el.querySelector('[data-ratio]')?.clientWidth)).toBe(true)
  const thumbnailDay = date(page, '2020-02-29')
  const thumbnail = await thumbnailDay.locator('[data-ratio="game"]').boundingBox()
  const previewTitle = await thumbnailDay.getByText('A Short Hike (calendar sample)').boundingBox()
  expect(previewTitle!.y).toBeGreaterThanOrEqual(thumbnail!.y + thumbnail!.height)
  if (artifacts) {
    const cover = day.getByRole('link', { name: /A Short Hike/ }).locator('img')
    await cover.scrollIntoViewIfNeeded()
    await expect.poll(() => cover.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  }
  await screenshot(page, 'month-desktop')
  await jam.click()
  const sheet = page.getByRole('dialog', { name: 'Across the Burrow Jam' })
  await expect(sheet.getByText('Burrow Collective', { exact: false })).toBeVisible()
  await expect(sheet.getByText('A week of making games together.')).toBeVisible()
  await expect(sheet.getByRole('link', { name: 'Visit event website' })).toHaveAttribute('href', 'https://example.com/jam')
  if (artifacts) {
    const close = sheet.getByRole('button', { name: 'Close' })
    await expect.poll(async () => {
      const bounds = await close.boundingBox()
      return bounds ? bounds.x + bounds.width <= page.viewportSize()!.width : false
    }).toBe(true)
    await page.screenshot({ path: `${artifacts}/event-detail.png`, animations: 'disabled' })
  }
  await page.keyboard.press('Escape')
  await expect(jam).toBeFocused()
  await bar(page, /Twilight Panel/).click()
  await expect(page.getByRole('dialog').getByText(/Asia\/Shanghai/)).toBeVisible()
  await expect(page.getByRole('dialog').getByText(/Harbor Hall/)).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Visit event website' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Next period' }).click()
  await expect(page).toHaveURL(/month=3/)
  await expect(bar(page, /Across the Burrow Jam/)).toHaveCount(2)
  await expect(bar(page, /Across the Burrow Jam/).nth(1)).toHaveCSS('grid-column', '1 / 4')
  await date(page, '2020-03-05').click()
  await expect(page.getByRole('region', { name: 'March 5' }).getByText('Nothing scheduled for this day.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Releases without an exact date' }).getByText('Spring Month Release')).toBeVisible()
  await screenshot(page, 'cross-week-event')
  expect(errors).toEqual([])
})

test('calendar overview projects away exact-date covers while retaining month details', async ({ request }) => {
  const endpoint = process.env.CATALOG_PREVIEW_API + '/api/v1/games/calendar?year=2020&month=2&locale=en'
  const normal = await request.get(endpoint)
  const overview = await request.get(endpoint + '&view=overview')
  expect(normal.status()).toBe(200)
  expect(overview.status()).toBe(200)
  const full = await normal.json()
  const light = await overview.json()
  expect(full.dated_games.some((game: { cover?: object }) => game.cover)).toBe(true)
  expect(light.dated_games).toEqual(full.dated_games.map(({ cover: _cover, ...game }: { cover?: object }) => game))
  expect(light.windowed_games).toEqual(full.windowed_games)
  expect(light.events).toEqual(full.events)
})

test('quarter and year previews use URL history and render in a Chinese dark mobile calendar', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1024, height: 900 })
  await page.goto(preview + february)
  await page.getByRole('radio', { name: 'Quarter' }).click()
  await expect(page).toHaveURL(/quarter=1/)
  await expect(page.getByRole('heading', { name: 'Q1 2020' })).toBeVisible()
  await expect(page.locator('[data-view="quarter"] section')).toHaveCount(3)
  const gamePreview = page.locator('[data-view] a[href*="/games/7000000000000001/"]')
  await expect(gamePreview.locator('img')).toHaveAttribute('src', /1055540/)
  await screenshot(page, 'quarter-tablet')
  await page.getByRole('radio', { name: 'Year', exact: true }).click()
  await expect(page).toHaveURL(/\?year=2020$/)
  await expect(page.locator('[data-view="year"] section')).toHaveCount(12)
  await expect(page.getByRole('region', { name: '2020' }).getByText('12 items')).toBeVisible()
  const undated = page.getByRole('region', { name: 'Releases without an exact date' })
  await expect(undated.getByText('Spring Quarter Release')).toHaveCount(1)
  await expect(undated.getByText('Calendar Year Release')).toHaveCount(1)
  await screenshot(page, 'year-overview')
  for (const [width, columns] of [[1440, 3], [820, 2], [390, 1]]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.locator('[data-view="year"]').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(columns)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Q1 2020' })).toBeVisible()
  await page.goForward()
  await expect(page.locator('[data-view="year"]')).toBeVisible()
  await page.getByRole('region', { name: 'February', exact: true }).getByRole('button', { name: /Open month/ }).click()
  await expect(page).toHaveURL(/month=2/)

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
  try {
    const phone = await mobile.newPage()
    await phone.goto(sfw + '/zh' + february)
    await date(phone, '2020-02-29').tap()
    await expect(phone.getByRole('region', { name: '2月29日' }).getByText('穿越地洞 Game Jam')).toBeVisible()
    const bounds = await date(phone, '2020-02-29').boundingBox()
    const detail = await phone.getByRole('region', { name: '2月29日' }).boundingBox()
    expect(detail!.y).toBeGreaterThan(bounds!.y + bounds!.height)
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await screenshot(phone, 'month-mobile-dark-zh')
  } finally {
    await mobile.close()
  }
})

test('TBA appends scoped pages and remains idle until opened', async ({ page, context }) => {
  await guestAccount(context, preview)
  await setContentMode(context.request, preview, 'NSFW')
  const reads: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.pathname.includes('/_serverFn/') && decodeURIComponent(url.search).includes('tba')) reads.push(url.search)
  })
  await page.goto(preview + february)
  const list = page.getByRole('region', { name: 'Release dates to be announced' })
  expect(reads).toHaveLength(0)
  await list.getByRole('button', { name: 'Show games with dates TBA' }).click()
  await expect(list.getByRole('link')).toHaveCount(30)
  await expect(list.getByText('Restricted calendar game')).toBeVisible()
  await list.getByRole('button', { name: 'Load more' }).click()
  await expect(list.getByRole('link')).toHaveCount(34)
  expect(reads).toHaveLength(2)
  await page.getByRole('button', { name: 'Next period' }).click()
  await expect(page).toHaveURL(/month=3/)
  await expect(list.getByRole('link')).toHaveCount(34)
  expect(reads).toHaveLength(2)
  await page.getByRole('radio', { name: 'Events', exact: true }).click()
  await expect(page).toHaveURL(/kind=events/)
  await expect(list).toHaveCount(0)
  await expect(page.getByText('Spring Month Release')).toHaveCount(0)
  expect(reads).toHaveLength(2)
})

test('annual event review excludes cancelled and unfinished events and includes both covered years', async ({ page }) => {
  async function openEventReview(year: number) {
    let reviewLoaded = false
    const reviewResponse = page.waitForResponse(response => {
      const url = new URL(response.url())
      return url.pathname.includes('/_serverFn/') && decodeURIComponent(url.search).includes('"review"')
    }).then(response => { reviewLoaded = true; return response })
    const revealReview = async () => {
      await page.goto(`${preview}/games/yearbook/${year}`)
      const attention = page.getByRole('region', { name: 'Community attention' })
      // Earlier lazy sections can shift the review placeholder while the yearbook hydrates.
      await expect.poll(async () => {
        if (reviewLoaded) return true
        await attention.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
        return reviewLoaded
      }).toBe(true)
    }
    const [response] = await Promise.all([reviewResponse, revealReview()])
    expect(response.ok()).toBe(true)
  }
  for (const year of [2020, 2021]) {
    await openEventReview(year)
    const review = page.getByRole('region', { name: 'Annual event review' })
    await expect(review.getByRole('button', { name: /Year Crossing/ })).toHaveCount(1)
    await expect(review.getByText('Cancelled Showcase')).toHaveCount(0)
    await expect(review.getByText('Restricted Night')).toHaveCount(0)
    if (year === 2020) {
      await expect(review.getByText(/^5 events/)).toBeVisible()
      await review.getByRole('button', { name: /Year Crossing/ }).click()
      await expect(page.getByRole('dialog').getByText('Burrow Collective', { exact: false })).toBeVisible()
      await page.keyboard.press('Escape')
      await screenshot(page, 'yearbook-event-review')
    }
  }
  await openEventReview(new Date().getUTCFullYear())
  await expect(page.getByText('Still Scheduled')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Annual event review' })).toHaveCount(0)
})

test('switching content mode in another tab closes an in-flight event sheet and preserves the calendar URL', async ({ context, page }) => {
  await guestAccount(context, preview)
  await setContentMode(context.request, preview, 'NSFW')
  let allowResponse = () => {}
  let responseReady = () => {}
  const held = new Promise<void>(resolve => { allowResponse = resolve })
  const fetched = new Promise<void>(resolve => { responseReady = resolve })
  await page.route('**/_serverFn/**', async route => {
    if (!decodeURIComponent(route.request().url()).includes('7000000000000106')) return route.continue()
    const response = await route.fetch()
    responseReady()
    await held
    // The mode refresh can already have disconnected this browser request.
    await route.fulfill({ response }).catch(() => {})
  })
  const preferences = await context.newPage()
  try {
    await preferences.goto(preview + '/games/calendar')
    await page.goto(preview + february + '&kind=events')
    await bar(page, /Restricted Night/).click()
    await fetched
    await expect(page.getByRole('dialog', { name: 'Restricted Night' })).toBeVisible()

    await preferences.bringToFront()
    await preferences.getByRole('button', { name: 'Preferences', exact: true }).click()
    await Promise.all([
      page.waitForResponse(response => response.request().isNavigationRequest() && response.url() === preview + february + '&kind=events'),
      preferences.getByRole('radio', { name: 'SFW', exact: true }).click(),
    ])
    allowResponse()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(bar(page, /Restricted Night/)).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Feb 2020' })).toBeVisible()
    await page.bringToFront()
    await expect(page.getByRole('radio', { name: 'Events', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Preferences', exact: true }).click()
    await page.getByRole('radio', { name: '简体中文' }).click()
    await expect(page).toHaveURL(url => url.pathname === '/zh/games/calendar' &&
      url.searchParams.get('year') === '2020' && url.searchParams.get('month') === '2' && url.searchParams.get('kind') === 'events')
    await expect(page.getByRole('heading', { name: '游戏日历', level: 1 })).toBeVisible()
    await expect(bar(page, /穿越地洞 Game Jam/)).toBeVisible()
  } finally {
    allowResponse()
    await preferences.close()
  }
})
