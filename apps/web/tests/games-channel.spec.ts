import { expect, test } from '@playwright/test'

const api = process.env.CATALOG_SFW_API + '/api/v1/games'
const sfw = process.env.CATALOG_SFW_WEB!
const preview = process.env.CATALOG_PREVIEW_WEB!
const sfwCollection = process.env.GAME_COLLECTION_SFW!
const previewCollection = process.env.GAME_COLLECTION_PREVIEW!
const atlas = '2000000000000000'
const signal = '2000000000000001'
const cartographer = '2000000000000002'

test('discovery, scoped search, stable pages, and collection views', async ({ request }) => {
  const home = await (await request.get(api + '/discovery')).json()
  const showcase = await (await request.get(api + '/showcase?locale=zh')).json()
  expect(showcase[0]).toMatchObject({ position: 1, source: 'manual', game: { public_id: atlas,
    cover: { full_url: expect.stringContaining('steamstatic.com/') } } })
  expect(showcase.every((item: { game: { public_id: string } }) => item.game.public_id !== '2000000000000029')).toBe(true)
  expect(home.collections[0].public_id).toBe(sfwCollection)
  expect(home.offers).toEqual([])
  expect(home.released.map((row: { public_id: string }) => row.public_id)).toContain(atlas)
  expect(home.upcoming.map((row: { public_id: string }) => row.public_id)).toEqual([cartographer])
  expect(home.upcoming[0].release).toMatchObject({ text: 'Q3 2027', precision: 'quarter', day: null })
  expect(home.genres.map((row: { code: string }) => row.code)).toEqual(['adventure'])
  const read = async (query: string) => {
    const result = await request.get(api + '/directory' + query)
    expect(result.status()).toBe(200)
    return result.json()
  }
  for (const keyword of ['Burrow Works', 'An anthropomorphic', '狐狸图册', 'Ｆｏｘ　Ａｔｌａｓ']) {
    const query = '?' + new URLSearchParams({ q: keyword, genre: 'adventure,rpg', store: 'itch_io', system: 'linux', phase: 'released' })
    const result = await read(query)
    expect(result.items.map((row: { public_id: string }) => row.public_id)).toEqual([atlas])
    expect(result.items[0].platforms.map((row: { platform_code: string; external_key: string }) =>
      [row.platform_code, row.external_key])).toEqual([['itch_io', 'fixture/fox-atlas'], ['steam', '3990000000'], ['steam', '3990000040']])
    expect(result.items[0].price_summary).toBeUndefined()
  }
  const first = await read('?q=Fox&sort=name_asc&limit=8')
  const second = await read('?q=Fox&sort=name_asc&limit=8&after=' + first.after)
  expect(first.items).toHaveLength(8)
  expect(second.items).toHaveLength(8)
  expect(new Set([...first.items, ...second.items].map(row => row.public_id)).size).toBe(16)
  expect((await request.get(api + '/directory?q=Fox&genre=rpg&sort=name_asc&limit=8&after=' + first.after)).status()).toBe(400)
  expect((await request.get(api + '/directory?locale=zh&sort=release_desc&sort=name_asc')).status()).toBe(400)
  expect((await read('?q=Blocked+Fox')).items).toEqual([])
  expect((await request.post(api + '/collections/' + sfwCollection, { data: {} })).status()).toBe(405)
  const collection = await (await request.get(api + '/collections/' + sfwCollection)).json()
  expect(collection.members.items.map((row: { public_id: string }) => row.public_id)).toEqual([signal, atlas])
  const time = await (await request.get(api + '/collections/' + sfwCollection + '?view=timeline')).json()
  expect(time.members.items).toMatchObject([
    { public_id: atlas, timeline: { phase: 'released' } },
    { public_id: signal, timeline: { phase: 'upcoming_overdue', chronology: { precision: 'day', window_start: '2021-01-02' } } },
  ])
  expect(time.members.items[1].cover).toBeUndefined()
  const list = await (await request.get(api + '/collections?q=Fox+Volumes')).json()
  expect(list.items.map((row: { public_id: string }) => row.public_id)).toEqual([sfwCollection])
})

test('campaign parameters preserve destinations without becoming filters', async ({ request }) => {
  const campaign = 'utm_source=community&utm_medium=post&utm_campaign=launch&utm_content=banner&utm_term=fox'
  for (const path of ['/games', '/zh/games/directory', '/games/collections', '/games/collections/' + sfwCollection + '/fox-volumes',
    '/games/calendar', '/sites', '/zh/sites/directory']) {
    const response = await request.get(sfw + path + '?' + campaign, { maxRedirects: 0 })
    expect(response.status(), path).toBe(200)
    const head = (await response.text()).split('</head>')[0]
    expect(head).toContain('name="robots" content="index, follow, max-image-preview:large"')
    expect(head).toContain('rel="canonical" href="https://sfw.catalog.example' + path + '"')
    expect(head).not.toMatch(/(?:href|content)="[^"]*utm_/)
  }
  for (const [path, sort] of [['/games/directory', 'name_asc'], ['/sites/directory', 'published_desc']]) {
    const sorted = await request.get(sfw + path + '?sort=' + sort)
    expect(sorted.status()).toBe(200)
    const head = (await sorted.text()).split('</head>')[0]
    expect(head).toContain('name="robots" content="index, follow, max-image-preview:large"')
    expect(head).toContain('rel="canonical" href="https://sfw.catalog.example' + path + '"')
  }
  const filtered = await request.get(sfw + '/games/directory?' + campaign + '&q=Fox', { maxRedirects: 0 })
  expect(filtered.status()).toBe(200)
  expect(filtered.headers()['x-robots-tag']).toBeUndefined()
  for (const invalid of ['utm_unknown=foo', 'genre=bad', 'q=Fox&q=Cat', 'after=invalid', 'q=%FF', 'q=%ZZ']) {
    const response = await request.get(sfw + '/games/directory?' + invalid + '&' + campaign)
    expect(response.status(), invalid).toBe(400)
  }
})

test('SFW and preview SSR, canonical redirects, fallback, and errors', async ({ request }) => {
  for (const [base, language, prefix, title] of [[sfw, 'zh', '/zh', '兽圈游戏'], [preview, 'en', '', 'Furry Games']]) {
    const root = await request.get(base + prefix + '/games')
    expect(root.status()).toBe(200)
    const html = await root.text()
    expect(html).toContain('<html lang="' + language + '"')
    expect(html).toContain('<title>' + title + ' - GoFurry</title>')
    expect(html).toContain('rel="canonical" href="' + (base === sfw ? 'https://sfw.catalog.example' : preview) + prefix + '/games"')
    expect(html).toContain('property="og:url"')
    expect(html).toContain(base === sfw ? '狐狸图册' : 'Fox Atlas International')
    const redirect = await request.get(base + '/en/games', { maxRedirects: 0 })
    expect(redirect.status()).toBe(301)
    expect(redirect.headers().location).toBe('/games')
    expect((await request.get(base + '/games/collections')).status()).toBe(200)
    expect((await request.get(base + '/games/non-public-id')).status()).toBe(404)
    expect((await request.get(base + '/games/collections/0000000000000000/stale')).status()).toBe(404)
    const invalid = await request.get(base + '/games/directory?after=invalid')
    expect(invalid.status()).toBe(400)
    expect(invalid.headers()['x-robots-tag']).toBeUndefined()
    const filtered = await request.get(base + prefix + '/games/directory?q=Fox')
    expect(filtered.status()).toBe(200)
    expect(filtered.headers()['x-robots-tag']).toBeUndefined()
    expect(await filtered.text()).toContain('name="robots" content="noindex, follow"')
    expect(await filtered.text()).not.toContain('rel="canonical"')
  }
  const path = '/games/collections/' + sfwCollection
  const moved = await request.get(sfw + path + '/old-slug', { maxRedirects: 0 })
  expect(moved.status()).toBe(301)
  expect(moved.headers().location).toBe(path + '/fox-volumes')
  const fallback = await request.get(preview + '/zh/games/collections/' + previewCollection + '/fox-volumes')
  expect(fallback.status()).toBe(200)
  expect(fallback.headers()['x-robots-tag']).toBeUndefined()
  expect(await fallback.text()).toContain('name="robots" content="noindex, follow"')
  expect(await fallback.text()).not.toMatch(/rel="canonical"|property="og:url"|hrefLang="zh"/)
  expect(await fallback.text()).toContain('rel="alternate" hrefLang="en" href="' + preview + '/games/collections/' + previewCollection + '/fox-volumes"')
})

test('desktop search with IME, next page, and Back restoration', async ({ page, context }) => {
  await context.route('https://cdn.cloudflare.steamstatic.com/**', route => route.abort())
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(sfw + '/games/directory')
  const search = page.getByRole('searchbox', { name: 'Search games' })
  await search.fill('Fox')
  await search.press('Enter')
  await expect(page).toHaveURL(/\/games\/directory\?q=Fox$/)
  const cards = page.locator('[data-game-id]')
  await expect(cards).toHaveCount(48)
  const next = page.waitForRequest(request => request.url().includes('/api/v1/games/directory?'))
  await cards.last().scrollIntoViewIfNeeded()
  expect(new URL((await next).url()).searchParams.get('limit')).toBe('48')
  await expect(cards).toHaveCount(53)
  expect(new Set(await cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-game-id')))).size).toBe(53)
  const current = page.url()
  const link = cards.last().getByRole('link')
  const name = await link.locator('strong').textContent()
  await link.scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => window.scrollY)
  await link.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name!)
  await page.goBack()
  await expect(page).toHaveURL(current)
  await expect(cards).toHaveCount(53)
  await expect(cards.last().getByRole('link').locator('strong')).toHaveText(name!)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(Math.max(0, before - 16))
  await page.getByRole('button', { name: 'Preferences' }).click()
  await page.getByRole('radio', { name: '简体中文' }).click()
  await expect(page).toHaveURL(/\/games\/directory\?q=Fox$/)
  const chinese = page.getByRole('searchbox', { name: '搜索游戏' })
  await chinese.focus()
  await chinese.dispatchEvent('compositionstart', { data: '' })
  await chinese.fill('狐狸')
  await page.waitForTimeout(380)
  await expect(page).toHaveURL(/q=Fox$/)
  await chinese.dispatchEvent('compositionend', { data: '狐狸' })
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('狐狸')
  await expect(cards.first().getByRole('link').locator('strong')).toHaveText('狐狸图册')
  await expect(cards).toHaveCount(1)
})

test('collection list keeps search, sorting and the return link accessible', async ({ page, request }) => {
  await page.route('https://**', route => route.abort())
  const collection = await (await request.get(api + '/collections/' + sfwCollection + '?locale=en')).json()
  const title = collection.localizations.find((item: { locale: string }) => item.locale === 'en').name
  await page.goto(sfw + '/games/collections')
  const input = page.getByRole('searchbox', { name: 'Search collections or games' })
  await input.fill(title)
  await input.press('Enter')
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(title)
  await page.getByRole('combobox', { name: 'Sort by' }).click()
  await page.getByRole('option', { name: 'Most games' }).click()
  await expect.poll(() => new URL(page.url()).searchParams.get('sort')).toBe('members_desc')
  await expect(input).toHaveValue(title)
  await page.locator('main article a[href*="/' + sfwCollection + '/"]').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
  const back = page.locator('main header a[href="/games/collections"]')
  await expect(back).toHaveCSS('text-decoration-line', 'none')
  await back.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(sfw + '/games/collections')
})

test('collection timeline selects one phase and keeps the full editorial order separate', async ({ page, request }) => {
  await page.route('https://**', route => route.abort())
  const path = '/collections/' + sfwCollection
  const read = async (query: string) => {
    const response = await request.get(api + path + '?locale=en&regions=us,de,jp&' + query)
    expect(response.status()).toBe(200)
    return response.json()
  }
  const collection = await read('view=editorial')
  await page.goto(sfw + '/games' + path + '/' + collection.slug)
  const phases = page.getByRole('radiogroup', { name: 'Release status' })
  await expect(phases.getByRole('radio', { name: 'Released', exact: true })).toBeChecked()
  const ids = (shape: string) => page.locator('[data-shape=' + shape + ']').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('href')!.split('/')[2]))
  for (const [index, phase] of ['released', 'released_unknown', 'upcoming_overdue', 'upcoming', 'upcoming_tba', 'unknown'].entries()) {
    const result = await read('view=timeline&phase=' + phase)
    expect(result.member_count).toBe(collection.member_count)
    await phases.getByRole('radio').nth(index).click()
    await expect(page.locator('[data-phase=' + phase + ']')).toBeVisible()
    expect(await ids('timeline')).toEqual(result.members.items.map((g: { public_id: string }) => g.public_id))
    if (!result.members.items.length) await expect(page.getByText('No games with this release status.')).toBeVisible()
  }
  await page.reload()
  await expect(page.locator('[data-phase=unknown]')).toBeVisible()
  await page.getByRole('tab', { name: 'Editorial' }).click()
  await expect(phases).toHaveCount(0)
  expect(await ids('editorial')).toEqual(collection.members.items.map((g: { public_id: string }) => g.public_id))
  await page.getByRole('tab', { name: 'Timeline' }).click()
  await expect(page.locator('[data-phase=released]')).toBeVisible()
})

test('touch, dark, reduced motion, cover fallback and Start menu at 390px', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 820 }, hasTouch: true, isMobile: true,
    colorScheme: 'dark', reducedMotion: 'reduce' })
  await context.route('https://cdn.cloudflare.steamstatic.com/**', route => route.abort())
  const page = await context.newPage()
  try {
    await page.goto(sfw + '/zh/start')
    await page.locator('header button:has([data-start-logo])').tap()
    await page.locator('[data-start-brand]').getByRole('link', { name: '游戏', exact: true }).tap()
    await expect(page).toHaveURL(/\/games$/)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.getByRole('region', { name: '游戏推荐' })).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await page.getByRole('link', { name: '狐狸故事集' }).tap()
    await expect(page.getByRole('tab', { name: '时间线', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('heading', { name: '已发行', exact: true })).toBeVisible()
    await page.getByRole('radio', { name: '原定发行时间已过' }).tap()
    await expect(page.getByRole('link', { name: /Fox Signal/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /Fox Signal/ }).locator('img')).toHaveCount(0)
    await page.getByRole('tab', { name: '策展视图', exact: true }).tap()
    await expect(page).toHaveURL(/view=editorial$/)
    await expect(page.locator('[data-shape=editorial]').first()).toBeVisible()
  } finally {
    await context.close()
  }
})

test('game discovery changes lanes locally and keeps the destination in sync', async ({ page, request }) => {
  await page.route('https://**', route => route.abort())
  const home = await (await request.get(api + '/discovery?locale=en&regions=us,de,jp')).json()
  expect(home).not.toHaveProperty('resources')
  await page.goto(sfw + '/games')
  await expect(page.getByRole('radio', { name: 'Recently Released' })).toBeChecked()
  for (const [title, key, target] of [
    ['Recently Released', 'released', '?phase=released&sort=release_desc'],
    ['Recently Added', 'recent', ''], ['Free to Play', 'free', '?price=free'], ['Special Offers', 'offers', '?price=discount'],
  ]) {
    await page.getByRole('radio', { name: title }).click()
    const section = page.getByRole('region', { name: title, exact: true })
    await expect(section.getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/games/directory' + target)
    expect(home[key].length).toBeLessThanOrEqual(8)
    const cards = section.locator('[data-shape=horizontal]')
    await expect(cards).toHaveCount(home[key].length)
    expect(await cards.evaluateAll(items => items.every(card => {
      const rect = card.getBoundingClientRect()
      const cover = card.querySelector('[data-ratio="game"]')!.getBoundingClientRect()
      const name = card.querySelector('strong[title]')!.getBoundingClientRect()
      const inset = name.left - rect.left
      return getComputedStyle(card).backgroundColor !== 'rgba(0, 0, 0, 0)' &&
        cover.top === rect.top && cover.width === rect.width && inset >= 8 && inset <= 12 &&
        items.every(other => other.getBoundingClientRect().top !== rect.top || other.getBoundingClientRect().height === rect.height)
    }))).toBe(true)
  }
  await expect(page.locator('#overview-resources')).toHaveCount(0)
  await expect(page.locator('main :is([data-promotion], [data-advertisement]) + #steam-rankings')).toHaveCount(1)
})

test('overview links open the same fixed charts and search preserves positions', async ({ page, request }) => {
  await page.route('https://**', route => route.abort())
  await page.goto(sfw + '/games')
  await expect(page.getByRole('button', { name: 'Random Game' })).toHaveCount(0)
  for (const view of ['players', 'discount', 'released', 'rising']) {
    const table = page.locator('table[data-view=' + view + ']')
    await table.scrollIntoViewIfNeeded()
    const response = await request.get(api + '/rankings?locale=en&regions=us,de,jp&view=' + view)
    expect(response.status()).toBe(200)
    const data = await response.json()
    const ids = data.items.slice(0, 10).map((item: { public_id: string }) => item.public_id)
    await expect(table.locator('tbody tr')).toHaveCount(ids.length)
    const aligned = await table.locator('tbody tr').evaluateAll(rows => rows.every((row, i) => {
      const cover = row.querySelector('[data-ratio="game"]')!.getBoundingClientRect()
      const name = row.querySelector('th a > span')!.getBoundingClientRect()
      return cover.height === row.getBoundingClientRect().height && name.width > 0 &&
        (!i || cover.top === rows[i - 1].querySelector('[data-ratio="game"]')!.getBoundingClientRect().bottom)
    }))
    expect(aligned).toBe(true)
    expect(await table.locator('tbody a').evaluateAll(links => links.map(link => link.getAttribute('href')!.split('/')[2]))).toEqual(ids)
    await expect(table.locator('thead a')).toHaveAttribute('href', '/games/rankings?view=' + view)
  }
  await page.locator('table[data-view=released] thead a').click()
  await expect(page).toHaveURL(sfw + '/games/rankings?view=released')
  const dates = page.locator('tbody [data-field=date] time')
  await expect(dates.first()).toHaveCSS('font-variant-numeric', 'tabular-nums')
  expect(await dates.evaluateAll(items => items.every(el =>
    /^\d{4}-\d{2}-\d{2}$/.test(el.textContent!) && el.textContent === el.getAttribute('datetime')))).toBe(true)
  const row = page.locator('tbody tr').first()
  await expect(row).toBeVisible()
  const position = await row.locator('td').first().innerText()
  const name = await row.locator('a').innerText()
  const input = page.getByRole('searchbox', { name: 'Search game names' })
  await input.fill(name)
  await input.press('Enter')
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(name)
  await expect(row.locator('td').first()).toHaveText(position)
  await page.getByRole('radio', { name: 'Rising', exact: true }).click()
  await expect(page.locator('table[data-view=rising]')).toBeVisible()
  await input.fill('no-such-title-suite')
  await input.press('Enter')
  await expect(page.getByText('No matches in this ranking.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Rising', exact: true })).toBeChecked()
  await expect(input).toHaveValue('no-such-title-suite')
})

test('directory tag roles move atomically and restore from history', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(sfw + '/zh/games/directory')
  await expect(page.getByRole('button', { name: '偏好设置', exact: true })).toBeEnabled()
  const sidebar = page.getByRole('complementary', { name: '筛选条件' })
  const choice = (name: string) => sidebar.getByRole('radio', { name, exact: true })
  const chip = (name: string) => sidebar.getByRole('button', { name, exact: true })
  await expect(sidebar.locator('details[open] summary')).toHaveText(['核心类型', '角色形态'])
  await expect(choice('任一')).toBeChecked()
  await expect(sidebar.getByRole('radiogroup', { name: '内容分级' })).toHaveCount(0)
  const requests: string[] = []
  page.on('request', req => { if (req.url().includes('/_serverFn/')) requests.push(req.method()) })
  await choice('排除').click()
  await choice('任一').click()
  await expect(choice('任一')).toBeChecked()
  expect(requests).toEqual([])
  await chip('冒险探索').click()
  await chip('解谜').click()
  await choice('必选').click()
  await chip('兽人').click()
  await choice('排除').click()
  await chip('解谜').click()
  await expect(page).toHaveURL(/\?tags=adventure&tags_all=anthro&tags_exclude=puzzle$/)
  await expect(chip('解谜')).toHaveAttribute('data-match', 'exclude')
  const summary = sidebar.locator('summary').filter({ hasText: '核心类型' })
  await summary.click()
  await expect(summary).toContainText('2')
  await chip('兽人').click()
  await expect(page).toHaveURL(/\?tags=adventure&tags_exclude=anthro%2Cpuzzle$/)
  await expect(chip('解谜')).toBeHidden()
  await chip('兽人').click()
  await expect(page).toHaveURL(/\?tags=adventure&tags_exclude=puzzle$/)
  await page.reload()
  await expect(page.getByRole('button', { name: '偏好设置', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: /移除.*排除.*解谜/ }).click()
  await expect(page).toHaveURL(/\?tags=adventure$/)
  await page.goBack()
  await expect(chip('解谜')).toHaveAttribute('data-match', 'exclude')
  await page.goForward()
  await expect(chip('解谜')).toHaveAttribute('data-match', 'none')
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(page).toHaveURL(/\/games\/directory$/)
})

test('mobile game filters keep drafts local until applied', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(sfw + '/zh/games/directory')
  const trigger = page.getByRole('button', { name: '筛选条件', exact: true })
  const dialog = page.getByRole('dialog')
  await trigger.click()
  await expect(dialog.locator('details[open] summary')).toHaveText(['核心类型', '角色形态'])
  const adventure = dialog.getByRole('button', { name: '冒险探索', exact: true })
  await adventure.click()
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await expect(page).toHaveURL(/games\/directory$/)
  await trigger.click()
  await expect(adventure).toHaveAttribute('data-match', 'none')
  await adventure.click()
  await dialog.getByRole('button', { name: '应用筛选' }).click()
  await expect(page).toHaveURL(/\?tags=adventure$/)
  await expect(dialog).toBeHidden()
})

test('directory ratings only narrow a confirmed scope and shared links retain their tags', async ({ request }) => {
  for (const [kind, tag] of [['games', 'adventure'], ['sites', 'forum']]) {
    const directory = '/' + kind + '/directory'
    const url = sfw + '/api/v1' + directory + '?locale=en&'
    for (const query of ['rating=nsfw', 'rating=unknown', 'tags_all=nonexistent', 'tags=' + tag + '&tags_exclude=' + tag]) {
      expect((await request.get(url + query)).status()).toBe(400)
    }
    const safe = await request.get(sfw + directory + '?tags=' + tag + '&rating=nsfw')
    expect(safe.status()).toBe(200)
    expect(new URL(safe.url()).search).toBe('?tags=' + tag)
    expect(await safe.text()).not.toContain('aria-label="Content rating"')
  }
})

test('genre navigation is shared without a visible header or legacy query', async ({ page, request }) => {
  const channel = await (await request.get(api + '/discovery')).json()
  await page.route('https://**', route => route.abort())
  for (const path of ['/', '/games']) {
    await page.goto(sfw + path)
    const genres = page.getByRole('navigation', { name: 'Browse by Genre' })
    const links = genres.getByRole('link')
    await expect(links).toHaveCount(channel.genres.length)
    for (const [index, genre] of channel.genres.entries()) {
      await expect(links.nth(index)).toHaveAttribute('href', '/games/directory?tags=' + genre.code)
    }
    await expect(page.getByRole('heading', { name: 'Browse by Genre' })).toHaveCount(0)
    if (path === '/games') {
      await expect(page.locator('[data-lane=released] + nav:has(a[href*="?tags="])')).toHaveCount(1)
    }
    if (path === '/' && !channel.offers.length) await expect(page.locator('#offers-games')).toHaveCount(0)
  }
})
