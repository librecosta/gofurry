import { metadata, publicHead } from './metadata'
import { expect, test } from '@playwright/test'
import { setContentMode } from './content-confirmation'

const sfw = process.env.CATALOG_SFW_WEB!
const preview = process.env.CATALOG_PREVIEW_WEB!
const sfwAPI = process.env.CATALOG_SFW_API!
const previewAPI = process.env.CATALOG_PREVIEW_API!
const site = '000000000000000a'
const game = '000000000000000b'
const archivedGame = '000000000000000f'
const sitePath = `/sites/${site}/example-community`
const gamePath = `/games/${game}/orbit-game`

test('sitemap, canonical metadata and robots use the same anonymous public origin', async ({ request, page }) => {
  const origin = 'https://sfw.catalog.example'
  const response = await request.get(sfw + '/sitemap.xml', { headers: {
    Cookie: 'gf-content-preference=NSFW; gf-main-content=NSFW; gf-nsfw-confirmation=invalid',
    'X-GoFurry-Content-Mode': 'NSFW',
    'X-Forwarded-Host': 'untrusted.example',
  } })
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toMatch(/^application\/xml\b/)
  expect(response.headers()['cache-control']).toBe('public, max-age=0, must-revalidate')
  const xml = await response.text()
  const entries = await page.evaluate(body => {
    const document = new DOMParser().parseFromString(body, 'application/xml')
    if (document.querySelector('parsererror') || document.documentElement.namespaceURI !== 'http://www.sitemaps.org/schemas/sitemap/0.9') {
      throw new Error('Invalid sitemap XML')
    }
    return Array.from(document.querySelectorAll('url'), entry => ({
      location: entry.querySelector('loc')?.textContent,
      modified: entry.querySelector('lastmod')?.textContent,
    }))
  }, xml)
  const locations = entries.map(entry => entry.location!)
  expect(new Set(locations).size).toBe(locations.length)
  expect(locations.every(location => new URL(location).origin === origin && !new URL(location).search)).toBe(true)
  const year = new Date().getUTCFullYear()
  for (const path of ['/', '/zh', '/about', '/zh/advertising', '/contact', '/sites/directory', '/zh/games/directory',
    '/games/collections', '/zh/games/calendar', `/sites/yearbook/${year}`, `/zh/games/yearbook/${year}`,
    sitePath, '/zh' + sitePath, gamePath, sitePath + '/yearbook/2025',
    '/games/000000000000000k/restricted-fixture', '/sites/000000000000000m/island-archive']) {
    expect(locations).toContain(origin + path)
  }
  expect(entries.find(entry => entry.location === origin + sitePath + '/yearbook/2025')?.modified).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(xml).not.toMatch(/untrusted\.example|000000000000000[fc]|(?:\/zh)?\/(?:account|search|lab|api|_serverFn)(?:[/<]|$)/)
  expect(locations).not.toContain(origin + '/zh' + gamePath)
  expect(locations).not.toContain(origin + '/sites/yearbook')
  expect(locations).not.toContain(origin + '/games/yearbook')
  const robots = await request.get(sfw + '/robots.txt')
  expect(robots.status()).toBe(200)
  expect(robots.headers()['content-type']).toMatch(/^text\/plain\b/)
  expect(await robots.text()).toContain('Sitemap: ' + origin + '/sitemap.xml')
  expect(await robots.text()).not.toMatch(/Disallow:.*(?:terms|privacy|legal|start|search)/)
  expect(locations).toContain(origin + '/start/')
  expect(locations).not.toContain(origin + '/zh/start')
  expect(locations).not.toContain(origin + '/start')
  for (const prefix of ['', '/zh']) {
    for (const path of ['/terms', '/privacy', '/legal']) expect(locations).toContain(origin + prefix + path)
  }
  // Resolve only the small loopback fixture, never the production sitemap.
  expect(new URL(sfw).hostname).toBe('127.0.0.1')
  for (const location of locations) {
    const path = new URL(location).pathname
    const ssr = await request.get(sfw + path, { maxRedirects: 0 })
    expect(ssr.status(), path).toBe(200)
    expect(ssr.headers()['x-robots-tag'], path).toBeUndefined()
    const html = await ssr.text()
    const head = html.split('</head>')[0]
    expect(head.match(/<link rel="canonical"[^>]*>/g), path).toHaveLength(1)
    expect(head, path).toContain(`rel="canonical" href="${location}"`)
    expect(head.match(/<meta name="robots"[^>]*>/g), path).toHaveLength(1)
    expect(head, path).toContain('name="robots" content="index, follow, max-image-preview:large"')
    expect(head, path).toContain(`property="og:url" content="${location}"`)
    expect(head, path).toMatch(/name="description" content="[^"]+"/)
    if (path === '/start/') expect(html).toContain('type="search"')
    if (/\/(terms|privacy|legal)$/.test(path)) expect(html).toContain('id="legal-contents-heading"')
  }
})

test('Start search preference is independent of the public sitemap and content mode', async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await context.addCookies([{ url: preview, name: 'gf-content-preference', value: 'NSFW' }])
  await page.goto(preview + '/start')
  await page.locator('[data-categories]').getByRole('button', { name: 'Furry', exact: true }).click()
  const platforms = page.locator('[data-desktop-platforms]')
  await expect(platforms.getByRole('button', { name: 'e621', exact: true })).toBeVisible()
  await expect(platforms.getByRole('button', { name: 'YiffParty', exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
  await platforms.getByRole('button', { name: 'e621', exact: true }).click()
  await page.locator('input[name=q]').fill('fox')
  await page.locator('[data-start-settings]').click()
  await page.getByRole('radiogroup', { name: 'External search preview' }).getByRole('radio', { name: 'SFW', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(platforms.getByRole('button', { name: 'e621', exact: true })).toHaveCount(0)
  await expect(platforms.locator('[aria-pressed=true]')).toHaveText('WikiFur')
  await expect(page.locator('input[name=q]')).toHaveValue('fox')

  const baseline = await context.request.get(preview + '/sitemap.xml')
  expect(baseline.status()).toBe(200)
  const url = preview + '/games/000000000000000k/restricted-fixture'
  const safe = await context.request.get(url)
  expect(safe.status()).toBe(200)
  const body = await safe.text()
  expect(body).toContain('Restricted artwork')
  expect(body).toContain('Explore the island')
  expect(body).not.toContain('guide.example.org')
  expect(body).toContain('gofurry-og.png')
  expect(body).toContain('application/ld+json')
  await setContentMode(context.request, preview, 'NSFW')
  const restricted = await context.request.get(url)
  expect(restricted.status()).toBe(200)
  expect(restricted.headers()['x-robots-tag']).toBeUndefined()
  const privateHead = (await restricted.text()).split('</head>')[0]
  expect(privateHead).toContain('gofurry-og.png')
  expect(privateHead).toContain('application/ld+json')
  expect(privateHead).not.toContain('guide.example.org')
  const sitemap = await context.request.get(preview + '/sitemap.xml')
  expect(sitemap.status()).toBe(200)
  expect(await sitemap.text()).toBe(await baseline.text())
  expect(await sitemap.text()).toContain('000000000000000k')
})

test('client navigation replaces the entire public head across details, directory and locale', async ({ page }) => {
  await page.route('https://**/*', route => route.abort())
  const home = await page.goto(preview + '/')
  expect(await publicHead(page, preview + '/')).toEqual(await metadata(page, await home!.text()))
  await page.getByRole('button', { name: 'Got it' }).click()
  const link = page.locator('main a[href^="/sites/"]:not([href*="directory"]):not([href*="yearbook"])').filter({ visible: true }).first()
  const href = await link.getAttribute('href')
  expect(href).toMatch(/^\/sites\/[a-z0-9]{16}\//)
  await link.click()
  const detail = await publicHead(page, preview + href)
  expect(JSON.parse(detail.script)['@graph'].at(-1).mainEntity['@type']).toBe('WebSite')
  const refresh = await page.reload()
  expect(await metadata(page, await refresh!.text())).toEqual(detail)
  await page.locator('main a[href="/sites/directory"]').first().click()
  const directory = await publicHead(page, preview + '/sites/directory')
  expect(directory.title).toBe('Furry Website Directory - GoFurry')
  await page.getByRole('button', { name: 'Preferences', exact: true }).click()
  await page.getByRole('radio', { name: '简体中文' }).click()
  const chinese = await publicHead(page, preview + '/zh/sites/directory')
  expect(chinese).toMatchObject({ title: '兽圈网站目录 - GoFurry', en: directory.canonical, zh: directory.zh, 'og:locale': 'zh_CN' })
  expect(chinese).toEqual(await metadata(page, await (await page.request.get(chinese.canonical)).text()))
})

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
    expect(html).toContain(`<title>${name} - GoFurry</title>`)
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

test('content mode changes refresh a published restricted game in an already open tab', async ({ browser }) => {
  const context = await browser.newContext()
  try {
    const current = await context.newPage()
    const detail = await context.newPage()
    const path = '/games/000000000000000k/restricted-fixture'
    const title = 'Restricted browser fixture'
    expect((await detail.goto(preview + path))?.status()).toBe(200)
    await expect(detail.getByText('Restricted artwork')).toBeVisible()
    await detail.getByRole('button', { name: 'Got it' }).click()
    await current.goto(preview + '/games/directory?q=Restricted%20browser%20fixture')
    await expect(current.getByRole('link', { name: title })).toHaveCount(0)

    async function change(mode: 'NSFW' | 'SFW') {
      await current.bringToFront()
      await current.getByRole('button', { name: 'Preferences', exact: true }).click()
      const selector = current.getByRole('radio', { name: mode, exact: true })
      let action = selector
      if (mode === 'NSFW') {
        await selector.click()
        const dialog = current.getByRole('dialog', { name: 'Enable NSFW mode' })
        await expect(dialog.getByRole('link', { name: 'Content access rules', exact: true })).toHaveAttribute('href', '/terms#content-ratings')
        await expect(dialog.getByRole('checkbox')).toHaveCount(2)
        await expect(dialog.getByRole('link', { name: 'Terms of Service', exact: true })).toHaveAttribute('href', '/terms')
        const boxes = dialog.getByRole('checkbox')
        action = dialog.getByRole('button', { name: 'Enable NSFW' })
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
    await expect(detail.getByRole('button', { name: 'Preferences', exact: true })).toBeEnabled()
    await expect(detail.locator('html')).toHaveAttribute('data-content-mode', 'NSFW')
    await current.goto(preview + '/games/directory?q=Restricted%20browser%20fixture')
    const [updated] = await Promise.all([
      detail.waitForResponse(result => result.request().isNavigationRequest() && result.url() === preview + path),
      change('SFW'),
    ])
    expect(updated.status()).toBe(200)
    await expect(detail.getByRole('heading', { name: title, exact: true })).toBeVisible()
    await expect(detail.getByText('Restricted artwork')).toBeVisible()
    expect((await detail.goto(sfw + '/en' + path))?.status()).toBe(200)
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
  expect(response.headers()['x-robots-tag']).toBeUndefined()
  expect(await response.text()).toContain('name="robots" content="noindex, follow"')
  await page.goto(sfw + '/zh' + gamePath)
  await expect(page.getByRole('heading', { name: 'Orbit Game' })).toHaveAttribute('lang', 'en')
  await expect(page.getByText('此页面暂无中文译文。')).toBeVisible()
  await expect(page.locator('link[rel=canonical], link[rel=alternate][hreflang=zh], meta[name=description]')).toHaveCount(0)
  await expect(page.locator('link[rel=alternate][hreflang=en]')).toHaveAttribute('href', 'https://sfw.catalog.example' + gamePath)
  await expect(page.getByRole('link', { name: '前往 Steam', exact: true })).toHaveAttribute('href', 'https://store.steampowered.com/app/42/')
  await page.getByRole('button', { name: '分享游戏', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '公开链接' })).toHaveValue('https://sfw.catalog.example' + gamePath)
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
    expect(html).toContain('<title>Fixture Starlight - GoFurry</title>')
    expect(html).toContain('content="Collected English synopsis."')
    const fallback = await request.get(web + chinese + path)
    expect(fallback.status()).toBe(200)
    expect(fallback.headers()['x-robots-tag']).toBeUndefined()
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
  expect(start.headers()['x-robots-tag']).toBeUndefined()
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
