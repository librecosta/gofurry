import { expect, test } from '@playwright/test'

const sfw = process.env.CATALOG_SFW_WEB!
const preview = process.env.CATALOG_PREVIEW_WEB!
const sfwAPI = process.env.CATALOG_SFW_API!
const previewAPI = process.env.CATALOG_PREVIEW_API!
const site = '000000000000000a'
const game = '000000000000000b'
const archivedGame = '000000000000000f'
const sitePath = `/sites/${site}/example-community`
const gamePath = `/games/${game}/orbit-game`

test('bilingual SSR, published metadata and content preference cache isolation', async ({ request, browser }) => {
  for (const [base, prefix, origin, locale, name, summary] of [
    [sfw, '/zh', 'https://sfw.catalog.example', 'zh', '示例社区', '中文编辑简介。'],
    [sfw, '', 'https://sfw.catalog.example', 'en', 'Example Community', 'A curated English summary.'],
    [preview, '', preview, 'en', 'Example Community', 'A curated English summary.'],
    [preview, '/zh', preview, 'zh', '示例社区', '中文编辑简介。'],
  ]) {
    const path = prefix + sitePath
    const response = await request.get(base + path, { headers: { Cookie: 'gf-locale=zh; gf-theme=dark', 'Accept-Language': 'fr-FR' } })
    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toBe(path.includes('/sites/') ? 'public, max-age=0, must-revalidate' : 'public, max-age=60')
    const vary = response.headers()['vary'] ?? ''
    expect(vary).toMatch(/(?:^|,\s*)cookie(?:,|$)/i)
    const html = await response.text()
    expect(html).toContain(`<html lang="${locale}"`)
    expect(html).toContain(`<title>${name}</title>`)
    expect(html).toContain(`content="${summary}"`)
    expect(html).toContain(`rel="canonical" href="${origin}${path}"`)
    expect(html).not.toContain('Runtime skeleton')
  }
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 780 } })
  try {
    const page = await context.newPage()
    await page.goto(sfw + '/zh' + sitePath)
    await expect(page.getByRole('heading', { level: 1, name: '示例社区', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: '访问网站' })).toHaveAttribute('href', 'https://example.com/new/Community?tag=art&tag=games')
    await expect(page.locator('link[rel=alternate][hreflang=en]')).toHaveAttribute('href', 'https://sfw.catalog.example' + sitePath)
    await expect(page.locator('link[rel=alternate][hreflang=zh]')).toHaveAttribute('href', 'https://sfw.catalog.example/zh' + sitePath)
    await page.goto(sfw + sitePath)
    await expect(page.getByRole('heading', { level: 1, name: 'Example Community', exact: true })).toBeVisible()
  } finally {
    await context.close()
  }
})

test('local preview confirmation refresh a published restricted game in an already open tab', async ({ browser }) => {
  const context = await browser.newContext()
  try {
    const current = await context.newPage()
    const detail = await context.newPage()
    const path = '/games/000000000000000k/restricted-fixture'
    const title = 'Restricted browser fixture'
    expect((await detail.goto(preview + path))?.status()).toBe(404)
    await current.goto(preview + '/games/directory?q=Restricted%20browser%20fixture')
    await expect(current.getByRole('link', { name: title })).toHaveCount(0)

    async function change(mode: 'NSFW' | 'SFW') {
      await current.bringToFront()
      await current.getByRole('button', { name: 'Preferences', exact: true }).click()
      const selector = current.getByRole('radio', { name: mode, exact: true })
      let action = selector
      if (mode === 'NSFW') {
        await selector.click()
        const dialog = current.getByRole('dialog', { name: 'Enable NSFW Content' })
        await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(16)
        await expect(dialog.getByRole('link', { name: 'Read the full Terms of Service' })).toHaveAttribute('href', '/terms')
        const boxes = dialog.getByRole('checkbox')
        action = dialog.getByRole('button', { name: 'Accept and Continue' })
        await expect(action).toBeDisabled()
        await boxes.first().check()
        await expect(action).toBeDisabled()
        await boxes.first().uncheck()
        await boxes.last().check()
        await expect(action).toBeDisabled()
        await boxes.first().check()
      }
      await Promise.all([
        current.waitForEvent('framenavigated', frame => frame === current.mainFrame()),
        action.click(),
      ])
      expect(new URL(current.url()).searchParams.get('q')).toBe('Restricted browser fixture')
    }

    await change('NSFW')
    await current.getByRole('link', { name: title }).click()
    await expect(current.getByRole('heading', { name: title, exact: true })).toBeVisible()
    const response = await detail.goto(preview + path)
    expect(response?.headers()['cache-control']).toBe('private, no-store')
    await expect(detail.getByRole('heading', { name: title, exact: true })).toBeVisible()
    await current.goto(preview + '/games/directory?q=Restricted%20browser%20fixture')
    const [updated] = await Promise.all([
      detail.waitForResponse(result => result.request().isNavigationRequest() && result.url() === preview + path),
      change('SFW'),
    ])
    expect(updated.status()).toBe(404)
    await expect(detail.getByRole('heading', { name: title, exact: true })).toHaveCount(0)
    expect((await detail.goto(sfw + '/en' + path))?.status()).toBe(404)
  } finally {
    await context.close()
  }
})

test('301 resolves by Public ID once, keeps locale, and drops arbitrary query data', async ({ request }) => {
  for (const [base, from, to] of [
    [sfw, `/sites/${site}`, sitePath],
    [sfw, `/en/sites/${site}/original-slug?next=https://untrusted.example`, sitePath],
    [sfw, '/en' + sitePath, sitePath],
    [sfw, '/sites/1234567890123456', '/sites/1234567890123456/example-community'],
    [preview, '/zh/sites/1234567890123456/stale', '/zh/sites/1234567890123456/example-community'],
    [preview, `/zh/sites/${site}`, '/zh' + sitePath],
    [preview, '/en' + gamePath, gamePath],
    [sfw, '/en/games/1234567890123457', '/games/1234567890123457/orbit-game'],
    [preview, '/games/1234567890123457/stale', '/games/1234567890123457/orbit-game'],
    [preview, `/games/${game}/Previous-Slug`, gamePath],
  ]) {
    const response = await request.get(base + from, { maxRedirects: 0 })
    expect(response.status(), from).toBe(301)
    expect(new URL(response.headers().location, base).href).toBe(base + to)
    expect(response.headers()['cache-control']).toContain('no-store')
    expect((await request.get(base + to, { maxRedirects: 0 })).status()).toBe(200)
  }
})

test('missing translation keeps the source name and suppresses translated SEO', async ({ request, page }) => {
  const response = await request.get(sfw + '/zh' + gamePath)
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toContain('no-store')
  expect(response.headers()['x-robots-tag']).toBe('noindex')
  await page.goto(sfw + '/zh' + gamePath)
  await expect(page.getByRole('heading', { name: 'Orbit Game' })).toHaveAttribute('lang', 'en')
  await expect(page.getByText('此页面暂无中文译文。')).toBeVisible()
  await expect(page.locator('link[rel=canonical], link[rel=alternate][hreflang=zh], meta[name=description]')).toHaveCount(0)
  await expect(page.locator('link[rel=alternate][hreflang=en]')).toHaveAttribute('href', 'https://sfw.catalog.example' + gamePath)
  await expect(page.getByRole('link', { name: '前往 Steam', exact: true })).toHaveAttribute('href', 'https://store.steampowered.com/app/42/')
})

test('approved automatic Game profiles render locally and revoked work is absent in both visibility fixtures', async ({ request }) => {
  const active = '000000000000000g'
  const hidden = '000000000000000h'
  const path = '/games/' + active + '/fixture-starlight'
  for (const [web, api, english, chinese] of [[sfw, sfwAPI, '', '/zh'], [preview, previewAPI, '', '/zh']]) {
    const translated = await request.get(web + english + path)
    expect(translated.status()).toBe(200)
    expect(translated.headers()['cache-control']).toBe('public, max-age=0, must-revalidate')
    const html = await translated.text()
    expect(html).toContain('<title>Fixture Starlight</title>')
    expect(html).toContain('content="Collected English synopsis."')
    const fallback = await request.get(web + chinese + path)
    expect(fallback.status()).toBe(200)
    expect(fallback.headers()['x-robots-tag']).toBe('noindex')
    expect(await fallback.text()).toContain('Fixture Starlight')
    expect((await request.get(web + english + '/games/' + hidden + '/fixture-hidden')).status()).toBe(404)
    expect((await request.get(api + '/api/v1/games/' + hidden)).status()).toBe(404)
    const listing = await (await request.get(api + '/api/v1/games/directory?q=Fixture&locale=en')).json()
    expect(listing.items.map((item: { public_id: string }) => item.public_id)).toContain(active)
    expect(listing.items.map((item: { public_id: string }) => item.public_id)).not.toContain(hidden)
  }
})

test('classified Sites render and remain discoverable in both visibility fixtures', async ({ browser, request }) => {
  const id = '000000000000000j'
  const detail = '/sites/' + id + '/unsorted-almanac'
  for (const [web, api, prefix, name, label, width] of [[sfw, sfwAPI, '/zh', '无类手册', '资讯百科', 390], [preview, previewAPI, '', 'Unsorted Almanac', 'News & Knowledge', 1280]] as const) {
    const catalog = api + '/api/v1/sites'
    const search = '/sites/directory?q=' + encodeURIComponent(name)
    const results = await (await request.get(api + '/api/v1' + search)).json()
    expect(results.items.map((row: { public_id: string }) => row.public_id)).toEqual([id])
    const matched = await (await request.get(api + '/api/v1' + search + '&category=knowledge')).json()
    expect(matched.items.map((row: { public_id: string }) => row.public_id)).toEqual([id])
    const filtered = await (await request.get(api + '/api/v1' + search + '&category=community')).json()
    expect(filtered.items).toEqual([])
    const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width, height: 800 } })
    try {
      expect((await page.goto(web + prefix + search))?.status()).toBe(200)
      const link = page.getByRole('link', { name, exact: true })
      await expect(link).toHaveAttribute('href', prefix + detail)
      await expect(link.getByText(label, { exact: true })).toBeVisible()
      await link.click()
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible()
      expect((await request.get(catalog + '/' + id + '/related')).status()).toBe(404)
    } finally {
      await page.close()
    }
  }
})

test('real API exposes bounded published DTOs and preserves Start and read boundaries', async ({ request }) => {
  const rows = await request.get(sfwAPI + '/api/v1/sites/directory?page_size=1')
  expect(rows.status()).toBe(200)
  const page = await rows.json()
  expect(page.items).toHaveLength(1)
  expect(page.next).toBeTruthy()
  expect(page.total).toBeGreaterThan(1)
  const next = await (await request.get(sfwAPI + '/api/v1/sites/directory?page_size=1&cursor=' + encodeURIComponent(page.next))).json()
  expect(next.items).toHaveLength(1)
  expect(next.items[0].public_id).not.toBe(page.items[0].public_id)
  expect(next.total).toBe(page.total)
  for (const query of ['page_size=0', 'page_size=51', 'page_size=1&page_size=2', 'cursor=17', 'unknown=true']) {
    expect((await request.get(sfwAPI + '/api/v1/sites/directory?' + query)).status()).toBe(400)
  }
  const detail = await (await request.get(sfwAPI + '/api/v1/games/' + game)).json()
  expect(detail.public_id).toBe(game)
  expect(detail).toHaveProperty('news.items')
  expect(detail).toHaveProperty('release_state')
  for (const endpoint of ['/sites', '/games', '/sites/' + site + '/stats', '/sites/' + site + '/related', '/games/' + game + '/changes']) {
    expect((await request.get(sfwAPI + '/api/v1' + endpoint)).status()).toBe(404)
  }
  expect(detail.sources.map((source: { platform_code: string }) => source.platform_code)).toEqual(['itch_io', 'steam'])
  expect((await request.get(previewAPI + '/api/v1/games/000000000000000e')).status()).toBe(404)
  expect((await request.get(sfwAPI + '/api/v1/sites/000000000000000c')).status()).toBe(404)
  expect((await request.get(sfwAPI + '/api/v1/games/' + archivedGame)).status()).toBe(404)
  expect((await request.get(sfwAPI + '/api/v1/sites/000000000000000A')).status()).toBe(404)
  expect((await request.post(sfwAPI + '/api/v1/sites', { data: {} })).ok()).toBe(false)
  expect((await request.get(sfwAPI + '/internal/v1/sites/' + site)).status()).toBe(404)
  const wallpapers = await (await request.get(sfwAPI + '/api/v1/start/backgrounds')).json()
  expect(wallpapers.total).toBe(1)
  const start = await request.get(sfw + '/start')
  expect(start.status()).toBe(200)
  expect(start.headers()['cache-control']).toBe('private, no-store')
  expect(start.headers().vary).toMatch(/cookie/i)
  expect(start.headers()['x-robots-tag']).toBe('noindex')
})

test('drafts, archive, malformed IDs, numeric routes and reserved yearbook return real 404', async ({ request }) => {
  expect((await request.get(sfw + '/sites/1234567890123456/example-community')).status()).toBe(200)
  for (const path of [
    '/sites/short/no', '/sites/000000000000000A/known', '/sites/000000000000000z/unknown',
    '/en/sites/000000000000000c/private-draft', '/games/' + archivedGame + '/orbit-game',
    '/status', '/does-not-exist', '/site/41', '/en/sites/41', '/games/41', '/sites/example-community',
    '/fr' + sitePath, sitePath + '/yearbook/2026',
  ]) {
    const response = await request.get(sfw + path, { maxRedirects: 0 })
    expect(response.status(), path).toBe(404)
    expect(response.headers().location).toBeUndefined()
    expect(response.headers()['cache-control'], path).toContain('no-store')
    expect(await response.text()).not.toContain('Hidden Site')
  }
})
