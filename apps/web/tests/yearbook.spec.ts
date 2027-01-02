import { expect, test } from '@playwright/test'
import { setContentMode } from './content-confirmation'

const sfw = process.env.CATALOG_SFW_WEB!
const preview = process.env.CATALOG_PREVIEW_WEB!
const api = process.env.CATALOG_SFW_API!
const id = '000000000000000a'
const site = `/sites/${id}/example-community`
const yearbook = site + '/yearbook/2025'
const collection = `${api}/api/v1/sites/${id}/yearbooks`

test('channel yearbook uses a temporary current-year redirect, localized reports and visibility headers', async ({ request, browser, context: visitor }) => {
  const year = new Date().getUTCFullYear()
  for (const [base, locale, alternate] of [[sfw, 'en', '/zh'], [preview, 'en', '/zh']]) {
    for (const channel of ['games', 'sites']) {
      const entry = `${base}/${channel}/yearbook`
      const redirect = await request.get(entry, { maxRedirects: 0 })
      expect(redirect.status()).toBe(302)
      expect(redirect.headers().location).toBe(`/${channel}/yearbook/${year}`)
      expect(redirect.headers()['cache-control']).toBe('no-store')
      for (const suffix of ['bad', String(year + 1)]) {
        const missing = await request.get(`${entry}/${suffix}`)
        expect(missing.status()).toBe(404)
        expect(missing.headers()['cache-control']).toBe('no-store')
      }
      // Switching back to SFW retains consent. Keep anonymous redirect and 404 checks cookie-free.
      const reader = base === preview ? visitor.request : request
      if (base === preview) await setContentMode(reader, preview, 'NSFW')
      const report = await reader.get(`${entry}/${year}`)
      expect(report.status()).toBe(200)
      if (base === preview) {
        expect(report.headers()['cache-control']).toBe('private, no-store')
        expect(report.headers().vary).toMatch(/cookie/i)
        expect(report.headers()['x-robots-tag']).toBeUndefined()

        await setContentMode(reader, preview, 'SFW')
        const accepted = await reader.get(entry, { maxRedirects: 0 })
        expect(accepted.status()).toBe(302)
        expect(accepted.headers()['cache-control']).toBe('private, no-store')
        expect(accepted.headers().vary).toMatch(/cookie/i)
      } else {
        expect(report.headers()['cache-control']).toBe('public, max-age=0, must-revalidate')
      }
      const html = await report.text()
      if (channel === 'games') {
        expect(html).not.toMatch(/本年度进行中|Year in progress/)
        expect(html).toMatch(/统计截至|Data through/)
      }
      expect(html).toContain(`<html lang="${locale}"`)
      expect(html.toLowerCase()).toMatch(new RegExp(`<link rel="alternate" hreflang="${locale === 'en' ? 'zh' : 'en'}" href="[^" ]+${alternate}/${channel}/yearbook/${year}"`))
    }
  }
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'dark', reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    await page.goto(`${sfw}/zh/games/yearbook/${year}`)
    await expect(page.getByRole('heading', { level: 1, name: `${year} 游戏年鉴` })).toBeVisible()
    await expect(page.getByRole('navigation', { name: '游戏', exact: true }).getByRole('link', { name: '游戏年鉴' })).toHaveAttribute('aria-current', 'location')
    await expect(page.getByRole('button', { name: '下一年度' })).toBeDisabled()
    const picker = page.getByRole('combobox', { name: '选择年份' })
    const iconOffset = await picker.evaluate(trigger => {
      const label = [...trigger.querySelectorAll('span')].find(span => span.textContent?.trim() && getComputedStyle(span).visibility === 'visible')!
      const center = (element: Element) => {
        const { y, height } = element.getBoundingClientRect()
        return y + height / 2
      }
      return Math.abs(center(label) - center(trigger.querySelector('svg')!))
    })
    expect(iconOffset).toBeLessThanOrEqual(0.5)
    await picker.click()
    const historical = page.getByRole('option').filter({ hasNotText: String(year) }).first()
    if (await historical.count()) {
      const selected = await historical.innerText()
      await historical.click()
      await expect(page).toHaveURL(new RegExp(`/games/yearbook/${selected}$`))
      await expect(page.getByRole('heading', { level: 1, name: `${selected} 游戏年鉴` })).toBeVisible()
      await expect(page.getByRole('link', { name: '下一年度' })).toHaveAttribute('href', `/zh/games/yearbook/${year}`)
      await page.getByRole('link', { name: '下一年度' }).click()
      await expect(page).toHaveURL(new RegExp(`/games/yearbook/${year}$`))
      await expect(page.getByRole('heading', { level: 1, name: `${year} 游戏年鉴` })).toBeVisible()
      await expect(page.getByRole('link', { name: '上一年度' })).toHaveAttribute('href', `/zh/games/yearbook/${selected}`)
      await page.getByRole('link', { name: '上一年度' }).click()
      await expect(page).toHaveURL(new RegExp(`/games/yearbook/${selected}$`))
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  } finally {
    await context.close()
  }
})

test('Games Yearbook keeps rank coverage and continuous covers across breakpoints', async ({ page }) => {
  await page.goto(sfw + '/zh/games/yearbook/' + new Date().getUTCFullYear())
  const players = page.getByRole('region', { name: 'Steam 玩家表现' })
  await players.scrollIntoViewIfNeeded()
  const peak = players.getByRole('list', { name: '年度观测峰值' })
  const average = players.getByRole('list', { name: '年度样本平均在线人数' })
  await expect(peak.getByRole('link').first()).toHaveAccessibleName(/个样本 · 覆盖 [\d,]+ 天 [\d,]+$/)
  await expect(average.getByRole('link').first()).toHaveAccessibleName(/个样本 · 覆盖 [\d,]+ 天 [\d,]+\.\d$/)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 840 })
    expect((await peak.boundingBox())!.y === (await average.boundingBox())!.y).toBe(width === 1440)
    for (const list of [peak, average]) {
      const aligned = await list.getByRole('link').evaluateAll(rows => rows.every((row, i) => {
        const frame = row.querySelector('[data-ratio="game"]')!
        const cover = frame.getBoundingClientRect()
        const rect = row.getBoundingClientRect()
        const title = row.querySelector('span > strong')!.getBoundingClientRect()
        return title.x - cover.right === 8 &&
          getComputedStyle(frame).borderRadius === '0px' && cover.x === rect.x && cover.height === rect.height &&
          (!i || cover.top === rows[i - 1].getBoundingClientRect().bottom)
      }))
      expect(aligned).toBe(true)
    }
  }
})

test('Games Yearbook loads bounded releases, discoveries, players and official articles', async ({ browser }) => {
  const now = new Date()
  const year = now.getUTCFullYear()
  const releaseYear = new Date(now.getTime() - 10 * 86400000).getUTCFullYear()
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, colorScheme: 'dark', reducedMotion: 'reduce' })
  await context.route('https://**', route => route.abort())
  try {
    const page = await context.newPage()
    const workRequests: string[] = []
    page.on('request', request => {
      const url = new URL(request.url())
      if (!url.pathname.includes('/_serverFn/')) return
      const args = decodeURIComponent(url.search)
      if (args.includes('discoveries')) workRequests.push('discoveries')
      if (args.includes('releases')) workRequests.push('releases')
    })
    await page.goto(`${sfw}/zh/games/yearbook/${releaseYear}`)
    const works = page.getByRole('region', { name: '年度作品' })
    const releaseTab = works.getByRole('tab', { name: /^正式发行/ })
    const discoveryTab = works.getByRole('tab', { name: /^新增收录/ })
    await works.scrollIntoViewIfNeeded()
    await expect(releaseTab).toHaveAttribute('aria-selected', 'true')
    const releases = works.getByRole('tabpanel', { name: /^正式发行/ })
    await expect(releases.getByRole('link', { name: /狐狸图册/ })).toHaveAttribute('href', /\/games\/2000000000000000\//)
    expect(workRequests).toContain('releases')
    expect(workRequests).not.toContain('discoveries')
    if (year !== releaseYear) await page.goto(`${sfw}/zh/games/yearbook/${year}`)
    await discoveryTab.click()
    const discoveries = works.getByRole('tabpanel', { name: /^新增收录/ })
    await expect(discoveries.getByRole('link')).toHaveCount(12)
    await discoveries.getByRole('button', { name: '加载更多' }).click()
    await expect(discoveries.getByRole('link')).toHaveCount(24)
    const discoveryReads = workRequests.filter(request => request === 'discoveries').length
    await releaseTab.click()
    await expect(releaseTab).toHaveAttribute('aria-selected', 'true')
    await discoveryTab.click()
    await expect(discoveries.getByRole('link')).toHaveCount(24)
    expect(workRequests.filter(request => request === 'discoveries')).toHaveLength(discoveryReads)
    const players = page.getByRole('region', { name: 'Steam 玩家表现' })
    await players.scrollIntoViewIfNeeded()
    await expect(players.getByRole('heading', { name: '年度观测峰值' })).toBeVisible()
    const peak = players.getByRole('list', { name: '年度观测峰值' }).getByRole('link').first()
    const average = players.getByRole('list', { name: '年度样本平均在线人数' }).getByRole('link').first()
    await expect(peak).toHaveAccessibleName(/ [\d,]+$/)
    await expect(average).toHaveAccessibleName(/ [\d,]+\.\d$/)
    const chart = players.getByRole('img', { name: '每款游戏平均观测在线人数' })
    await chart.press('End')
    await expect(players.locator('[aria-live=polite]')).toContainText(/每款游戏平均观测在线人数 [\d,]+\.\d/)
    await expect(players.getByRole('table')).toBeHidden()
    await players.getByText('查看月度数据', { exact: true }).click()
    await expect(players.getByRole('table').getByRole('row')).toHaveCount(13)
    await expect(players.getByRole('cell', { name: /^[\d,]+\.\d$/ }).first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    const updates = page.getByRole('region', { name: '官方动态' })
    await updates.scrollIntoViewIfNeeded()
    await updates.getByRole('link', { name: 'Harbour dispatch 0' }).click()
    await expect(page.getByRole('heading', { name: 'Harbour dispatch 0', exact: true })).toBeVisible()
    await page.setViewportSize({ width: 1280, height: 850 })
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(`${preview}/games/yearbook/${year}`)
    const internationalWorks = page.getByRole('region', { name: 'Annual works' })
    await internationalWorks.scrollIntoViewIfNeeded()
    if (year === releaseYear) await expect(internationalWorks.getByRole('tabpanel', { name: /^Official releases/ })
      .getByRole('link', { name: /Fox Atlas International/ })).toBeVisible()
    await internationalWorks.getByRole('tab', { name: /^Newly listed games/ }).click()
    const international = internationalWorks.getByRole('tabpanel', { name: /^Newly listed games/ })
    await expect(international.getByRole('link', { name: /Fox Atlas International/ })).toBeVisible()
    await expect(international.getByRole('link', { name: /Restricted browser fixture/ })).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('published yearbook is indexed in its own locale and linked from the Site', async ({ request, browser }) => {
  for (const [base, origin, prefix, locale, title] of [
    [sfw, 'https://sfw.catalog.example', '/zh', 'zh', '示例社区 - 2025 年站点年鉴'],
    [sfw, 'https://sfw.catalog.example', '', 'en', 'Example Community - 2025 Site Yearbook'],
    [preview, preview, '', 'en', 'Example Community - 2025 Site Yearbook'],
    [preview, preview, '/zh', 'zh', '示例社区 - 2025 年站点年鉴'],
  ]) {
    const response = await request.get(base + prefix + yearbook, {
      headers: { Cookie: 'gf-locale=en; gf-theme=dark', 'Accept-Language': 'fr', 'X-Forwarded-Host': 'untrusted.example' },
    })
    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toBe('public, max-age=0, must-revalidate')
    expect(response.headers()['vary']).toMatch(/cookie/i)
    const html = await response.text()
    expect(html).toContain(`<html lang="${locale}"`)
    expect(html).toContain(`<title>${title} - GoFurry</title>`)
    expect(html).toContain(`rel="canonical" href="${origin}${prefix}${yearbook}"`)
    expect(html).not.toContain('untrusted.example')
    expect(html).not.toContain('PRIVATE-FIXTURE')
  }
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 740 }, colorScheme: 'dark', reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    await page.goto(sfw + '/zh' + site)
    await page.getByRole('link', { name: '2025 年站点年鉴', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: '示例社区' })).toBeVisible()
    await expect(page.getByText('14 / 365', { exact: true })).toBeVisible()
    await expect(page.getByText('无确认记录表示该日期缺少可确认的观测，不代表网站停机。观测日期均以 UTC 计。')).toBeVisible()
    await expect(page.locator('link[rel=alternate][hreflang=zh]')).toHaveAttribute('href', 'https://sfw.catalog.example/zh' + yearbook)
    await expect(page.locator('link[rel=alternate][hreflang=en]')).toHaveAttribute('href', 'https://sfw.catalog.example' + yearbook)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(overflow).toBe(false)
    await page.getByRole('navigation', { name: '网站', exact: true }).getByRole('link', { name: '网站年鉴' }).focus()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('navigation', { name: '当前位置' }).getByRole('link', { name: '网站目录' })).toBeFocused()
    const darkText = await page.locator('main').evaluate(el => getComputedStyle(el).color)
    await page.emulateMedia({ colorScheme: 'light' })
    const lightText = await page.locator('main').evaluate(el => getComputedStyle(el).color)
    expect(lightText).not.toBe(darkText)
    await page.goto(sfw + yearbook)
    await expect(page.getByRole('heading', { level: 1, name: 'Example Community' })).toBeVisible()
    await expect(page.getByText('14 / 365', { exact: true })).toBeVisible()
    await expect(page.locator('[aria-labelledby=archive-info-heading] + #about-this-archive')).toHaveCount(1)
    await expect(page.locator('[data-promotion] + #year-in-review')).toHaveCount(1)
    await expect(page.locator('nav [data-advertisement]')).toHaveCount(0)
    await page.locator('nav a[href="#year-end-observations"]').click()
    await expect(page.locator('#year-end-observations')).toBeInViewport()
    await expect(page.getByRole('table', { name: 'Year-end observations' })).toHaveAttribute('data-variant', 'striped')
    await page.getByText('Coverage details', { exact: true }).click()
    await expect(page.getByRole('meter', { name: 'Annual record coverage' })).toHaveAttribute('value', '14')
    await expect(page.getByText('1–31', { exact: true }).first()).toBeVisible()
  } finally {
    await context.close()
  }
})

test('single site yearbook keeps a square year mark and sizes months to the content column', async ({ page }) => {
  await page.goto(sfw + yearbook)
  const back = page.getByRole('link', { name: 'Site details', exact: true })
  await expect(back).toHaveAttribute('href', site)
  await expect(back).toHaveCSS('text-decoration-line', 'none')
  const mark = page.locator('main header > [aria-hidden=true]')
  await expect(mark).toHaveText('2025')
  const months = page.locator('#observation-coverage [role=group]')
  await expect(months).toHaveCount(12)
  for (const [width, columns] of [[1440, 4], [1024, 3], [390, 2], [320, 1]]) {
    await page.setViewportSize({ width, height: 820 })
    await expect(mark).toBeVisible()
    expect(await mark.evaluate(el => el.clientWidth === el.clientHeight)).toBe(true)
    expect(await months.evaluateAll(items => new Set(items.map(item => item.getBoundingClientRect().left)).size)).toBe(columns)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  const first = months.first().locator('[data-day="1"]')
  await first.press('ArrowRight')
  await expect(months.first().locator('[data-day="2"]')).toBeFocused()
  await back.press('Enter')
  await expect(page).toHaveURL(sfw + site)
})

test('yearbook routing, revision visibility and public data allowlist', async ({ request }) => {
  const redirect = await request.get(sfw + `/en/sites/${id}/old-slug/yearbook/2025?next=https://untrusted.example`, { maxRedirects: 0 })
  expect(redirect.status()).toBe(301)
  expect(new URL(redirect.headers().location, sfw).href).toBe(sfw + yearbook)
  expect(redirect.headers()['cache-control']).toContain('no-store')
  for (const path of [site + '/yearbook/25', site + '/yearbook/2026', yearbook + '/extra',
    `/sites/${id}/yearbook/2025`, '/sites/000000000000000c/private-draft/yearbook/2025',
    '/games/000000000000000b/orbit-game/yearbook/2025']) {
    const response = await request.get(sfw + path, { maxRedirects: 0 })
    expect(response.status(), path).toBe(404)
  }
  const list = await request.get(collection)
  expect(list.status()).toBe(200)
  expect(await list.json()).toEqual({ years: [{ year: 2025, edition: 'published' }] })
  const response = await request.get(collection + '/2025')
  expect(response.status()).toBe(200)
  const data = await response.json()
  expect(Object.keys(data).sort()).toEqual(['content_rating', 'current_names', 'document', 'edition', 'public_id', 'published_at', 'revision', 'slug', 'year'])
  expect(data.content_rating).toBe('sfw')
  expect(data.edition).toBe('published')
  expect(data.revision).toBe(1)
  expect(data.document.coverage).toMatchObject({ days: 14, partial_year: true, recorded_from: '2025-11-11' })
  const json = JSON.stringify(data)
  expect(json).not.toMatch(/PRIVATE-FIXTURE|<script>|target_id|observation_id|binding_id|source_id|api_key|authorization/i)
  expect(json).not.toMatch(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i)
  const write = await request.post(collection + '/2025', { data: { revision: 100 } })
  expect([404, 405]).toContain(write.status())
  expect((await (await request.get(collection + '/2025')).json()).revision).toBe(1)
  expect((await request.get(collection + '/0000')).status()).toBe(404)
  expect((await request.get(api + '/api/v1/games/000000000000000b/yearbooks')).status()).toBe(404)
  const draft = await request.get(api + '/api/v1/sites/000000000000000c/yearbooks/2025')
  expect(draft.status()).toBe(404)
  expect(draft.headers()['cache-control']).toContain('no-store')
  expect((await request.get(sfw + '/start')).status()).toBe(200)
})

test('Sites Yearbook exposes observed days with keyboard navigation and links persisted site editions', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, colorScheme: 'dark', reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    const reads: string[] = []
    page.on('request', request => {
      const url = new URL(request.url())
      if (!url.pathname.includes('/_serverFn/')) return
      const search = decodeURIComponent(url.search)
      for (const kind of ['discoveries', 'archives']) {
        if (search.includes(kind)) reads.push(kind)
      }
    })
    await page.goto(`${sfw}/zh/sites/yearbook/2025`)
    await expect(page.getByRole('heading', { level: 1, name: '2025 网站年鉴' })).toBeVisible()
    const calendar = page.getByRole('group', { name: '年度观测日历' })
    await calendar.scrollIntoViewIfNeeded()
    await expect(calendar.getByRole('button')).toHaveCount(365)
    const observed = calendar.locator('[data-date="2025-11-11"]')
    const coverage = page.getByRole('region', { name: '年度观测覆盖' })
    await expect(coverage.getByRole('table')).toBeHidden()
    await coverage.getByText('查看各项观测明细', { exact: true }).click()
    await expect(coverage.getByRole('rowheader', { name: 'HTTP / HTML' })).toBeVisible()
    await observed.focus()
    await expect(observed).toHaveAttribute('tabindex', '0')
    await expect(observed).toHaveAttribute('data-sites', '1')
    await expect(observed).toHaveAccessibleName(/1 个网站/)
    await page.keyboard.press('ArrowRight')
    await expect(calendar.locator('[data-date="2025-11-18"]')).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowDown')
    const next = calendar.locator('[data-date="2025-11-12"]')
    await expect(next).toBeFocused()
    await expect(next).toHaveAttribute('data-sites', '0')
    const tooltip = calendar.getByText(/2025.*0 个网站/)
    await expect(tooltip).toBeVisible()
    expect(await tooltip.evaluate(el => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

    const entries = page.getByRole('region', { name: '年度网站' })
    await entries.scrollIntoViewIfNeeded()
    const discoveriesTab = entries.getByRole('tab', { name: /^新增收录/ })
    const archivesTab = entries.getByRole('tab', { name: /^个体网站年鉴/ })
    const hasDiscoveries = (await discoveriesTab.locator('span').last().textContent())?.trim() !== '0'
    await expect(hasDiscoveries ? discoveriesTab : archivesTab).toHaveAttribute('aria-selected', 'true')
    expect(reads).not.toContain(hasDiscoveries ? 'archives' : 'discoveries')
    await archivesTab.click()
    const archive = entries.getByRole('tabpanel', { name: /^个体网站年鉴/ }).getByRole('link', { name: '示例社区' })
    await expect(archive).toHaveAttribute('href', '/zh' + yearbook)
    await archive.click()
    await expect(page.getByRole('heading', { level: 1, name: '示例社区' })).toBeVisible()

    await page.setViewportSize({ width: 1280, height: 850 })
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(`${preview}/sites/yearbook/2025`)
    const international = page.getByRole('region', { name: 'Annual sites', exact: true })
    await international.getByRole('tab', { name: /^Individual site yearbooks/ }).click()
    await expect(international.getByRole('link', { name: 'Example Community' })).toHaveAttribute('href', yearbook)
    const year = new Date().getUTCFullYear()
    await page.goto(`${preview}/sites/yearbook/${year}`)
    const thisYear = page.getByRole('group', { name: 'Annual observation calendar' })
    const tomorrow = new Date(Date.now() + 86_400_000)
    if (tomorrow.getUTCFullYear() === year) {
      const future = thisYear.locator(`[data-date="${tomorrow.toISOString().slice(0, 10)}"]`)
      await expect(future).toHaveAttribute('data-intensity', 'future')
      await expect(future).toHaveAccessibleName(/not yet occurred/i)
      expect(await future.getAttribute('data-sites')).toBeNull()
    }
  } finally {
    await context.close()
  }
})
