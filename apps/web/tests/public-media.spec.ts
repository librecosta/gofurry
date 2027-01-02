import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { publishedMediaURL } from '../src/games/published-media'

const host = 'https://video.akamai.steamstatic.com/'
const imgHost = 'https://shared.steamstatic.com/'
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jtyQAAAAASUVORK5CYII=', 'base64')
const fixture = '/games/p00000000000000'
const path = (index: number) => fixture + index + '/gallery'

async function images(page: Page) {
  await page.route(/^https:\/\/[^/]+\/.+\.(?:jpg|png|webp)$/, route => route.request().url().includes('/bad-')
    ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ contentType: 'image/png', body: pixel }))
}

async function gallery(page: Page, index = 1) {
  await page.goto(path(index))
  return page.locator('[data-game-media]')
}

test('published URLs match the F1 asset rules and keep a separate byte limit', () => {
  const base = imgHost + 'steam/apps/1/'
  const sizeLimit = base + 'a'.repeat(2048 - base.length - 4) + '.png'
  expect(publishedMediaURL(sizeLimit)).toBe(sizeLimit)
  expect(publishedMediaURL(sizeLimit + 'a.png')).toBeUndefined()
  expect(publishedMediaURL(base + '猫'.repeat(700) + '.png')).toBeUndefined()
  expect(publishedMediaURL(base + 'hello%20world.png')).toBeTruthy()
  expect(publishedMediaURL(base + 'art.gif')).toBeTruthy()
  expect(publishedMediaURL('https://shared.st.dl.eccdnx.com/steam/apps/1/art.png')).toBeTruthy()
  expect(publishedMediaURL('https://shared.cdn.steamchina.queniuam.com/store_item_assets/steam/apps/1/art.png')).toBeTruthy()
  expect(publishedMediaURL('https://shared.st.dl.eccdnx.com/other/art.png')).toBeUndefined()
  expect(publishedMediaURL(host + 'clip.mp4', '.m3u8')).toBeUndefined()
  expect(publishedMediaURL(host + 'clip.MPD', '.mpd')).toBeTruthy()
  expect(publishedMediaURL(host + 'fragment.m4s', 'stream')).toBeTruthy()
  for (const raw of [
    'http://shared.steamstatic.com/test.png', 'https://steamstatic.com.evil.test/test.png',
    'https://xsteamstatic.com/test.png', 'https://.steamstatic.com/test.png',
    'https://name@shared.steamstatic.com/test.png', 'https://shared.steamstatic.com:444/test.png',
    base + 'img.png?', base + 'img.png#', base + '../img.png', base + '%2e%2e/img.png',
    base + '%252e/img.png', base + 'a%2Fb.png', base + 'a%5Cb.png', base + 'a%00b.png',
    base + 'a%ZZ.png', base + 'a%FF.png', base + 'a\u200fb.png',
  ]) expect(publishedMediaURL(raw), raw).toBeUndefined()
})

test('SSR/no-JS shows the published cover and direct links with locale fallback', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false })
  try {
    await images(page)
    const response = await page.goto('/zh' + fixture + '1/gallery')
    expect(response?.status()).toBe(200)
    const csp = response?.headers()['content-security-policy']
    expect(csp).toContain("media-src 'self' blob: https://*.steamstatic.com")
    expect(csp).toContain("connect-src 'self' https://*.steamstatic.com")
    expect(csp?.split('connect-src')[1]).not.toContain('blob:')
    await expect(page.getByRole('heading', { name: '正式游戏', level: 1 })).toBeVisible()
    await expect(page.locator('[data-game-profile] img')).toHaveAttribute('src', /\/cover\.jpg$/)
    await expect(page.getByRole('link', { name: '截图 1' })).toHaveAttribute('href', /z-full\.jpg$/)
    await expect(page.getByRole('link', { name: 'Direct trailer' })).toHaveAttribute('href', /direct\.mp4$/)
    await expect(page.locator('video')).toHaveCount(0)
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', /\/games\/p000000000000001\/gallery$/)
  } finally { await page.close() }
})

test('published rich details render in no-JavaScript SSR alongside the media gallery', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })
  try {
    await images(page)
    expect((await page.goto('/zh' + fixture + '1/gallery'))?.status()).toBe(200)
    const details = page.locator('section').filter({ has: page.getByRole('heading', { name: '关于游戏', exact: true }) })
    await expect(details.getByRole('heading', { name: 'Field report' })).toBeVisible()
    await expect(details.locator('[lang=en]').getByText('First item')).toBeVisible()
    const website = page.getByRole('link', { name: '游戏官网' })
    await expect(website).toHaveAttribute('rel', 'noopener')
    await expect(details.getByRole('link', { name: 'Source notes' })).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    await expect(website).toHaveAttribute('href', 'https://example.test/game#start')
    await expect(page.getByRole('link', { name: 'Direct trailer' })).toBeVisible()
    await page.goto('/zh' + fixture + '1/gallery?tab=information')
    await expect(page.getByText('4 GB memory')).toBeVisible()
    await expect(page.getByRole('table', { name: /Steam 语言详情/ }).getByRole('rowheader')).toHaveText(['简体中文', '英语'])
    await page.goto(path(2))
    await expect(page.getByRole('heading', { name: 'About the game' })).toHaveCount(0)
  } finally { await page.close() }
})

test('language facts distinguish unknown from unsupported and keep only editorial extras', async ({ page }) => {
  await images(page)
  await page.goto(path(1) + '?tab=information')
  const table = page.getByRole('table', { name: 'Steam language details (2) · Steam App 1' })
  const chinese = table.getByRole('row').filter({ hasText: 'Simplified Chinese' })
  await expect(chinese.getByRole('img', { name: 'Supported', exact: true })).toHaveCount(2)
  await expect(chinese.getByRole('img', { name: 'Not supported' })).toHaveText('—')
  await expect(table.getByRole('img', { name: 'Unknown' })).toHaveText(['?', '?', '?'])
  const languages = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Supported languages' }) })
  await expect(languages.getByRole('listitem')).toHaveText(['French'])
  const heading = page.getByRole('heading', { name: 'System requirements' })
  const platform = page.getByText('macOS', { exact: true })
  const middle = (el: typeof heading) => el.evaluate(node => {
    const box = node.getBoundingClientRect()
    return box.top + box.height / 2
  })
  expect(Math.abs(await middle(heading) - await middle(platform))).toBeLessThan(2)
  await platform.click()
  await expect(page.getByText('macOS 14')).toBeVisible()
  await page.getByText('Linux', { exact: true }).click()
  await expect(page.getByText('Ubuntu')).toBeVisible()
  await page.goto(path(4) + '?tab=information')
  await expect(languages.getByRole('listitem')).toHaveText(['German'])
  await expect(languages.getByRole('table')).toHaveCount(0)
})

for (const [width, colorScheme] of [[390, 'dark'], [1280, 'light']] as const) {
  test('published images keep fixed dimensions, editorial order and keyboard preview at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await images(page)
    const requested: string[] = []
    page.on('request', request => requested.push(request.url()))
    const media = await gallery(page)
    const thumb = (name: string) => media.locator('ul').first().getByRole('button', { name, exact: true })
    const shot = thumb('Screenshot 1')
    const expand = media.getByRole('button', { name: 'Enter web fullscreen' })
    const dialog = page.getByRole('dialog')
    await expect(shot).toHaveAttribute('aria-current', 'true')
    await expect(shot.locator('img')).toHaveAttribute('src', /z-thumb\.jpg$/)
    await thumb('Screenshot 2').scrollIntoViewIfNeeded()
    await expect(thumb('Screenshot 2').locator('img')).toHaveAttribute('src', /a-full\.jpg$/)
    await expect(thumb('Community icon')).toHaveCount(0)
    const overviewStrip = await media.locator('ul').first().boundingBox()
    expect(overviewStrip?.height).toBeLessThan(width === 390 ? 65 : 100)
    expect(requested.some(url => /legacy\.jpg|hls\.light|\.m3u8/.test(url))).toBe(false)
    await expand.focus()
    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('img', { name: 'Screenshot 1' })).toHaveAttribute('src', /z-full\.jpg$/)
    await dialog.getByRole('button', { name: 'Exit web fullscreen' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(dialog.getByRole('img', { name: 'Screenshot 2' })).toHaveAttribute('src', /a-full\.jpg$/)
    await page.keyboard.press('ArrowRight')
    await expect(dialog.getByRole('status')).toHaveText('This media could not be loaded.')
    expect(await dialog.evaluate(node => node.getBoundingClientRect().right <= innerWidth)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(expand).toBeFocused()
    await expect(thumb('Screenshot 3')).toHaveAttribute('aria-current', 'true')
    await thumb('Screenshot 4').click()
    await expand.click()
    await expect(dialog.getByRole('img', { name: 'Screenshot 4' })).toHaveAttribute('src', /fallback-thumb\.jpg$/)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tab', { name: 'Media', exact: true })).toHaveCount(0)
    await gallery(page, 5)
    await expect(thumb('Library hero')).toHaveCount(1)
    await expect(thumb('Library hero').locator('img')).toHaveAttribute('src', /hero\.png$/)
    await expect(thumb('Community icon').locator('img')).toHaveAttribute('src', /shared\.st\.dl\.eccdnx\.com/)
    await thumb('Library hero').click()
    await expect(media.getByRole('img', { name: 'Library hero' })).toHaveAttribute('src', /hero_2x\.png$/)
    await expect(thumb('Library logo')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
}

test('legacy media links return to the overview with every published gallery page', async ({ page }) => {
  await images(page)
  await page.goto(path(8) + '?tab=media&market=us')
  await expect(page).toHaveURL(path(8) + '?market=us')
  const media = page.locator('[data-game-media]')
  await expect(page.getByRole('tab')).toHaveText(['Overview', 'Information', 'Insights', 'Official news', 'Reviews'])
  const thumbs = media.locator('ul button')
  await expect(thumbs).toHaveCount(18)
  await expect(thumbs.nth(16)).toHaveAccessibleName('Direct trailer')
  await media.getByRole('button', { name: 'Previous media' }).click()
  await expect(thumbs.last()).toHaveAttribute('aria-current', 'true')
  await expect(media.getByRole('img', { name: 'Screenshot 17' })).toHaveAttribute('src', /last\.jpg$/)
  await expect(media.getByRole('scrollbar')).toHaveAttribute('aria-valuenow', '100')
})

test('official stories load on scroll and a failed batch only retries explicitly', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 540 })
  await images(page)
  let requests = 0
  await page.route('**/_serverFn/**', route => {
    if (!route.request().url().includes('next')) return route.continue()
    return ++requests === 1 ? route.fulfill({ status: 503, body: '' }) : route.continue()
  })
  await page.goto(path(8) + '?tab=news')
  const list = page.locator('#news')
  const rows = list.getByRole('listitem')
  await expect(rows).toHaveCount(6)
  await expect(list.getByRole('heading')).toHaveCount(0)
  await expect(list.getByRole('button', { name: 'Load more' })).toHaveCount(0)
  expect(requests).toBe(0)
  await rows.last().scrollIntoViewIfNeeded()
  await list.getByRole('button', { name: 'Retry' }).click()
  await expect(rows).toHaveCount(8)
  await expect(list.getByText('No more content')).toBeVisible()
  expect(requests).toBe(2)
  await page.getByRole('tab', { name: 'Information' }).click()
  await page.getByRole('tab', { name: 'Official news' }).click()
  await rows.last().scrollIntoViewIfNeeded()
  await expect(rows).toHaveCount(8)
  expect(requests).toBe(3)
})

test('game reviews go directly from the summary to counted filters and sorting', async ({ page }) => {
  await images(page)
  await page.route('**/community-data', route => {
    const { action, positive } = route.request().postDataJSON()
    if (action !== 'reviews') return route.fulfill({ json: { items: [], more: false } })
    const items = [true, false].map((vote, index) => ({
      id: 'qa0000000000000' + index, body: 'Local review ' + index, positive: vote, likes: index,
      created: '2026-09-01T08:00:00Z', status: 'published',
    })).filter(row => positive === undefined || row.positive === positive)
    return route.fulfill({ json: { yes: 1, no: 1, texts: 2, text_yes: 1, own: null, items, more: false } })
  })
  await page.goto(path(1) + '?tab=reviews')
  const rows = page.locator('article[id^="review-"]')
  await expect(rows).toHaveCount(2)
  await expect(page.getByRole('heading', { name: /Written reviews/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'All 2', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Not recommended 1', exact: true }).click()
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Local review 1')
  await page.getByRole('button', { name: /Sort · Newest/ }).click()
  await page.getByRole('menuitemradio', { name: 'Most liked' }).click()
  await expect(page).toHaveURL(/sort=popular/)
  expect(new URL(page.url()).searchParams.get('attitude')).toBe('no')
})

test('share opens with an unselected canonical link and five direct web intents', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    const systemShare = () => { throw new Error('The share popover called a system sharing API') }
    Object.defineProperty(navigator, 'share', { value: systemShare })
    Object.defineProperty(navigator, 'canShare', { value: systemShare })
  })
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  await images(page)
  await page.goto(path(1) + '?tab=media')
  const trigger = page.getByRole('button', { name: 'Share game' })
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Share link' })
  const input = dialog.getByRole('textbox', { name: 'Public link' })
  const title = await page.locator('[data-game-profile] h1').innerText()
  const canonical = (await page.locator('link[rel=canonical]').getAttribute('href'))!
  expect(await input.inputValue()).toBe(canonical)
  expect(await input.evaluate(el => (el as HTMLInputElement).selectionStart === (el as HTMLInputElement).selectionEnd)).toBe(true)
  expect(await dialog.getByRole('link').count()).toBe(5)
  for (const [platform, endpoint, expected] of [
    ['X', 'https://x.com/intent/tweet', { url: canonical, text: title }],
    ['Telegram', 'https://t.me/share/url', { url: canonical, text: title }],
    ['Bluesky', 'https://bsky.app/intent/compose', { text: title + '\n' + canonical }],
    ['Facebook', 'https://www.facebook.com/sharer/sharer.php', { u: canonical }],
    ['WhatsApp', 'https://wa.me/', { text: title + '\n' + canonical }],
  ] as const) {
    const link = dialog.getByRole('link', { name: platform })
    const to = new URL((await link.getAttribute('href'))!)
    expect(to.origin + to.pathname).toBe(endpoint)
    expect(Object.fromEntries(to.searchParams)).toEqual(expected)
    await expect(link).toHaveAttribute('target', '_blank')
  }
  const height = await dialog.evaluate(el => el.clientHeight)
  await dialog.getByRole('button', { name: 'Copy link' }).click()
  await expect(page.getByRole('button', { name: 'Dismiss notification' })).toBeVisible()
  await expect(page.locator('[data-tone="success"]').getByText('Link copied', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(canonical)
  expect(await dialog.evaluate(el => el.clientHeight)).toBe(height)
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', { value: () => Promise.reject(new Error('Clipboard denied')) })
  })
  await dialog.getByRole('button', { name: 'Copy link' }).click()
  await expect(page.locator('[data-tone="danger"]').getByText('Could not copy. Copy the selected link manually.')).toBeVisible()
  await expect(input).toBeFocused()
  expect(await input.evaluate(el => (el as HTMLInputElement).selectionEnd)).toBe(canonical.length)
  expect(await dialog.evaluate(el => el.clientHeight)).toBe(height)
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  expect(errors).toEqual([])
})

test('catalog entry and exit keep one document, its media policy and scroll history', async ({ page, request }) => {
  await images(page)
  const directory = await page.goto('/games/directory')
  expect(directory?.status()).toBe(200)
  const csp = directory?.headers()['content-security-policy']
  expect(csp).toContain("media-src 'self' blob:")
  expect((await request.get(path(1))).headers()['content-security-policy']).toBe(csp)
  const link = page.getByRole('link', { name: 'Published game' })
  await link.scrollIntoViewIfNeeded()
  // The last row triggers the fixture's second batch. Measure once the directory can restore it.
  await expect(page.getByRole('link', { name: 'Other game 35' })).toBeAttached()
  const scrollY = await page.evaluate(() => window.scrollY)
  expect(scrollY).toBeGreaterThan(500)
  await page.evaluate(() => { document.body.dataset.mediaTestDocument = 'original' })
  await link.click()
  await expect(page.getByRole('heading', { name: 'Published game', level: 1 })).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-media-test-document', 'original')
  await page.goBack()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(scrollY - 16)
  await link.click()
  await page.getByRole('main').getByRole('link', { name: 'Game directory' }).click()
  await expect(page).toHaveURL(/\/games\/directory$/)
  await expect(page.locator('body')).toHaveAttribute('data-media-test-document', 'original')
})

test('empty or missing published media omits the gallery while individual media still open', async ({ page }) => {
  await images(page)
  for (const index of [2, 3]) {
    await page.goto(path(index))
    await expect(page.locator('[data-game-media]')).toHaveCount(0)
  }
  for (const [index, name] of [[4, 'HLS trailer'], [5, 'Library hero'], [6, 'Screenshot 1']] as const) {
    const media = await gallery(page, index)
    await expect(media.getByRole('button', { name, exact: true })).toBeVisible()
    if (index === 4) {
      await expect(media.locator('ul button')).toHaveCount(1)
      await expect(media.getByRole('scrollbar')).toBeDisabled()
      await expect(media.getByRole('button', { name: 'Next media' })).toBeDisabled()
      await expect(media.getByRole('button', { name: 'Previous media' })).toBeDisabled()
    }
  }
})

test('shared managed images and official video pages use the same published gallery', async ({ page }) => {
  await images(page)
  const media = await gallery(page, 7)
  await expect(page.locator('[data-game-profile] img')).toHaveAttribute('src', /\/games\/images\/[a-f0-9]{64}\.webp$/)
  await media.getByRole('button', { name: 'Official presentation' }).click()
  await expect(media.getByRole('link', { name: 'Watch Official presentation' })).toHaveAttribute('href', 'https://video.example.test/watch/7')
  await expect(media.locator('video')).toHaveCount(0)
})

test('preview rail scrolls independently, dragging never selects and stepping reveals the active item', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 840 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await images(page)
  const media = await gallery(page)
  const track = media.getByRole('scrollbar')
  const buttons = media.locator('ul button')
  await expect(media.getByText('View all media')).toHaveCount(0)
  const strip = media.locator('ul')
  await expect.poll(() => strip.evaluate(el => el.nextElementSibling!.getBoundingClientRect().top - el.getBoundingClientRect().bottom)).toBe(0)
  const forward = media.getByRole('button', { name: 'Next media' })
  const back = media.getByRole('button', { name: 'Previous media' })
  await forward.click()
  await expect(buttons.nth(1)).toHaveAttribute('aria-current', 'true')
  await expect(strip).toHaveJSProperty('scrollLeft', 0)
  await back.click()
  await back.click()
  await expect(buttons.last()).toHaveAttribute('aria-current', 'true')
  await expect(track).toHaveAttribute('aria-valuenow', '100')
  await forward.click()
  await expect(buttons.first()).toHaveAttribute('aria-current', 'true')
  await track.press('End')
  await expect(track).toHaveAttribute('aria-valuenow', '100')
  await track.press('Home')
  await expect(track).toHaveAttribute('aria-valuenow', '0')
  const box = (await buttons.nth(2).boundingBox())!
  await page.mouse.move(box.x + 40, box.y + 16)
  await page.mouse.down()
  await page.mouse.move(box.x - 90, box.y + 16, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => media.locator('ul').evaluate(el => el.scrollLeft)).toBeGreaterThan(100)
  await expect(buttons.first()).toHaveAttribute('aria-current', 'true')
  await media.getByRole('button', { name: 'Previous', exact: true }).click()
  await expect(buttons.last()).toHaveAttribute('aria-current', 'true')
  await expect(track).toHaveAttribute('aria-valuenow', '100')
  await media.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(buttons.first()).toHaveAttribute('aria-current', 'true')
  await expect(track).toHaveAttribute('aria-valuenow', '0')
  await gallery(page, 7)
  await expect(media.getByRole('button', { name: 'Official presentation' })).toBeVisible()
  await expect(track).toBeVisible()
  await expect(track).toBeDisabled()
  await expect(forward).toBeEnabled()
  await expect(back).toBeEnabled()
  await page.getByRole('tab', { name: 'Reviews', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Reviews', exact: true })).toBeInViewport({ ratio: .98 })
})

test('centered scroll gauge stays above the footer without losing the end of its range', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 540 })
  await images(page)
  await gallery(page)
  const gauge = page.locator('[data-document-scroll-gauge]')
  const footer = page.getByRole('contentinfo')
  await expect(gauge).toBeVisible()
  const start = (await gauge.boundingBox())!
  await gauge.press('End')
  await expect(gauge).toHaveAttribute('aria-valuenow', '100')
  const end = (await gauge.boundingBox())!
  expect(end.y + end.height).toBeLessThan((await footer.boundingBox())!.y)
  expect(end.x).toBe(start.x)
  await gauge.press('Home')
  await expect(gauge).toHaveAttribute('aria-valuenow', '0')
  expect(await gauge.boundingBox()).toEqual(start)
  await page.setViewportSize({ width: 1280, height: 540 })
  await expect(gauge).toBeHidden()
})

test('short strips keep a full inert thumb and working media buttons', async ({ page }) => {
  await images(page)
  const media = await gallery(page, 6)
  const track = media.getByRole('scrollbar')
  const strip = media.locator('ul')
  await expect(track).toBeVisible()
  await expect(track).toBeDisabled()
  const box = (await track.boundingBox())!
  expect(await track.locator('div').boundingBox()).toEqual(box)
  await page.mouse.move(box.x + 5, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 5, box.y + box.height / 2)
  await page.mouse.up()
  await expect(strip).toHaveJSProperty('scrollLeft', 0)
  await media.getByRole('button', { name: 'Next media' }).click()
  await expect(strip.getByRole('button', { name: 'Screenshot 2' })).toHaveAttribute('aria-current', 'true')
  await media.getByRole('button', { name: 'Previous media' }).click()
  await expect(strip.getByRole('button', { name: 'Screenshot 1' })).toHaveAttribute('aria-current', 'true')
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(track).toBeEnabled()
  await page.setViewportSize({ width: 1280, height: 820 })
  await expect(track).toBeDisabled()
})

test('thumbnail drag matches scrollLeft during reversals and stays put after release', async ({ page }) => {
  await images(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const media = await gallery(page)
  const track = media.getByRole('scrollbar')
  const handle = track.locator('div')
  await handle.scrollIntoViewIfNeeded()
  const rect = (await handle.boundingBox())!
  const x = rect.x + rect.width / 2
  const y = rect.y + rect.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  const sample = () => track.evaluate(el => {
    const box = el.getBoundingClientRect()
    const left = el.firstElementChild!.getBoundingClientRect().left - box.left
    const rail = document.getElementById(el.getAttribute('aria-controls')!)!
    return { scroll: rail.scrollLeft, left, expected: rail.scrollLeft / rail.scrollWidth * box.width }
  })
  for (const delta of [20, 90, 200, 120, 35]) {
    await page.mouse.move(x + delta, y)
    const { left, expected } = await sample()
    expect(Math.abs(left - expected)).toBeLessThan(1)
  }
  const released = await sample()
  expect(released.scroll).toBeGreaterThan(0)
  await page.mouse.up()
  for (let i = 0; i < 10; i++) {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    expect(await sample()).toEqual(released)
  }
  await expect(media.locator('ul button').first()).toHaveAttribute('aria-current', 'true')
})

test('image and video use one stage for theater and fullscreen', async ({ page }) => {
  await images(page)
  const media = await gallery(page)
  const button = (name: string) => media.getByRole('button', { name, exact: true })
  await page.mouse.move(0, 0)
  await expect(button('Enter theater mode')).toBeVisible()
  await button('Enter fullscreen').click()
  await expect(button('Exit fullscreen')).toBeVisible()
  const full = await page.evaluateHandle(() => document.fullscreenElement)
  await page.keyboard.press('ArrowLeft')
  await expect(button('Previous')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(button('Next')).toBeFocused()
  await button('Previous').click()
  expect(await full.evaluate(el => el !== null && el === document.fullscreenElement)).toBe(true)
  await button('Next').click()
  await button('Exit fullscreen').click()
  await expect(button('Enter fullscreen')).toBeVisible()
  await button('Enter theater mode').scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => scrollY)
  await button('Enter theater mode').click()
  const dialog = media.getByRole('dialog')
  const title = dialog.getByText('Published game · Trailers and screenshots')
  await expect(title).toBeVisible()
  await expect(dialog.getByText('1 / 8')).toBeVisible()
  const theater = await dialog.boundingBox()
  expect(theater!.x).toBeGreaterThan(0)
  expect(theater!.y).toBeGreaterThan(0)
  await button('Enter web fullscreen').click()
  await expect(title).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await expect(media.locator('ul')).toBeHidden()
  await expect(page.locator('html')).toHaveCSS('overflow', 'hidden')
  await button('Previous').click()
  await expect(button('Exit web fullscreen')).toBeVisible()
  await button('Next').click()
  await button('Enter fullscreen').click()
  await button('Exit fullscreen').click()
  await button('Exit web fullscreen').click()
  await expect(title).toBeVisible()
  expect(await dialog.boundingBox()).toEqual(theater)
  await button('Next').click()
  await expect(dialog.getByText('2 / 8')).toBeVisible()
  await button('Close').click()
  await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden')
  expect(await page.evaluate(() => scrollY)).toBe(before)
  await expect(media.getByRole('dialog')).toHaveCount(0)
})

test('introduction preserves sanitized videos and respects demo playback preferences', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await images(page)
  await page.route(host + '**/direct.*', route => {
    const ext = route.request().url().split('.').at(-1)
    return route.fulfill({ path: 'tests/fixtures/public-media/direct.' + ext, contentType: 'video/' + ext })
  })
  await page.goto(path(3))
  const body = page.locator('[data-introduction]')
  const demo = body.locator('video[loop]')
  const clip = body.locator('video:not([loop])')
  await expect(body.getByRole('button', { name: 'Play demo' })).toBeVisible()
  await expect(body.locator('video[controls]')).toHaveCount(0)
  await expect(body.locator('p').first()).toBeHidden()
  await expect(body.getByRole('heading', { name: 'Trailer' })).toBeVisible()
  await demo.scrollIntoViewIfNeeded()
  expect(await demo.evaluate((el: HTMLVideoElement) => el.paused && el.muted)).toBe(true)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect.poll(() => demo.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(0)
  await body.getByRole('button', { name: 'Pause demo' }).click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(body.getByRole('button', { name: 'Play demo' })).toBeVisible()
  await body.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => clip.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(0)
  await expect(body.getByRole('slider', { name: 'Video position' })).toBeEnabled()
  await page.getByRole('tab', { name: 'Information' }).click()
  await expect(body).toHaveCount(0)
})

test('hover previews a real frame without seeking and theater keeps the active player', async ({ page }) => {
  await images(page)
  const body = readFileSync('tests/fixtures/public-media/direct.mp4')
  await page.route(host + '**/direct.mp4', route => route.fulfill({
    body, status: 206, contentType: 'video/mp4', headers: {
      'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes',
      'Content-Range': 'bytes 0-' + (body.length - 1) + '/' + body.length,
    },
  }))
  const media = await gallery(page)
  const next = media.getByRole('button', { name: 'Next', exact: true })
  await page.mouse.move(0, 0)
  await expect(next).toHaveCSS('opacity', '0')
  await expect(next).toHaveCSS('transition-delay', '0.42s')
  await expect(next).toHaveCSS('transition-duration', '0.42s')
  await next.hover()
  await expect(next).toHaveCSS('transition-delay', '0s')
  await expect(next).toHaveCSS('opacity', '1')
  const offsets = () => media.locator('dialog button[aria-label*="Enter"] svg').evaluateAll(icons =>
    icons.map(icon => {
      const box = icon.getBoundingClientRect()
      return icon.closest('dialog')!.getBoundingClientRect().bottom - box.y - box.height / 2
    }))
  const imageOffsets = await offsets()
  expect(imageOffsets).toHaveLength(3)
  await media.getByRole('button', { name: 'Direct trailer' }).click()
  const video = media.locator('video')
  const position = media.getByRole('slider', { name: 'Video position' })
  await expect(position).toBeEnabled()
  expect(await offsets()).toEqual(imageOffsets)
  const thickness = () => position.locator('..').locator('div').first().evaluate(el => el.getBoundingClientRect().height)
  const initial = await thickness()
  await position.hover()
  expect(await thickness()).toBe(initial)
  await expect(media.locator('canvas')).toBeVisible()
  expect(await video.evaluate(v => (v as HTMLVideoElement).currentTime)).toBe(0)
  const theater = media.getByRole('button', { name: 'Enter theater mode' })
  await theater.hover()
  await expect(media.locator('canvas')).toHaveCount(0)
  await expect.poll(() => theater.evaluate(el => getComputedStyle(el, '::after').opacity)).toBe('1')
  expect(await theater.evaluate(el => {
    const tip = getComputedStyle(el, '::after')
    const right = el.getBoundingClientRect().x + parseFloat(tip.left) + parseFloat(tip.width)
    return [tip.transitionDelay, tip.transitionDuration, right <= el.closest('dialog')!.getBoundingClientRect().right]
  })).toEqual(['0.42s', '0.15s', true])
  const original = await video.elementHandle()
  await theater.click()
  await expect(media.getByRole('button', { name: 'Exit theater mode' })).toBeVisible()
  const web = media.getByRole('button', { name: 'Enter web fullscreen' })
  await web.click()
  const dialog = media.getByRole('dialog', { name: /Published game/ })
  await expect(dialog).toBeVisible()
  expect(await original?.evaluate(el => el.isConnected && !!el.closest(':modal'))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeVisible()
  await expect(web).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(theater).toBeFocused()
  expect(await original?.evaluate(el => el.isConnected && !el.closest(':modal'))).toBe(true)
  await web.click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(dialog).toHaveCSS('height', '844px')
  await expect(dialog).toHaveCSS('width', '390px')
  await next.click()
  await dialog.getByRole('button', { name: 'Exit web fullscreen' }).click()
  await expect(dialog).toHaveCount(0)
})

test('brand loader follows only the current media and remains centered in all viewer modes', async ({ page }) => {
  await images(page)
  let finish!: () => void
  const hold = new Promise<void>(resolve => { finish = resolve })
  await page.route(host + '**/direct.webm', async route => {
    await hold
    await route.fulfill({ path: 'tests/fixtures/public-media/direct.webm', contentType: 'video/webm',
      headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  const media = await gallery(page)
  const button = (name: string) => media.getByRole('button', { name, exact: true })
  const loader = media.getByRole('status', { name: 'Loading…' })
  await button('WebM trailer').click()
  await page.waitForTimeout(90)
  await expect(loader).toHaveCount(0)
  await button('Screenshot 1').click()
  await page.waitForTimeout(260)
  await expect(loader).toHaveCount(0)
  await button('WebM trailer').click()
  for (const action of ['', 'Enter theater mode', 'Enter web fullscreen', 'Enter fullscreen']) {
    if (action) await button(action).click()
    await expect(loader).toBeVisible()
    await expect.poll(() => loader.evaluate(el => {
      const a = el.getBoundingClientRect()
      const b = el.closest('dialog')!.querySelector('video')!.getBoundingClientRect()
      return a.width === 68 && a.height === 68 && Math.abs(a.left + a.right - b.left - b.right) < 2 &&
        Math.abs(a.top + a.bottom - b.top - b.bottom) < 2
    })).toBe(true)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await loader.evaluate(el => getComputedStyle(el, '::after').animationName)).toBe('none')
  finish()
  await expect(loader).toHaveCount(0)
  await button('Exit fullscreen').click()
  await button('Exit web fullscreen').click()
  await button('Exit theater mode').click()
  const video = media.locator('video')
  await video.dispatchEvent('waiting')
  await page.waitForTimeout(240)
  await expect(loader).toHaveCount(0)
  // Leave enough time to exercise a stall on the two-second fixture.
  await video.evaluate(v => { (v as HTMLVideoElement).playbackRate = 0.25 })
  await button('Play').click()
  await expect.poll(() => video.evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(0.05)
  await video.dispatchEvent('waiting')
  await expect(loader).toBeVisible()
  await video.dispatchEvent('seeking')
  await expect(loader).toHaveCount(0)
  await video.dispatchEvent('waiting')
  await button('Pause').click()
  await page.waitForTimeout(240)
  await expect(loader).toHaveCount(0)
})

test('failed media offers a fresh request and clears the failure on success', async ({ page }) => {
  await images(page)
  let failed = true
  await page.route(host + '**/direct.webm', route => failed ? route.abort() :
    route.fulfill({ path: 'tests/fixtures/public-media/direct.webm', contentType: 'video/webm',
      headers: { 'Access-Control-Allow-Origin': '*' } }))
  const media = await gallery(page)
  await media.getByRole('button', { name: 'WebM trailer' }).click()
  const retry = media.getByRole('button', { name: 'Try again' })
  await expect(retry).toBeVisible()
  await expect(media.getByRole('status', { name: 'Loading…' })).toHaveCount(0)
  failed = false
  await retry.click()
  await expect.poll(() => media.locator('video').evaluate(v => (v as HTMLVideoElement).readyState)).toBeGreaterThan(1)
  await expect(media.getByRole('status')).toHaveCount(0)
  await media.getByRole('button', { name: 'Screenshot 3' }).click()
  await expect(retry).toBeVisible()
  await page.route(imgHost + '**/bad-full.jpg', route => route.fulfill({ contentType: 'image/png', body: pixel }))
  await retry.click()
  await expect(media.getByRole('img', { name: 'Screenshot 3' })).toBeVisible()
  await expect(media.getByRole('status')).toHaveCount(0)
})

test('direct formats play only after preview and release the old video on switch', async ({ page }) => {
  await images(page)
  await page.route(host + '**/direct.*', route => {
    const format = route.request().url().split('.').at(-1)
    return route.fulfill({ path: 'tests/fixtures/public-media/direct.' + format, contentType: 'video/' + format,
      headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  const urls: string[] = []
  page.on('request', req => urls.push(req.url()))
  const media = await gallery(page)
  expect(urls.some(url => /direct\.|hls\.light|\.m3u8/.test(url))).toBe(false)
  await media.getByRole('button', { name: 'Direct trailer' }).click()
  const video = media.locator('video')
  async function play(ext: string) {
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1)
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused && !v.autoplay && v.currentTime === 0)).toBe(true)
    await expect(video).toHaveAttribute('src', new RegExp('direct\\.' + ext + '$'))
    expect(await video.evaluate((v: HTMLVideoElement) => v.controls)).toBe(false)
    await media.getByRole('button', { name: 'Play', exact: true }).click()
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(.15)
  }
  await play('mp4')
  await media.getByRole('button', { name: 'Pause', exact: true }).click()
  await media.getByRole('slider', { name: 'Video position' }).press('Home')
  const volume = media.getByRole('slider', { name: 'Volume', includeHidden: true })
  await expect(volume).toBeHidden()
  await media.getByRole('button', { name: 'Mute', exact: true }).focus()
  await expect(volume).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(volume).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.volume)).toBe(.99)
  await media.getByRole('button', { name: 'Mute', exact: true }).click()
  const settings = media.getByRole('button', { name: 'Playback speed' })
  await settings.click()
  const rates = media.getByRole('menu')
  await expect(rates.getByRole('menuitemradio')).toHaveText(['0.5×', '0.75×', '1×', '1.25×', '1.5×', '2×'])
  await expect(rates.getByRole('menuitemradio', { checked: true })).toHaveText('1×')
  await rates.getByText('1.5×', { exact: true }).click()
  await expect(rates).toHaveCount(0)
  await settings.click()
  await expect(rates.getByRole('menuitemradio', { checked: true })).toHaveText('1.5×')
  await page.keyboard.press('Escape')
  await expect(settings).toBeFocused()
  await expect(rates).toHaveCount(0)
  expect(await video.evaluate((v: HTMLVideoElement) => [v.paused, v.currentTime, v.volume, v.muted, v.playbackRate])).toEqual([true, 0, .99, true, 1.5])
  await media.getByRole('button', { name: 'Enter fullscreen' }).click()
  await media.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true)
  const first = await video.elementHandle()
  await media.getByRole('button', { name: 'WebM trailer' }).click()
  await expect(video).toHaveAccessibleName('WebM trailer')
  await play('webm')
  expect(await first?.evaluate((v: HTMLVideoElement) => !v.isConnected && v.paused && !v.hasAttribute('src'))).toBe(true)
  const second = await video.elementHandle()
  await media.getByRole('button', { name: 'DASH trailer' }).click()
  await expect(media.getByRole('status')).toContainText('uses DASH')
  expect(await second?.evaluate((v: HTMLVideoElement) => !v.isConnected && v.paused && !v.hasAttribute('src'))).toBe(true)
  await expect(media.getByRole('img', { name: 'DASH trailer' })).toBeVisible()
  await media.getByRole('button', { name: '<em>Poster only</em>' }).click()
  await expect(media.getByRole('status')).toContainText('No playable source')
  await expect(media.locator('em')).toHaveCount(0)
  expect(urls.some(url => /only\.mpd|wrong\.mp4|hls\.light|\.m3u8/.test(url))).toBe(false)
})

test('decode error tries HLS and CORS failure is contained in the media browser', async ({ page }) => {
  await images(page)
  await page.addInitScript(() => {
    const canPlay = HTMLMediaElement.prototype.canPlayType
    HTMLMediaElement.prototype.canPlayType = function(type) {
      return type === 'application/vnd.apple.mpegurl' ? '' : canPlay.call(this, type)
    }
  })
  await page.route(host + '**/direct.mp4', route => route.fulfill({
    contentType: 'video/mp4', body: 'not a video', headers: { 'Access-Control-Allow-Origin': '*' },
  }))
  await page.route(host + '**/fallback.m3u8', route => route.fulfill({
    contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n',
  }))
  const media = await gallery(page)
  const manifest = page.waitForRequest(host + '**/fallback.m3u8')
  await media.getByRole('button', { name: 'Direct trailer' }).click()
  await manifest
  await expect(media.getByRole('status')).toHaveText('The Steam stream could not be loaded.')
  await expect(media.getByRole('img', { name: 'Direct trailer' })).toBeVisible()
  await page.getByRole('tab', { name: 'Information' }).click()
  await expect(page.locator('video')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Published game', level: 1 })).toBeVisible()
})

test('HLS rejects an external resource before fetch and closing cancels a delayed import', async ({ page }) => {
  await images(page)
  await page.addInitScript(() => {
    const canPlay = HTMLMediaElement.prototype.canPlayType
    HTMLMediaElement.prototype.canPlayType = function(type) {
      return type === 'application/vnd.apple.mpegurl' ? '' : canPlay.call(this, type)
    }
  })
  let allowChunk = () => {}
  let chunkStarted = () => {}
  const delayed = new Promise<void>(resolve => { allowChunk = resolve })
  const started = new Promise<void>(resolve => { chunkStarted = resolve })
  await page.route('**/hls.light-*.js', async route => {
    chunkStarted()
    await delayed
    await route.continue()
  })
  const urls: string[] = []
  page.on('request', req => urls.push(req.url()))
  await page.route(host + '**/only.m3u8', route => route.fulfill({
    contentType: 'application/vnd.apple.mpegurl', headers: { 'Access-Control-Allow-Origin': '*' },
    body: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=80000\nhttps://media-outside.invalid/child.m3u8\n',
  }))
  const media = await gallery(page, 4)
  await started
  await page.getByRole('tab', { name: 'Information' }).click()
  await expect(page.locator('video')).toHaveCount(0)
  const script = page.waitForResponse(/\/hls\.light-.*\.js$/)
  allowChunk()
  expect((await script).ok()).toBe(true)
  expect(urls.some(url => url.endsWith('only.m3u8'))).toBe(false)
  await page.getByRole('tab', { name: 'Overview' }).click()
  await expect(media.getByRole('status')).toHaveText('The Steam stream could not be loaded.')
  expect(urls.some(url => url.endsWith('only.m3u8'))).toBe(true)
  expect(urls.some(url => url.includes('media-outside.invalid'))).toBe(false)
})

test('rich links retain source policy and store clicks count only actual visits', async ({ page, context }) => {
  const events: unknown[] = []
  await images(page)
  await context.route('https://store.steampowered.com/**', route => route.fulfill({ body: 'Store' }))
  await page.route('**/interactions', route => {
    const data = route.request().postDataJSON()
    if (data.type === 'outbound_click') events.push(data)
    return route.fulfill({ status: 204 })
  })
  await page.goto(path(1))
  const dialog = page.getByRole('dialog', { name: 'Leaving GoFurry' })
  await page.getByText('Source notes').click()
  const visit = dialog.getByRole('link', { name: 'Continue' })
  await expect(visit).toHaveAttribute('rel', 'noopener noreferrer nofollow')
  await expect(visit).toHaveAttribute('referrerpolicy', 'no-referrer')
  await page.keyboard.press('Escape')
  const store = page.locator('main a[href="https://store.steampowered.com/app/1/"]')
  await store.click()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  expect(events).toEqual([])
  await store.click()
  await expect(visit).toHaveAttribute('rel', 'noopener')
  const [tab] = await Promise.all([context.waitForEvent('page'), visit.click()])
  await tab.close()
  await expect.poll(() => events).toEqual([{ type: 'outbound_click', channel: '00000000-0000-7000-8000-000000000001' }])
  await store.click()
  await dialog.getByRole('button', { name: 'Disable external link warnings' }).click()
  await page.getByRole('checkbox').click()
  await page.getByRole('button', { name: 'Confirm and disable' }).click()
  await expect(dialog).toHaveCount(0)
  expect(events).toHaveLength(1)
  await expect(store).toHaveAttribute('rel', 'noopener')
  const [direct] = await Promise.all([context.waitForEvent('page'), store.click()])
  await direct.close()
  await expect.poll(() => events).toHaveLength(2)
})
