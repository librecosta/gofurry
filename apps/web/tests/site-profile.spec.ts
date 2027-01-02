import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const sfw = process.env.CATALOG_SFW_WEB!
const preview = process.env.CATALOG_PREVIEW_WEB!
const edge = process.env.CATALOG_SFW_EDGE!
const api = process.env.CATALOG_SFW_API!
const previewAPI = process.env.CATALOG_PREVIEW_API!
const id = '0000000000001001'
const path = '/sites/' + id + '/field-guide-1'
const lantern = '/sites/0000000000001002/field-guide-2'
// Fixture 39 is unreviewed in SFW and published with an NSFW rating in PREVIEW.
const ratedSiteID = '0000000000001027'
const ratedSitePath = '/sites/' + ratedSiteID + '/field-guide-39'
const asset = 'https://wallpapers.catalog.example/sites/logos/**'

test('public Site API preserves identity and isolates facts, visibility and ranked matches', async ({ request }) => {
  const key = '/api/v1/sites/' + id
  const response = await request.get(api + key)
  expect(response.status()).toBe(200)
  expect(response.headers()['x-gofurry-interactions']).toBe('enabled')
  const text = await response.text()
  const profile = JSON.parse(text)
  expect(profile).toMatchObject({ primary_category: 'community', secondary_categories: ['knowledge'] })
  expect(profile.first_published_at).toEqual(expect.any(String))
  expect(profile).not.toHaveProperty('supported_languages')
  expect(profile.addresses.map((address: { kind: string }) => address.kind)).toEqual(['primary', 'alternate', 'alternate'])
  expect(profile.logo_url).toMatch(/\/sites\/logos\/[a-f0-9]{64}\.webp$/)
  expect(profile.technology).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'http', http_status: 200, source: 'field-guide.example.com', latest_confirmed_at: expect.any(String) }),
    expect.objectContaining({ kind: 'fingerprint', technology: 'astro', first_observed_at: expect.any(String), ruleset: 'web-passive-1' }),
    expect.objectContaining({ kind: 'tls', ruleset: 'gofurry-evidence-1' }),
  ]))
  expect(text).not.toMatch(/PRIVATE-FIXTURE|rdap|certificate_sha|asset_key|target_id|other\.example/)
  const related = async (base: string) => {
    const response = await request.get(base + key)
    expect(response.status()).toBe(200)
    return ((await response.json()).related ?? []).map((item: { public_id: string; primary_category: string }) => item)
  }
  const matches = await related(api)
  expect(matches).toHaveLength(6)
  expect(matches.slice(0, 4).map((item: { primary_category: string }) => item.primary_category)).toEqual(Array(4).fill('community'))
  const ids = matches.map((item: { public_id: string }) => item.public_id)
  expect(new Set(ids).size).toBe(6)
  expect(ids).not.toContain(id)
  expect(ids).not.toContain(ratedSiteID)
  expect(ids).not.toContain('0000000000001028')
  expect(await related(api)).toEqual(matches)
  const independent = await (await request.get(previewAPI + key)).json()
  expect(independent.localizations[0].name).toBe('Cedar Commons')
  expect(independent.technology).toBeUndefined()
  const stats = (await (await request.get(api + key)).json()).stats
  expect(stats.detail_views).toBeGreaterThanOrEqual(78)
  expect(stats.outbound_clicks).toBeGreaterThanOrEqual(4)
  const low = (await (await request.get(api + '/api/v1/sites/0000000000001002')).json()).stats
  expect(low.detail_views).toEqual(expect.any(Number))
  expect(low.outbound_clicks).toEqual(expect.any(Number))
  expect(low.heat_score).toBeUndefined()
  const ratedSiteAPI = '/api/v1/sites/' + ratedSiteID
  const unreviewed = await request.get(api + ratedSiteAPI)
  expect(unreviewed.status()).toBe(404)
  expect(await unreviewed.text()).not.toContain('PRIVATE-LEGACY-BODY')
  for (const suffix of ['/related', '/stats']) expect((await request.get(api + ratedSiteAPI + suffix)).status()).toBe(404)
  const restricted = await request.get(previewAPI + ratedSiteAPI)
  expect(restricted.status()).toBe(200)
  expect(await restricted.json()).toMatchObject({ public_id: ratedSiteID, restricted: true })
  expect((await request.post(api + key, { data: { body: 'No public editing' } })).status()).toBe(405)
})

test('SSR uses real translations, canonical status and the normal publication gate', async ({ request }) => {
  for (const [base, prefix, lang, name, origin] of [
    [sfw, '/zh', 'zh', '松林兽圈', 'https://sfw.catalog.example'], [sfw, '', 'en', 'Pinewood Commons', 'https://sfw.catalog.example'],
    [preview, '', 'en', 'Cedar Commons', preview], [preview, '/zh', 'zh', '松林兽圈', preview],
  ]) {
    const response = await request.get(base + prefix + path)
    const html = await response.text()
    expect(response.status()).toBe(200)
    expect(response.headers()['x-robots-tag']).toBeUndefined()
    expect(html).toContain('<title>' + name + ' - GoFurry</title>')
    expect(html).toMatch(/property="og:image" content="https:\/\/wallpapers\.catalog\.example\/sites\/covers\/[a-f0-9]{64}\.avif"/)
    expect(html).toContain('<html lang="' + lang + '"')
    expect(html).toContain('rel="canonical" href="' + origin + prefix + path + '"')
    expect(html).not.toMatch(/PRIVATE-FIXTURE|Runtime skeleton|Restricted specimen|Archived specimen/)
  }
  const missing = await request.get(sfw + '/zh' + lantern)
  expect(missing.status()).toBe(200)
  expect(missing.headers()['x-robots-tag']).toBeUndefined()
  expect(await missing.text()).toContain('name="robots" content="noindex, follow"')
  expect(await missing.text()).toMatch(/<h1\b[^>]*\blang="en"[^>]*>Lantern Sketchbook<\/h1>/)
  expect(await missing.text()).not.toMatch(/name="description"|hreflang="zh"|rel="canonical"/i)
  expect(await missing.text()).toMatch(/<h2[^>]*>站点统计<\/h2>/)
  const unreviewed = await request.get(sfw + '/en' + ratedSitePath)
  expect(unreviewed.status()).toBe(404)
  expect(await unreviewed.text()).not.toMatch(/PRIVATE-LEGACY-BODY|Related sites|Technology overview|Site statistics|Visit website/)
  const restricted = await request.get(preview + ratedSitePath)
  expect(restricted.status()).toBe(200)
  const html = await restricted.text()
  expect(html).toContain('Restricted specimen')
  expect(html).toContain('Visit website')
  expect(html).not.toContain('href="https://field-guide.example.com/entry/39')
  const alias = await request.get(sfw + '/en/sites/' + id + '/wrong-slug?next=ignore', { maxRedirects: 0 })
  expect(alias.status()).toBe(301)
  expect(alias.headers().location).toBe(path)
  expect((await request.get(sfw + '/fr' + path)).status()).toBe(404)
})

test('directory history and Start menu preserve the navigation path, with native outbound on failure', async ({ page, context }) => {
  await context.route(asset, route => route.fulfill({ status: 503 }))
  await context.route('https://mirror.field-guide.example.com/**', route => route.fulfill({ body: 'Alternate destination fixture' }))
  const eventsForProfile: string[] = []
  await page.route('**/interactions', route => {
    const request = route.request()
    if (new URL(request.url()).pathname === `/api/v1/sites/${id}/interactions`) {
      eventsForProfile.push(request.postDataJSON().type)
    }
    return route.fulfill({ status: 503 })
  })
  const filtered = '/sites/directory?tags=forum%2Cportfolio'
  await page.goto(edge + filtered)
  const source = page.locator('article[data-site-id="0000000000001019"]').getByRole('link', { name: 'Field Guide 25', exact: true })
  if (await source.count() === 0) await page.locator('[class*="sentinel"]').scrollIntoViewIfNeeded()
  await expect(source).toBeVisible()
  await source.scrollIntoViewIfNeeded()
  const scroll = await page.evaluate(() => scrollY)
  expect(scroll).toBeGreaterThan(50)
  await page.evaluate(() => { document.body.dataset.navigationFixture = 'retained' })
  await source.click()
  await expect(page.getByRole('heading', { level: 1, name: 'Field Guide 25' })).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-navigation-fixture', 'retained')
  await page.goBack()
  await expect(page).toHaveURL(edge + filtered)
  await expect(page.getByRole('button', { name: 'Remove Any · Forum' })).toBeVisible()
  await expect(source).toBeVisible()
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(scroll, 0)
  await page.goto(edge + '/start')
  await page.getByRole('button', { name: 'GoFurry brand' }).press('Enter')
  const menu = page.locator('[data-start-brand]')
  const sites = menu.getByRole('link', { name: 'Sites', exact: true })
  await expect(sites).toHaveAttribute('href', '/sites')
  await expect(menu.getByRole('link', { name: 'Games' })).toHaveAttribute('href', '/games')
  await sites.focus()
  await sites.press('Enter')
  await expect(page).toHaveURL(edge + '/sites')
  await expect(menu).toHaveCount(0)
  await page.getByRole('region', { name: 'Editor’s picks' }).getByRole('link', { name: 'Pinewood Commons', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Pinewood Commons' })).toBeVisible()
  const info = page.getByRole('region', { name: 'Site information' })
  await expect(info.getByText('Alternate addresses', { exact: true })).toBeVisible()
  await expect(info.getByRole('link', { name: 'https://backup.field-guide.example.com/archives' })).toBeVisible()
  const alternate = page.getByRole('link', { name: 'https://mirror.field-guide.example.com/browse?view=community', exact: true })
  await expect(alternate).toHaveAttribute('href', 'https://mirror.field-guide.example.com/browse?view=community')
  await expect(alternate).toHaveAttribute('rel', 'noopener')
  const opened = context.waitForEvent('page')
  // The dwell event confirms the detail page has hydrated before testing its outbound handler.
  await expect.poll(() => eventsForProfile.includes('detail_view'), { timeout: 10_000 }).toBe(true)
  await alternate.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Leaving GoFurry' })
  await expect(dialog).toContainText('mirror.field-guide.example.com/browse?view=community')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(alternate).toBeFocused()
  expect(eventsForProfile).not.toContain('outbound_click')
  await alternate.press('Enter')
  await dialog.getByRole('link', { name: 'Continue' }).press('Enter')
  const tab = await opened
  await expect(tab.locator('body')).toHaveText('Alternate destination fixture')
  await tab.close()
  await expect.poll(() => eventsForProfile.filter(event => event === 'outbound_click').length).toBe(1)
  await expect(info.getByRole('link', { name: 'News & Knowledge' })).toHaveAttribute('href', '/sites/directory?category=knowledge')
  await expect(info.getByRole('link', { name: 'Wiki' })).toHaveAttribute('href', '/sites/directory?tags=wiki')
})

test('site information and compact promotion survive a missing screenshot', async ({ page }) => {
  await page.route('**/sites/covers/**', route => route.fulfill({ status: 404 }))
  await page.route('**/api/v1/advertising?*', route => route.fulfill({ json: [] }))
  for (const site of [lantern, path]) {
    await page.goto(edge + site)
    const rail = page.locator('main aside:has(#site-information)')
    await rail.scrollIntoViewIfNeeded()
    await expect(rail.locator('[data-promotion]')).toHaveCount(1)
    await expect(rail.locator('[data-ratio=landscape]')).toHaveCount(0)
  }
})

async function expectProfileDivider(page: Page) {
  const rail = page.locator('main aside:has(#site-information)')
  await expect(rail).toHaveCSS('border-inline-start-width', '1px')
  const bounds = await rail.evaluate(node => {
    const { top, bottom } = node.getBoundingClientRect()
    return [top - document.querySelector('main article > header')!.getBoundingClientRect().bottom,
      bottom - document.querySelector('main')!.getBoundingClientRect().bottom]
  })
  expect(bounds).toEqual([0, 0])
}

test('site divider reaches the footer on short pages and alternate links retain keyboard feedback', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1800 })
  await page.goto(edge + lantern)
  await expectProfileDivider(page)
  await page.goto(edge + path)
  const link = page.getByRole('link', { name: 'https://mirror.field-guide.example.com/browse?view=community' })
  await expect(link).toHaveCSS('text-decoration-line', 'none')
  await link.hover()
  await expect(link).toHaveCSS('--underline-size', '1')
  await page.mouse.move(0, 0)
  await link.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(link).toBeFocused()
  await expect(link).toHaveCSS('outline-style', 'solid')
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(page.locator('main aside:has(#site-information)')).toHaveCSS('display', 'contents')
  expect(await link.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)).toBe(true)
})

test('mobile site content precedes reviews in DOM and focus order, including after a direct fragment load', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
  await page.route('**/api/v1/advertising?*', route => route.fulfill({ json: [] }))
  await page.route('**/community-data', route => route.fulfill({ json: { items: [], more: false, yes: 0, no: 0, texts: 0, own: null } }))
  await page.route('**/sites/covers/**', route => route.fulfill({
    contentType: 'image/avif', path: join(process.cwd(), '../../services/api/internal/storage/testdata/site-cover.avif'),
  }))
  await page.goto(edge + path + '#reviews')
  await expect(page.locator('#reviews')).toBeInViewport()
  const modules = page.locator('main button:has([data-ratio]), #site-about, #site-information, main summary, #site-related, main [data-promotion], #reviews')
  const order = await modules.evaluateAll(nodes => nodes.map(node => [node.id || node.tagName, node.getBoundingClientRect().top]))
  expect(order.map(row => row[0])).toEqual(['BUTTON', 'site-about', 'site-information', 'SUMMARY', 'site-related', 'A', 'reviews'])
  expect(order.every((row, i) => !i || row[1] > order[i - 1][1])).toBe(true)
  await page.locator('[aria-labelledby="site-related"] a').last().focus()
  await page.keyboard.press('Tab')
  await expect(page.locator('[data-promotion]')).toBeFocused()
  await page.getByRole('button', { name: 'View site screenshot' }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Image viewer' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  await expect(dialog).toHaveCount(0)
  await page.locator('main summary').press('Enter')
  await expect(page.getByRole('table', { name: 'Passive observation' })).toBeVisible()
  expect(await page.locator('main table').evaluate(t => t.scrollWidth <= t.parentElement!.clientWidth)).toBe(true)
  expect(errors).toEqual([])
})

test('continuous site reviews load on demand, append once and keep the same stream at mobile width', async ({ page }) => {
  const batches: number[] = []
  await page.setViewportSize({ width: 390, height: 720 })
  await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
  await page.route('**/community-data', route => {
    const request = route.request().postDataJSON()
    if (request.action === 'contributors') return route.fulfill({ json: { items: [], more: false } })
    const summary = { yes: 12, no: 1, texts: 13, text_yes: 12 }
    if (request.action === 'summary') return route.fulfill({ json: summary })
    batches.push(request.page)
    const items = Array.from({ length: request.page ? 2 : 12 }, (_, index) => {
      const n = request.page ? 12 + index : index + 1
      return { id: String(n).padStart(16, '0'), body: 'Review number ' + n, created: '2026-01-01T00:00:00Z', positive: n <= 12, likes: 0 }
    })
    return route.fulfill({ json: { ...summary, items, more: request.page === 0, own: null } })
  })
  await page.goto(edge + path)
  const section = page.locator('#reviews')
  const summary = page.getByRole('button', { name: /13 reviews/ })
  await expect(summary).toBeVisible()
  await expect(page.locator('main [role=tablist]')).toHaveCount(0)
  expect(batches).toEqual([])
  await summary.press('Enter')
  await expect(section).toBeFocused()
  await expect(section.locator('article')).toHaveCount(12)
  await expect(section.getByRole('button', { name: 'Sign in to review' })).toBeInViewport()
  await page.setViewportSize({ width: 1440, height: 800 })
  await expectProfileDivider(page)
  await section.locator('article').last().scrollIntoViewIfNeeded()
  await expect(section.locator('article')).toHaveCount(13)
  await expectProfileDivider(page)
  await expect(section.getByText('No more content')).toBeVisible()
  expect(batches).toEqual([0, 1])
  await expect(page.locator('#site-about')).toBeVisible()
})

test('site review links preserve the continuous profile and support writing, editing and deleting', async ({ page }) => {
  await page.route('**/api/v1/me', route => route.fulfill({ json: {
    authenticated: true, uid: 86522222, display_name: 'QA', session_tag: 'active', avatar: null,
    membership: { effective_tier: 'free' },
  } }))
  const changes: string[] = []
  let own: { body: string; positive: boolean; revision: number } | null = null
  await page.route('**/community-data', route => {
    const data = route.request().postDataJSON()
    if (data.action === 'contributors') return route.fulfill({ json: { items: [] } })
    if (data.action === 'save' || data.action === 'delete') {
      expect(data).toMatchObject({ kind: 'site', target: id, revision: changes.length })
      expect(route.request().headers()['x-gofurry-session']).toBe('active')
      changes.push(data.action)
      own = data.action === 'delete' ? null : {
        ...data, id: '2222222222222222', revision: changes.length, status: 'published', mine: true, likes: 0,
        author: { name: 'QA', uid: 86522222 }, created: '2026-12-01T00:00:00Z',
      }
      return route.fulfill({ json: { status: 'published' } })
    }
    return route.fulfill({ json: {
      yes: Number(!!own?.positive), no: Number(own?.positive === false), texts: Number(!!own),
      text_yes: Number(!!own?.positive), own, items: own ? [own] : [], more: false,
    } })
  })
  await page.goto(edge + path + '?tab=reviews')
  const reviews = page.locator('#reviews')
  const dialog = page.getByRole('dialog')
  const write = reviews.getByRole('button', { name: 'Write a review' })
  await expect(write).toBeInViewport()
  await expect(page.locator('#site-about')).toHaveCount(1)
  await write.click()
  await dialog.getByRole('radio', { name: 'Recommended', exact: true }).click()
  await dialog.getByRole('textbox').fill('My original review')
  await dialog.getByRole('button', { name: 'Publish review' }).click()
  await expect(reviews).toContainText('My original review')
  const actions = reviews.getByRole('button', { name: 'More actions' })
  await actions.click()
  await page.getByRole('menuitem', { name: 'Edit review' }).click()
  await dialog.getByRole('radio', { name: 'Not recommended' }).click()
  await dialog.getByRole('textbox').fill('My edited review')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(reviews).toContainText('My edited review')
  await actions.click()
  await page.getByRole('menuitem', { name: 'Delete review' }).click()
  await dialog.getByRole('button', { name: 'Confirm deletion' }).click()
  await expect(write).toBeVisible()
  await expect(reviews.locator('article')).toHaveCount(0)
  expect(changes).toEqual(['save', 'save', 'delete'])
})

test('profile renders readable columns, localized text and last-confirmed evidence in both themes', async ({ page, context }) => {
  const folder = process.env.SITE_PROFILE_SCREENSHOTS
  if (folder) await mkdir(folder, { recursive: true })
  await context.route(asset, async route => route.fulfill({
    contentType: 'image/webp',
    body: await readFile(new URL('../../../services/api/internal/storage/testdata/site-logo.webp', import.meta.url)),
  }))
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.goto(edge + path)
  await expect(page.getByRole('region', { name: 'About this site' }).locator('p')).toHaveCount(2)
  await expect(page.getByRole('region', { name: 'Site statistics' })).toContainText('Total profile views')
  const tech = page.getByRole('region', { name: 'Technology overview' })
  await expect(tech.getByText('TLS 1.3', { exact: true })).toHaveAttribute('data-tone', 'success')
  const disclosure = tech.locator('summary')
  await expect(disclosure.getByText('Astro', { exact: true })).toBeVisible()
  await expect(tech.getByText('First recorded', { exact: false })).toBeHidden()
  await disclosure.press('Enter')
  await expect(tech.getByText('First recorded', { exact: false })).toBeVisible()
  const observations = tech.getByRole('table', { name: 'Passive observation' })
  await expect(observations).toHaveAttribute('data-variant', 'striped')
  await expect(observations.getByRole('row')).toHaveCount(6)
  await expect(observations.getByText('Web framework', { exact: true })).toBeVisible()
  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(breadcrumb.getByRole('link', { name: 'Communities' })).toHaveAttribute('href', '/sites/directory?category=community')
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('Pinewood Commons')
  await expect(page.getByRole('link', { name: 'Visit website', exact: true })).toHaveAttribute('href', 'https://field-guide.example.com/entry/1?view=guide')
  await expect(page.locator('article > header img')).toBeVisible()
  await page.locator('article > header img').evaluate((img: HTMLImageElement) => img.decode())
  const about = page.getByRole('region', { name: 'About this site' })
  const related = page.getByRole('region', { name: 'Related sites' })
  expect((await related.boundingBox())!.x).toBe((await about.boundingBox())!.x)
  const info = page.getByRole('region', { name: 'Site information' })
  expect((await info.boundingBox())!.x).toBeGreaterThan((await about.boundingBox())!.x + (await about.boundingBox())!.width)
  await expect(info.getByText('First added', { exact: true })).toBeVisible()
  const header = page.locator('article > header').first()
  expect((await header.boundingBox())!.y).toBeLessThan((await info.boundingBox())!.y)
  if (folder) await page.screenshot({ path: join(folder, 'profile-desktop.jpg'), fullPage: true, type: 'jpeg', quality: 82 })
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  for (const width of [1440, 1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 })
    expect(await overflow()).toBe(false)
  }
  expect((await related.boundingBox())!.y).toBeGreaterThan((await about.boundingBox())!.y + (await about.boundingBox())!.height)
  expect((await about.boundingBox())!.y).toBeGreaterThan((await header.boundingBox())!.y)
  expect((await related.boundingBox())!.y).toBeGreaterThan((await header.boundingBox())!.y)
  await page.setViewportSize({ width: 390, height: 850 })
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Preferences' }).click()
  await page.getByRole('radio', { name: '简体中文', exact: true }).click()
  await expect(page.getByRole('heading', { name: '松林兽圈', level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: '关于网站' })).toContainText('成员会分享活动计划')
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
  if (folder) await page.screenshot({ path: join(folder, 'profile-mobile-dark.jpg'), fullPage: true, type: 'jpeg', quality: 82 })
  await page.setViewportSize({ width: 640, height: 480 })
  await page.evaluate(() => { document.documentElement.style.zoom = '2' })
  expect(await overflow()).toBe(false)
})
