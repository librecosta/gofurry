import { test, expect } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'

test('Dev Web never serves private YAML from the project root', async ({ request }) => {
  expect((await request.get('/config.example.yaml')).status()).toBe(403)
})

test('Dev Web and Start load their own SCSS Modules in both system themes', async ({ browser }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ colorScheme })
    const page = await context.newPage()
    await page.goto('/start')
    await expect(page.locator('html')).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(29, 31, 34)' : 'rgb(242, 227, 208)')
    await expect(page.getByRole('search')).toHaveCSS('height', '48px')
    await expect(page.locator('[data-start-logo]')).toHaveCSS('width', '40px')
    await page.goto('/')
    await expect(page.locator('[aria-labelledby="homepage-title"]')).toHaveCSS('padding-top', '20px')
    await expect(page.locator('html')).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(24, 25, 28)' : 'rgb(255, 255, 255)')
    await context.close()
  }
})

test('Dev Galleries render one section on direct requests and fall back for invalid search', async ({ browser }) => {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    for (const [path, section, expected] of [
      ['/start/lab/ui/?section=overlays', 'overlays', 'Overlays'],
      ['/start/lab/ui/?section=invalid', 'foundation', 'Foundation'],
      ['/lab/ui/main?section=components', 'components', 'Component directory'],
      ['/lab/ui/main?section=typography', 'typography', 'Typography'],
      ['/lab/ui/main?section=inputs', 'inputs', 'Inputs'],
      ['/lab/ui/main?section=choices', 'choices', 'Choices'],
      ['/lab/ui/main?section=navigation', 'navigation', 'Navigation'],
      ['/lab/ui/main?section=overlays', 'overlays', 'Overlays'],
      ['/lab/ui/main?section=feedback', 'feedback', 'Feedback'],
      ['/lab/ui/main?section=editorial', 'editorial', 'Editorial content'],
      ['/lab/ui/main?section=media', 'media', 'Media browser'],
      ['/lab/ui/main?section=reviews', 'reviews', 'Reviews'],
      ['/lab/ui/main?section=steam-rankings', 'steam-rankings', 'Game rankings'],
      ['/lab/ui/main?section=advertising', 'advertising', 'Promotion strips'],
      ['/lab/ui/main?section=data-display', 'data-display', 'Data display'],
      ['/lab/ui/main?section=reading', 'reading', 'Reading'],
      ['/lab/ui/main?section=timelines', 'timelines', 'Timelines'],
      ['/lab/ui/main?section=avatars', 'avatars', 'Avatars'],
      ['/lab/ui/main?section=layouts', 'layouts', 'Layouts'],
      ['/lab/ui/main?section=invalid', 'colors', 'Colors'],
    ]) {
      expect((await page.goto(path))?.status()).toBe(200)
      const panel = page.locator('[data-gallery-section]')
      await expect(panel).toHaveCount(1)
      await expect(panel).toHaveAttribute('data-gallery-section', section)
      await expect(panel.locator('h1, h2').first()).toHaveText(expected)
      if (section === 'components') {
        await expect(panel).toContainText('Modern Editorial')
        await expect(panel.getByText('Planned')).toHaveCount(0)
        const sections = page.locator('nav[aria-label="Main site foundations"] a')
        const links = (items: typeof sections) => items.evaluateAll(nodes => nodes.map(node => (node as HTMLAnchorElement).search).sort())
        expect(await links(panel.getByRole('link'))).toEqual((await links(sections)).filter(s => s !== '?section=components'))
      }
    }
  } finally {
    await context.close()
  }
})

test('Main Gallery uses the page inset, responsive directory and local media controls', async ({ page }) => {
  const mutations: string[] = []
  page.on('request', request => {
    if (!['GET', 'HEAD'].includes(request.method())) mutations.push(new URL(request.url()).pathname)
  })
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/lab/ui/main?section=layouts')
  const root = page.locator('[data-main-preview-theme]')
  await expect(root).toHaveAttribute('data-ready', 'true')
  const container = page.locator('[data-layout-slot="content"]')
  await expect(container).toHaveCSS('width', '1200px')
  await expect(container).toHaveCSS('padding-inline-start', '32px')
  await page.getByRole('radio', { name: 'Directory', exact: true }).click()
  const rail = container.locator('aside')
  await expect(rail).toHaveCSS('border-inline-end-width', '1px')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(rail).toBeHidden()
  await expect(container).toHaveCSS('padding-inline-start', '16px')
  await page.goto('/lab/ui/main?section=media')
  await expect(root).toHaveAttribute('data-ready', 'true')
  await page.getByRole('radio', { name: 'Dark', exact: true }).click()
  await expect(page.locator('[data-main-preview-theme]')).toHaveAttribute('data-main-preview-theme', 'dark')
  const media = page.locator('[data-game-media]')
  await expect(media.locator('video')).toHaveCount(1)
  await media.getByRole('button', { name: 'Next media' }).click()
  await expect(media.locator('video')).toHaveCount(0)
  await media.getByRole('button', { name: 'Enter web fullscreen' }).click()
  await expect(media).toHaveAttribute('data-web', 'true')
  await page.keyboard.press('Escape')
  await expect(media).not.toHaveAttribute('data-web', 'true')
  await expect(page.getByRole('status', { name: 'Loading media' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  expect(mutations).toEqual([])
})

test('Gallery external warnings wrap long URLs and keep consent local to the example', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/lab/ui/main?section=overlays', { waitUntil: 'networkidle' })
  await expect(page.locator('[data-main-preview-theme]')).toHaveAttribute('data-ready', 'true')
  await page.getByRole('link', { name: '长地址' }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '即将离开 GoFurry' })
  const url = await dialog.getByRole('link', { name: '继续访问' }).getAttribute('href')
  const address = dialog.getByText(url!, { exact: true })
  await expect(address).toBeVisible()
  expect(await address.evaluate(node => {
    for (let el: Element | null = node; el; el = el.parentElement) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth) return false
      if (el.role === 'dialog') return el.getBoundingClientRect().right <= innerWidth
    }
    return false
  })).toBe(true)
  await dialog.getByRole('button', { name: '关闭外链访问提示' }).click()
  const notice = page.getByRole('dialog', { name: '关闭外链访问提示' })
  await notice.getByRole('checkbox').click()
  await notice.getByRole('button', { name: '确认关闭' }).click()
  await expect(page.getByRole('switch', { name: '外链访问提示' })).not.toBeChecked()
  await expect(page.getByRole('switch', { name: 'External link warnings' })).toBeChecked()
  expect(await page.evaluate(() => localStorage.getItem('gofurry.externalLinkWarnings'))).toBeNull()
})

test('Editorial milestones end connectors at each row and wrap a fifth item', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/lab/ui/main?section=timelines')
  await expect(page.locator('[data-main-preview-theme]')).toHaveAttribute('data-ready', 'true')
  const sample = page.getByRole('region', { name: 'Editorial milestones' })
  const items = sample.getByRole('listitem')
  await expect(items).toHaveCount(5)
  await page.waitForLoadState('networkidle')
  for (const [label, columns] of [['Full width', 4], ['Wrapped', 2], ['Vertical', 1]] as const) {
    await sample.getByRole('radio', { name: label }).click()
    await expect.poll(() => items.evaluateAll(nodes => nodes.map(node => ({
      row: node.getBoundingClientRect().top === nodes[0].getBoundingClientRect().top,
      line: getComputedStyle(node, '::before').content !== 'none',
    })))).toEqual(Array.from({ length: 5 }, (_, i) => ({
      row: i < columns, line: i < 4 && (columns === 1 || (i + 1) % columns !== 0),
    })))
  }
})

test('Game update bylines align mixed scripts and omit absent authors', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/lab/ui/main?section=editorial')
  const rows = page.getByRole('region', { name: 'Game update metadata' }).locator('p')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(1)).toHaveText('夜游记')
  const first = rows.first()
  await expect(first).toHaveText('River Lights 河灯·Studio North')
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  const tops = await first.locator('a > span, :scope > span').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top))
  expect(tops).toHaveLength(3)
  expect(new Set(tops).size).toBe(1)
  const [width, content, name, author] = await rows.last().evaluate(row => [
    row.clientWidth, row.scrollWidth, row.firstElementChild!.clientWidth, row.lastElementChild!.clientWidth,
  ])
  expect(content).toBe(width)
  expect(Math.min(name, author)).toBeGreaterThan(width / 3)
})

test('Timeline dashes flow in sequence, align to the cover and honor reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/lab/ui/main?section=timelines')
  await expect(page.locator('[data-main-preview-theme]')).toHaveAttribute('data-ready', 'true')
  const released = page.locator('[data-phase="released"]')
  const nodes = released.locator('ol > li')
  const first = nodes.first()
  await expect(first.locator('[data-ratio="game"]')).toBeVisible()
  const connector = () => first.evaluate(node => {
    const bounds = node.getBoundingClientRect()
    const cover = node.querySelector('[data-ratio="game"]')!.getBoundingClientRect()
    const line = getComputedStyle(node, '::after')
    return { offset: bounds.top + parseFloat(line.top) + parseFloat(line.height) / 2 - (cover.top + cover.height / 2),
      height: parseFloat(line.height), animation: line.animationName }
  })
  expect((await connector()).height).toBe(2)
  expect(Math.abs((await connector()).offset)).toBeLessThan(1)

  // Sample two consecutive frames to verify the compiled keyframes are running.
  await expect.poll(() => nodes.evaluateAll(async items => {
    const positions = () => [0, 2, 3].map(index => {
      const style = getComputedStyle(items[index], '::after')
      return parseFloat(index === 2 ? style.backgroundPositionY : style.backgroundPositionX)
    })
    const start = positions()
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return positions().map((value, index) => {
      const delta = value - start[index]
      return Math.sign(delta - 10 * Math.round(delta / 10))
    })
  })).toEqual([1, 1, -1])

  await page.waitForLoadState('networkidle')
  await page.getByRole('radio', { name: 'Static', exact: true }).click()
  const staticLine = page.locator('ol[data-motion="static"] > li').first()
  await expect.poll(() => staticLine.evaluate(node => getComputedStyle(node, '::after').animationName)).toBe('none')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(async () => (await connector()).animation).toBe('none')
})

test('Main Gallery fields wait for Chinese composition before submitting or filtering', async ({ page, context }) => {
  await page.goto('/lab/ui/main?section=inputs')
  await expect(page.locator('[data-main-preview-theme]')).toHaveAttribute('data-ready', 'true')
  await page.waitForLoadState('networkidle')
  const session = await context.newCDPSession(page)
  const compose = (text: string) => session.send('Input.imeSetComposition', {
    text, selectionStart: text.length, selectionEnd: text.length,
  })

  const search = page.getByRole('searchbox', { name: 'Search GoFurry' })
  await search.click()
  await compose('chengdu')
  await expect(search).toHaveValue('chengdu')
  await search.press('Enter')
  await expect(page.getByText('Searched for “chengdu”')).toHaveCount(0)
  await session.send('Input.insertText', { text: '成都' })
  await expect(search).toHaveValue('成都')
  await search.press('Enter')
  await expect(page.getByText('Searched for “成都”')).toBeVisible()

  const city = page.getByRole('combobox', { name: 'City', exact: true })
  await city.click()
  await compose('chengdu')
  await city.press('Enter')
  await expect(city).toHaveValue('chengdu')
  await expect(city).not.toHaveAttribute('aria-busy', 'true')
  await session.send('Input.insertText', { text: '成都' })
  await expect(page.getByRole('option', { name: '成都 · Chengdu' })).toBeVisible()
  await city.press('ArrowDown')
  await city.press('Enter')
  await expect(city).toHaveValue('成都 · Chengdu')
})

test('Main Gallery Select fits its options and keeps a stable compact trigger', async ({ page }) => {
  await page.goto('/lab/ui/main?section=inputs')
  await expect(page.locator('[data-main-preview-theme]')).toHaveAttribute('data-ready', 'true')
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const order = page.getByRole('combobox', { name: 'Directory order' })
  const initialWidth = (await order.boundingBox())!.width
  for (const name of ['Latest added', 'Site name', 'Weekly heat']) {
    await order.press('Enter')
    const option = page.getByRole('option', { name, exact: true })
    const label = option.locator('[class*="optionLabel"]')
    await expect(label).toHaveCSS('white-space', 'nowrap')
    expect(await label.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    await option.click()
    await expect(order).toHaveText(name, { useInnerText: true })
    expect((await order.boundingBox())!.width).toBe(initialWidth)
  }

  await page.setViewportSize({ width: 320, height: 850 })
  await page.getByRole('button', { name: 'Open floating field' }).click()
  const destination = page.getByRole('combobox', { name: 'Destination' })
  await destination.click()
  const long = page.getByRole('option', { name: /^An independently maintained archive/ })
  const label = long.locator('[class*="optionLabel"]')
  await expect(label).toHaveCSS('text-overflow', 'ellipsis')
  expect(await label.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true)
  const bounds = (await long.boundingBox())!
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320)
})

test('SCSS Modules HMR and Fast Refresh preserve open state', async ({ page, request }) => {
  const source = new URL('../src/home/homepage.tsx', import.meta.url)
  const stylesheet = new URL('../src/home/homepage.module.scss', import.meta.url)
  const original = await readFile(source, 'utf8')
  const originalCSS = await readFile(stylesheet, 'utf8')
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => { if (e.type() === 'error') errors.push(e.text()) })
  try {
    const html = await (await request.get('/')).text()
    expect(html).toContain('/src/styles/global.scss')
    // The fixture origin differs from the developer's registered account origin.
    await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    expect(errors).toEqual([])
    const home = page.locator('[aria-labelledby="homepage-title"]')
    await expect(home).toHaveCSS('padding-top', '20px')
    await expect(home.getByRole('button', { name: /Show banner|显示第/ })).toHaveCount(0)
    await expect(home.locator('canvas')).toHaveCount(0)
    await page.getByRole('button', { name: /偏好设置|Preferences/ }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.evaluate(() => { (window as unknown as { hmrMarker: boolean }).hmrMarker = true })
    await writeFile(stylesheet, originalCSS.replace('padding-block: var(--space-20)', 'padding-block: 48px'))
    await expect(home).toHaveCSS('padding-top', '48px', { timeout: 20_000 })
    const probe = original.replace('{homeTitle[locale]}</h1>', 'GoFurry HMR verified</h1>')
    expect(probe).not.toBe(original)
    await writeFile(source, probe)
    await expect(page.getByRole('heading', { name: 'GoFurry HMR verified' })).toBeVisible()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { hmrMarker: boolean }).hmrMarker)).toBe(true)
    expect(errors).toEqual([])
  } finally {
    await writeFile(source, original)
    await writeFile(stylesheet, originalCSS)
  }
})

test('Workspace UI Gallery works on its own and keeps example preferences separate', async ({ page }) => {
  const reads: string[] = []
  page.on('request', req => {
    if (new URL(req.url()).pathname.startsWith('/api/')) reads.push(req.method())
  })
  await page.goto('/workspace/lab/ui/#icon-button')
  await page.reload()
  await expect(page.locator('article h1')).toHaveText('IconButton')
  const icon = await page.locator('link[rel=icon]').evaluate((el: HTMLLinkElement) => el.href)
  const brand = await page.request.get('/brand/gofurry-favicon.png')
  expect(await (await page.request.get(icon)).body()).toEqual(await brand.body())
  const settings = page.locator('[data-row=md]').getByRole('button', { name: 'Settings' })
  await settings.hover()
  await expect(page.getByRole('tooltip')).toHaveText('Settings')
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await page.getByRole('button', { name: '简体中文' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await expect(page.locator('html')).toHaveAttribute('lang', /^zh/)
  for (const width of [841, 360]) {
    await page.setViewportSize({ width, height: 800 })
    for (const id of ['colors', 'avatar', 'sidebar-navigation', 'page-header', 'button']) {
      const item = page.locator('nav a[href="#' + id + '"]')
      await item.click()
      await expect(item).toHaveAttribute('aria-current', 'page')
      await expect(page).toHaveTitle(/Workspace UI Gallery/)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
  }
  expect(await page.evaluate(() => localStorage.getItem('gofurry.workspace.lab.theme'))).toBe('dark')
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter(k => /^gofurry[.]workspace[.](?!lab[.])/.test(k)),
    ),
  ).toEqual([])
  expect(reads).toEqual([])
})

// Folder validation and local review run against the production UI in folders.spec and uploads.spec.
test('Workspace UI Gallery keeps keyboard focus visible and fields stable without API writes', async ({
  page,
}) => {
  const writes: string[] = []
  page.on('request', r => {
    if (r.method() !== 'GET' || new URL(r.url()).pathname.startsWith('/api/')) writes.push(r.method())
  })
  await page.goto('/workspace/lab/ui/#text-field')
  const input = page.getByRole('textbox', { name: 'filled md', exact: true })
  await expect(input).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const size = await input.boundingBox()
  await input.focus()
  await expect(input).toHaveCSS('outline-style', 'none')
  await expect(input).toHaveCSS('box-shadow', 'none')
  expect(await input.boundingBox()).toEqual(size)
  await page.goto('/workspace/lab/ui/#menu')
  await page.emulateMedia({ forcedColors: 'active' })
  const menu = page.getByRole('button', { name: 'More actions' })
  await menu.press('Enter')
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(menu).toHaveCSS('outline-style', 'solid')
  expect(writes).toEqual([])
})

test('Workspace UI Gallery scopes Compact, follows system colors and keeps portals in theme', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', r => {
    const path = new URL(r.url()).pathname
    if (path.startsWith('/api/') || path.startsWith('/v1/') || r.method() !== 'GET') requests.push(path)
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/workspace/lab/ui/#inspector')
  const scope = page.locator('[data-gallery-preview]').first()
  await expect(scope).toHaveCSS('background-color', 'rgb(32, 33, 36)')
  await expect(page.getByRole('button', { name: '#202124' }).first()).toBeVisible()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.getByRole('button', { name: '#FFFFFF' }).first()).toBeVisible()
  await expect(page.locator('[data-pass=false]')).toContainText(['text-muted / surface'])
  await expect(page.locator('[data-pass=na]')).toContainText(['control-border / field', 'divider / shell'])
  await expect(page.locator('[data-pass]').filter({ hasText: 'choice-border / canvas' })).toContainText('3')
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(page.locator('[data-pass=na]').filter({ hasText: 'focus-indicator / canvas' })).toContainText(
    '—',
  )
  await expect(page.locator('[data-pass]')).not.toContainText(['NaN'])
  await page.emulateMedia({ forcedColors: 'none' })
  await expect(page.locator('[data-pass=true]')).toContainText([
    'text-secondary / selected',
    'tooltip-foreground / tooltip-background',
    'control-border-strong / field',
    'focus-indicator / canvas',
    'scrollbar-thumb / elevated',
  ])
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await page.getByRole('link', { name: 'Typography' }).click()
  await page.reload()
  await expect(page.locator('[data-role]')).toHaveCount(9)
  await expect(scope).toHaveCSS('font-size', '13px')
  await expect(page.locator('[data-role=navigation]')).toHaveCSS('font-weight', '450')
  await page.getByRole('link', { name: 'Motion', exact: true }).click()
  const trigger = page.getByRole('button', { name: 'Open dialog' })
  await trigger.click()
  await expect(page.getByRole('dialog')).toHaveCSS('background-color', 'rgb(44, 46, 50)')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await page.getByRole('button', { name: 'Simulate reduced motion' }).click()
  await trigger.click()
  await expect(page.getByRole('dialog')).toHaveCSS('transition-duration', '0s')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await page.getByRole('link', { name: 'Inspector & Workspace' }).click()
  await page.getByRole('button', { name: 'Full preview' }).click()
  await expect(page.getByRole('button', { name: 'New folder', exact: true })).toHaveCSS('height', '32px')
  await expect(page.locator('[data-grid] img')).toHaveCount(45)
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expect(
    page
      .locator('article [data-collapsed=true][data-surface=shell]')
      .filter({ has: page.getByRole('button', { name: 'Expand sidebar' }) }),
  ).toHaveCSS('width', '56px')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--focus-indicator'),
    ),
  ).toBe('')
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter(
        k => k.startsWith('gofurry.workspace.') && !k.startsWith('gofurry.workspace.lab.'),
      ),
    ),
  ).toEqual([])
  expect(requests).toEqual([])
})

test('Workspace UI Gallery ScrollArea preserves native scrolling and tracks overflow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/workspace/lab/ui/#scroll-area')
  const area = (name: string) => page.getByRole('region', { name, exact: true })
  const tree = area('Sidebar & folder tree')
  await expect(tree).toHaveAttribute('tabindex', '0')
  const width = await tree.evaluate(el => el.clientWidth)
  const thumb = tree.locator('..').locator('[data-orientation=vertical] [data-orientation]')
  await expect(thumb).toHaveCSS('width', '12px')
  const thickness = () => thumb.evaluate(el => getComputedStyle(el, '::before').width)
  expect(await thickness()).toBe('6px')
  await thumb.hover()
  expect(await thickness()).toBe('8px')
  const box = (await thumb.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(box.x + 6, box.y + 115, { steps: 5 })
  await page.mouse.up()
  await expect.poll(() => tree.evaluate(el => el.scrollTop)).toBeGreaterThan(100)
  expect(await tree.evaluate(el => el.clientWidth)).toBe(width)
  await tree.focus()
  await page.keyboard.press('Home')
  await expect.poll(() => tree.evaluate(el => el.scrollTop)).toBe(0)
  await page.keyboard.press('PageDown')
  await expect.poll(() => tree.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await area('Horizontal').hover()
  await page.mouse.wheel(240, 0)
  await expect.poll(() => area('Horizontal').evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
  const both = area('Both axes')
  await both.hover()
  await page.mouse.wheel(125, 145)
  await expect.poll(() => both.evaluate(el => el.scrollLeft > 0 && el.scrollTop > 0)).toBe(true)
  await expect(area('No overflow')).toHaveAttribute('tabindex', '-1')
  await expect(area('No overflow').locator('..').locator('[data-orientation]')).toHaveCount(0)
  const list = area('Dynamic list')
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Remove' }).click()
  await expect(list).toHaveAttribute('tabindex', '-1')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: 'Last row' }).click()
  await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(thumb).toBeHidden()
  await expect(tree).toHaveCSS('scrollbar-width', 'auto')
})

test('Workspace UI Gallery navigation feedback delays, supersedes and clears pending states', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#navigation-progress')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const bar = page.locator('[data-contained=true]')
  await expect(bar).toBeAttached()
  await page.clock.install()
  await page.clock.pauseAt(new Date(Date.now() + 3000))
  await button('100 ms').click()
  await page.clock.runFor(149)
  await expect(bar).toBeHidden()
  await button('Start').click()
  await page.clock.runFor(149)
  await expect(bar).toBeHidden()
  await page.clock.runFor(1)
  await expect(bar).toBeVisible()
  await expect(bar).toHaveCSS('height', '2px')
  await expect(bar).toHaveCSS('pointer-events', 'none')
  await button('Rapid navigation').click()
  await page.clock.runFor(700)
  await expect(bar).toBeVisible()
  await page.clock.resume()
  await button('Fail').click()
  await expect(bar).toBeHidden()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await button('Start').click()
  await expect(bar).toBeVisible()
  expect(await bar.evaluate(el => el.getAnimations().length)).toBe(0)
  await button('Cancel').click()
  await expect(bar).toBeHidden()
  await button('8 s').click()
  await page.getByRole('link', { name: 'ScrollArea', exact: true }).click()
  await expect(bar).toHaveCount(0)
})

test('Workspace UI Gallery actions preserve Compact geometry, names and loading slots', async ({ page }) => {
  for (const icons of [false, true]) {
    await page.goto('/workspace/lab/ui/#' + (icons ? 'icon-button' : 'button'))
    await page.locator('[data-sizes]').waitFor()
    await page.evaluate(() => document.fonts.ready)
    const samples = page.locator('[data-sizes] button')
    const measure = () =>
      samples.evaluateAll(items =>
        items.map(el => {
          const rect = el.getBoundingClientRect()
          return [rect.x, rect.y, rect.width, rect.height]
        }),
      )
    const before = await measure()
    const rows = page.locator('[data-row]')
    await expect(rows).toHaveCount(icons ? 5 : 4)
    for (const [i, row] of (await rows.all()).entries()) {
      const first = row.locator('button').first()
      const size = (icons ? 24 : 28) + i * 4 + 'px'
      await expect(first).toHaveCSS('height', size)
      if (icons) await expect(first).toHaveCSS('width', size)
      const glyph = row.locator('button svg').first()
      const px = (icons ? [14, 14, 16, 18, 20] : [14, 16, 16, 18])[i] + 'px'
      await expect(glyph).toHaveCSS('width', px)
      await expect(glyph).toHaveCSS('height', px)
    }
    const toggle = page.getByRole('button', { name: 'Toggle loading' })
    await toggle.click()
    await expect(samples.first()).toHaveAttribute('aria-busy', 'true')
    await expect(samples.first()).toHaveAccessibleName(icons ? 'Add' : 'Save')
    expect(await measure()).toEqual(before)
    await toggle.click()
    expect(await measure()).toEqual(before)
  }
  await page.locator('[data-row=md]').getByRole('button', { name: 'Settings' }).hover()
  await expect(page.getByRole('tooltip')).toHaveText('Settings')
})

test('Workspace UI Gallery form actions block repeat submission and preserve keyboard focus', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#button')
  const form = page.locator('article form')
  const button = (name: string) => form.getByRole('button', { name, exact: true })
  const select = button('Select images')
  const save = button('Save')
  await expect(select).toHaveAttribute('type', 'button')
  await select.click()
  await expect(select).toHaveAttribute('aria-pressed', 'true')
  await expect(select).toHaveCSS('outline-style', 'none')
  await expect(button('Unavailable')).toBeDisabled()
  await button('Unavailable').evaluate((el: HTMLButtonElement) => el.click())
  await expect(form.locator('output')).toContainText('· 0')
  await form.getByRole('checkbox').check()
  await save.focus()
  await page.keyboard.press('Enter')
  await expect(save).toBeFocused()
  await expect(save).toHaveCSS('outline-style', 'solid')
  await expect(save).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Space')
  await save.evaluate((el: HTMLButtonElement) => el.click())
  await expect(form.locator('output')).toContainText('· 1')
  await expect(form.locator('output')).toContainText('Simulated failure')
  await form.getByRole('checkbox').uncheck()
  await save.press('Space')
  await expect(form.locator('output')).toContainText('· 2')
  await expect(form.locator('output')).toContainText('Complete')
  await button('Reset').click()
  await expect(save).toBeFocused()
  await expect(form.locator('output')).toContainText('· 0')
  await button('Sort').click()
  await expect(button('Sort')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button('Sort')).toBeFocused()
  await expect(button('Sort')).toHaveAttribute('aria-expanded', 'false')
})

test('Workspace UI Gallery action colors follow nested surfaces, system and portals', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 960 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/workspace/lab/ui/#button')
  const surfaces = page.locator('section[data-surface]')
  const colors = ['rgb(38, 39, 43)', 'rgb(51, 53, 58)', 'rgb(57, 60, 66)']
  for (const [i, color] of colors.entries()) {
    const sample = surfaces.nth(i)
    const button = sample.getByRole('button', { name: 'Save', exact: true })
    await expect(button).toHaveCSS('background-color', color)
    await button.scrollIntoViewIfNeeded()
    const before = await button.boundingBox()
    await button.hover()
    await expect(button).toHaveCSS(
      'background-color',
      ['rgb(48, 50, 55)', 'rgb(59, 62, 68)', 'rgb(66, 70, 78)'][i],
    )
    await page.mouse.down()
    await expect(button).toHaveCSS(
      'background-color',
      ['rgb(55, 57, 63)', 'rgb(68, 71, 78)', 'rgb(75, 80, 89)'][i],
    )
    expect(await button.boundingBox()).toEqual(before)
    await page.mouse.up()
  }
  await page.mouse.move(0, 0)
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(surfaces.nth(1).locator('header')).toContainText('#F5F5F6')
  await expect(surfaces.nth(1).getByRole('button', { name: 'Save', exact: true })).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  )
  await page.goto('/workspace/lab/ui/?appearance=dark#motion')
  const trigger = page.getByRole('button', { name: 'Open dialog' })
  await trigger.click()
  const cancel = page.getByRole('dialog').getByRole('button', { name: 'Cancel' })
  await expect(cancel).toHaveCSS('background-color', colors[2])
  await cancel.click()
  await expect(trigger).toBeFocused()
  for (const key of ['button', 'icon-button', 'action-row', 'button-group', 'split-button']) {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/workspace/lab/ui/#' + key)
    await expect(page.locator('nav a[aria-current=page]')).toHaveAttribute('href', '#' + key)
    expect(await page.locator('article').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
})

test('Workspace UI Gallery joins actions without merging their focus or loading states', async ({ page }) => {
  await page.goto('/workspace/lab/ui/#button-group')
  const history = page.getByRole('group', { name: 'Edit history' })
  const undo = history.getByRole('button', { name: 'Undo' })
  const redo = history.getByRole('button', { name: 'Redo' })
  await expect(history.getByRole('button').first()).toBeDisabled()
  await expect(page.getByRole('group', { name: 'One action' }).locator('button')).toHaveCSS(
    'border-radius',
    '6px',
  )
  await page.evaluate(() => document.fonts.ready)
  await redo.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(undo).toBeFocused()
  await expect(undo).toHaveCSS('outline-style', 'solid')
  await expect(undo).toHaveCSS('z-index', '1')
  await expect(history).toHaveCSS('overflow', 'visible')
  await page.keyboard.press('Enter')
  await expect(page.locator('article output')).toContainText('Undo (1)')
  const before = await history.boundingBox()
  await page.getByLabel('Undo loading').check()
  await expect(undo).toHaveAttribute('aria-busy', 'true')
  await expect(undo).toBeDisabled()
  expect(await history.boundingBox()).toEqual(before)
  await undo.focus()
  await page.keyboard.press('Tab')
  await expect(redo).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.locator('article output')).toContainText('Redo (2)')
  await page.getByLabel('Disable group').check()
  await expect(history.locator('button:disabled')).toHaveCount(4)
  await page.getByLabel('Disable group').uncheck()
  await expect(redo).toBeEnabled()
  await expect(undo).toBeDisabled()
  for (const [i, row] of (await page.locator('[data-sample-size]').all()).entries()) {
    const height = 28 + i * 4
    const zoom = row.getByRole('group', { name: 'Image zoom' })
    await expect(zoom).toHaveCount(2)
    for (const group of await zoom.all()) {
      await expect(group).toHaveCSS('height', height + 'px')
      await expect(group).toHaveCSS('width', 2 * height + 'px')
      const [a, b] = await group.locator('button').all()
      await expect(a).toHaveCSS('border-top-right-radius', '0px')
      await expect(b).toHaveCSS('border-bottom-left-radius', '0px')
      await expect(b).toHaveCSS('border-top-right-radius', '6px')
      await expect(a).toHaveCSS('border-right-color', 'rgba(0, 0, 0, 0)')
    }
    await expect(zoom.first().locator('button').last()).toHaveCSS('border-left-color', 'rgb(213, 216, 221)')
    const line = await zoom
      .last()
      .locator('button')
      .last()
      .evaluate(el => {
        const css = getComputedStyle(el, '::before')
        return [css.width, css.height]
      })
    expect(line).toEqual(['1px', height - 12 + 'px'])
  }
})

test('Workspace UI Gallery split buttons keep submissions, popup focus and disabling independent', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/?appearance=dark#split-button')
  const form = page.locator('article form')
  const group = form.getByRole('group')
  const save = form.getByRole('button', { name: 'Save', exact: true })
  const trigger = form.getByRole('button', { name: 'More save options' })
  const menu = page.getByRole('menu')
  await expect(trigger).toHaveAttribute('type', 'button')
  await expect(save).toHaveAttribute('type', 'submit')
  await save.click()
  await expect(menu).toHaveCount(0)
  await expect(form).toContainText('Form submissions · 1')
  const before = await group.boundingBox()
  await trigger.click()
  await expect(menu).toHaveCSS('background-color', 'rgb(44, 46, 50)')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  expect(await group.boundingBox()).toEqual(before)
  const popup = (await menu.boundingBox())!
  expect(Math.abs(popup.x + popup.width - before!.x - before!.width)).toBeLessThan(1)
  await trigger.click()
  await expect(menu).toHaveCount(0)
  await trigger.press('ArrowDown')
  await expect(page.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('article output')).toContainText('Save a copy')
  await expect(trigger).toBeFocused()
  await expect(form).toContainText('Form submissions · 1')
  await save.click()
  await expect(form).toContainText('Form submissions · 2')
  await form.getByLabel('Disable main action').check()
  await expect(save).toBeDisabled()
  await trigger.click()
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await form.getByLabel('Disable main action').uncheck()
  for (const state of ['loading', 'disabled']) {
    await form.locator('select').selectOption(state)
    await trigger.press('ArrowDown')
    await expect(menu).toBeVisible()
    await expect(menu).toHaveCount(0)
    await expect(trigger).toBeDisabled()
    await expect(save).toBeDisabled()
    expect(await group.boundingBox()).toEqual(before)
    await expect(state === 'loading' ? save : group).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(form.getByLabel('Disable main action')).toBeFocused()
    await form.locator('input:checked').uncheck()
    await expect(trigger).toBeEnabled()
  }
  for (const [i, row] of (await page.locator('[data-sample-size]').all()).entries()) {
    const triggers = row.getByRole('button', { name: 'More save options' })
    await expect(triggers).toHaveCount(3)
    for (const b of await triggers.all()) {
      await expect(b).toHaveCSS('height', 28 + i * 4 + 'px')
      await expect(b).toHaveCSS('width', [26, 28, 32, 36][i] + 'px')
      await expect(b.locator('svg')).toHaveCSS('width', [12, 14, 14, 16][i] + 'px')
    }
  }
})

test('Workspace UI Gallery group surfaces and action rows stay local and usable by touch', async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    locale: 'en-US',
  })
  try {
    const calls: string[] = []
    page.on('request', request => {
      if (request.method() !== 'GET' || /^\/(api|v1)\//.test(new URL(request.url()).pathname))
        calls.push(request.method())
    })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/workspace/lab/ui/#button-group')
    const panels = page.locator('article section')
    await expect(panels).toHaveCount(3)
    for (const [i, panel] of (await panels.all()).entries()) {
      const group = panel.locator('[data-joined=secondary]').first()
      await expect(group.locator('button').first()).toHaveCSS(
        'background-color',
        ['rgb(38, 39, 43)', 'rgb(51, 53, 58)', 'rgb(57, 60, 66)'][i],
      )
    }
    const zoom = panels.first().getByRole('group', { name: 'Image zoom' }).first()
    await expect(zoom).toHaveCSS('width', '80px')
    await zoom.scrollIntoViewIfNeeded()
    const box = (await zoom.boundingBox())!
    const output = page.locator('article output')
    await page.touchscreen.tap(box.x + 39, box.y + 20)
    await expect(output).toContainText('Zoom out (1)')
    await page.touchscreen.tap(box.x + 41, box.y + 20)
    await expect(output).toContainText('Zoom in (2)')
    await page.goto('/workspace/lab/ui/#action-row')
    const row = page.locator('article').getByRole('group', { name: 'Image zoom' }).first().locator('..')
    await expect(row).toHaveCSS('gap', '6px')
    await expect(row).toHaveCSS('flex-wrap', 'wrap')
    await expect(row).toHaveCSS('align-items', 'center')
    await page.goto('/workspace/lab/ui/#button-group')
    const current = page.getByRole('group', { name: 'Image commands' })
    const prev = current.getByRole('button', { name: 'Previous', exact: true })
    const next = current.getByRole('button', { name: 'Next', exact: true })
    await expect(prev).toBeDisabled()
    await next.tap()
    await next.tap()
    await expect(next).toBeDisabled()
    await expect(prev).toBeEnabled()
    await page.goto('/workspace/lab/ui/#split-button')
    await expect(panels).toHaveCount(3)
    await page
      .locator('section[data-surface=elevated]')
      .getByRole('button', { name: 'More download options' })
      .tap()
    await page.getByRole('menuitem', { name: 'Download preview' }).tap()
    await expect(output.first()).toContainText('Download preview')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    expect(calls).toEqual([])
  } finally {
    await page.close()
  }
})

test('Workspace UI Gallery scopes six surfaces and resets nested and portalled actions', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/workspace/lab/ui/#surface')
  const bands = page.locator('article section[data-surface]')
  await expect(bands).toHaveCount(6)
  for (const [i, band] of (await bands.all()).entries()) {
    const backgrounds = ['32, 33, 36', '28, 29, 32', '38, 39, 43', '36, 37, 41', '44, 46, 50', '36, 37, 40']
    await expect(band).toHaveCSS('background-color', 'rgb(' + backgrounds[i] + ')')
    await expect(band.locator('hr')).toHaveCSS('border-left-width', '1px')
  }
  const nested = page.locator('article div[data-surface="elevated"]')
  const save = nested.getByRole('button', { name: 'Actual size' })
  const zoom = nested.getByRole('button', { name: 'Zoom in' })
  await expect(save).toHaveCSS('background-color', 'rgb(57, 60, 66)')
  await expect(zoom).toHaveCSS('background-color', 'rgb(51, 53, 58)')
  await zoom.click()
  await expect(nested.locator('output')).toHaveText('125%')
  await nested.getByRole('button', { name: 'More sizes' }).click()
  const menu = page.getByRole('menu')
  await expect(menu).toHaveCSS('background-color', 'rgb(44, 46, 50)')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(menu).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await menu.getByText('50%', { exact: true }).click()
  await expect(nested.locator('output')).toHaveText('50%')
  await expect(bands.last()).toHaveCSS('background-color', 'rgb(248, 248, 249)')
  await expect(zoom).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(save).toHaveCSS('background-color', 'rgb(245, 245, 246)')
  await page.getByRole('button', { name: 'Select all' }).click()
  await expect(bands.locator('[aria-pressed="true"]')).toHaveCount(6)
  await page.getByRole('button', { name: 'Clear selection' }).click()
  await expect(bands.locator('[aria-pressed="true"]')).toHaveCount(0)
})

test('Workspace UI Gallery compares identical cards without clipping content or changing action geometry', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/workspace/lab/ui/?appearance=light#card')
  const comparison = page
    .locator('article section')
    .filter({ has: page.getByRole('heading', { name: 'Coasts and islands' }) })
  await expect(comparison).toHaveCount(3)
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(Array.from(document.images, image => image.decode()))
  })
  const geometry = []
  for (const [i, region] of (await comparison.all()).entries()) {
    const card = region.locator('div[data-surface]')
    await expect(card).toHaveCSS('box-shadow', 'none')
    await expect(card).toHaveCSS('border-top-width', '0px')
    await expect(card).toHaveAttribute('data-variant', ['subtle', 'surface', 'outline'][i])
    await expect(card).toHaveCSS('outline-style', i === 2 ? 'solid' : 'none')
    if (i === 2) await expect(card).toHaveCSS('outline-color', 'rgb(237, 238, 240)')
    if (i === 2) await expect(card).toHaveCSS('outline-width', '1px')
    await expect(card).toHaveCSS('overflow', 'visible')
    const color = ['rgb(248, 248, 249)', 'rgb(245, 245, 246)', 'rgb(255, 255, 255)'][i]
    await expect(card).toHaveCSS('background-color', color)
    await card.getByRole('button', { name: 'Manage' }).hover()
    await expect(card).toHaveCSS('background-color', color)
    geometry.push(
      await card.evaluate(el => {
        const { width, height, top } = el.getBoundingClientRect()
        return {
          width,
          height,
          top,
          text: el.textContent,
          images: Array.from(el.querySelectorAll('img'), img => img.src),
        }
      }),
    )
  }
  // A fractional grid track can differ by one layout unit (1/64 CSS px).
  for (const sample of geometry.slice(1)) {
    expect(sample.top).toEqual(geometry[0].top)
    expect(Math.abs(sample.width - geometry[0].width)).toBeLessThanOrEqual(1 / 64)
    expect(Math.abs(sample.height - geometry[0].height)).toBeLessThanOrEqual(1 / 64)
    expect(sample.text).toBe(geometry[0].text)
    expect(sample.images).toEqual(geometry[0].images)
  }
  const sizes = page
    .locator('article section')
    .filter({ has: page.getByRole('heading', { name: 'Landscapes' }) })
  await expect(sizes).toHaveCount(3)
  for (const [i, region] of (await sizes.all()).entries()) {
    const card = region.locator('div[data-surface]')
    await expect(card).toHaveCSS('padding', [8, 12, 16][i] + 'px')
    await expect(card).toHaveCSS('border-radius', [6, 8, 12][i] + 'px')
  }
  await expect(page.locator('article [data-padding=none] > img')).toHaveCount(2)
  await expect(page.locator('article [data-padding=none]').last()).toHaveCSS('padding', '0px')
  await expect(page.locator('article button button, article a button, article button a')).toHaveCount(0)
  await page.getByRole('button', { name: 'View', exact: true }).first().click()
  await expect(page.getByRole('heading', { name: /Travel photography .*Hokkaido/ })).toHaveCount(3)
  for (const width of [960, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.locator('article').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
})

test('Workspace UI Gallery card commands, folder navigation and persistent selection work independently', async ({
  page,
}) => {
  const calls: string[] = []
  page.on('request', req => {
    if (req.method() !== 'GET' || new URL(req.url()).pathname.startsWith('/api/')) calls.push(req.method())
  })
  await page.goto('/workspace/lab/ui/?appearance=dark#card')
  const folder = page.getByRole('button', { name: /^Nature and travel photography/ })
  const more = page.getByRole('button', { name: /^More actions for Nature/ })
  const file = page.getByRole('button', { name: /Select image.*Summit/ })
  await folder.focus()
  await page.keyboard.press('Tab')
  await expect(more).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toHaveAttribute('data-surface', 'elevated')
  await expect(folder).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(folder).toBeFocused()
  await expect(folder).toHaveCSS('outline-width', '2px')
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: 'Folder contents' }).locator('img')).toHaveCount(3)
  await more.click()
  await page.getByRole('menuitem', { name: 'Show properties' }).click()
  await expect(folder).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('article output')).toContainText('Show properties')
  await folder.click()
  await expect(folder).toHaveAttribute('aria-expanded', 'false')
  await file.hover()
  await expect(file).toHaveCSS('background-color', 'rgb(48, 50, 55)')
  await file.press('Enter')
  await expect(file).toHaveAttribute('aria-pressed', 'true')
  await expect(file).toContainText('Selected')
  await more.hover()
  await expect(file).toHaveCSS('background-color', 'rgb(56, 59, 65)')
  await file.press('Space')
  await expect(file).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(
    page.locator('div[data-surface]').filter({ has: page.getByRole('heading', { name: 'Image info' }) }),
  ).toContainText('fjord.webp')
  expect(calls).toEqual([])
})

test('Workspace UI Gallery TextField sizes align with actions without moving the text on focus', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#text-field')
  await expect(page.locator('article h1')).toHaveText('TextField')
  await page.evaluate(() => document.fonts.ready)
  const ids = await page.locator('article input').evaluateAll(nodes => nodes.map(n => n.id))
  expect(ids.every(Boolean)).toBe(true)
  expect(new Set(ids).size).toBe(ids.length)
  for (const [size, height, font, padding, icon] of [
    ['sm', 28, 13, 8, 14],
    ['md', 32, 13, 10, 16],
    ['lg', 36, 14, 12, 16],
    ['xl', 40, 14, 14, 18],
  ] as const) {
    for (const variant of ['filled', 'outline']) {
      const name = variant + ' ' + size
      const input = page.getByRole('textbox', { name, exact: true })
      await expect(input).toHaveAccessibleName(name)
      const control = input.locator('..')
      await expect(control).toHaveCSS('height', height + 'px')
      await expect(control).toHaveCSS('padding-left', padding + 'px')
      await expect(input).toHaveCSS('font-weight', '400')
      await expect(input).toHaveCSS('font-size', font + 'px')
      await expect(control.locator('svg')).toHaveCSS('width', icon + 'px')
      await control.scrollIntoViewIfNeeded()
      const before = await input.boundingBox()
      const row = await control.boundingBox()
      const button = await control.locator('../../..').getByRole('button').boundingBox()
      expect([button?.height, button?.y]).toEqual([height, row?.y])
      await input.focus()
      expect(await control.boundingBox()).toEqual(row)
      expect(await input.boundingBox()).toEqual(before)
    }
  }
  for (const width of [960, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.locator('article').evaluate(n => n.scrollWidth <= n.clientWidth)).toBe(true)
  }
})

test('Workspace UI Gallery keeps input focus consistent across surfaces and portals', async ({ page }) => {
  for (const dark of [true, false]) {
    await page.goto('/workspace/lab/ui/?appearance=' + (dark ? 'dark' : 'light') + '#text-field')
    const first = page.getByLabel('Folder name', { exact: true }).first()
    const rest = dark ? 'rgb(38, 39, 43)' : 'rgb(245, 245, 246)'
    await expect(first.locator('..')).toHaveCSS('background-color', rest)
    await page.locator('article label').first().click()
    await expect(first).toBeFocused()
    await expect(first.locator('..')).toHaveCSS(
      'background-color',
      dark ? 'rgb(48, 50, 55)' : 'rgb(239, 240, 242)',
    )
    await expect(first.locator('..')).toHaveCSS(
      'border-top-color',
      dark ? 'rgb(102, 108, 118)' : 'rgb(166, 172, 181)',
    )
    await first.fill('Winter · 冬季')
    await page.keyboard.press('Tab')
    const outline = page.getByLabel('Image name', { exact: true })
    await expect(outline).toBeFocused()
    await expect(outline.locator('..')).toHaveCSS(
      'border-top-color',
      dark ? 'rgb(133, 139, 149)' : 'rgb(119, 125, 135)',
    )
    await expect(first.locator('..')).toHaveCSS('background-color', rest)
    await page.keyboard.press('Shift+Tab')
    await expect(first).toBeFocused()
    for (const [variant, fill] of [
      ['subtle', 'rgb(48, 49, 54)'],
      ['surface', 'rgb(51, 53, 58)'],
      ['outline', rest],
    ]) {
      const card = page.locator('article [data-surface][data-variant="' + variant + '"]')
      await expect(card.locator('[data-variant=filled]')).toHaveCSS(
        'background-color',
        dark || variant === 'outline' ? fill : 'rgb(255, 255, 255)',
      )
    }
    await page.getByRole('button', { name: 'Open overlay' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('textbox')).toBeFocused()
    await dialog.getByRole('button').focus()
    await expect(dialog.locator('[data-variant=filled]')).toHaveCSS(
      'background-color',
      dark ? 'rgb(36, 37, 41)' : rest,
    )
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
})

test('Workspace UI Gallery fields preserve native editing, errors, reset and IME boundaries', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#text-field')
  const form = page.locator('article form')
  const name = form.locator('input[name=folder]')
  const author = form.getByLabel('Author')
  const save = form.getByRole('button', { name: 'Save' })
  await expect(name).toHaveJSProperty('required', true)
  await save.click()
  await expect(name).toBeFocused()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(name).toHaveAccessibleDescription(/Local validation.*48 characters.*Enter a folder name/)
  await name.fill('x'.repeat(55))
  await expect(name).toHaveValue('x'.repeat(48))
  await expect(name).not.toHaveAttribute('aria-invalid', 'true')
  await expect(name).toHaveAccessibleDescription(/Local validation.*48 characters.*example\.$/)
  await name.fill('Winter')
  await name.dispatchEvent('compositionstart')
  await name.press('Enter')
  await expect(save).not.toHaveAttribute('aria-busy', 'true')
  await expect(name).toBeFocused()
  await name.dispatchEvent('compositionend')
  await name.press('Enter')
  await expect(name).toHaveAccessibleDescription(/already in use/)
  await expect(name).toHaveValue('Winter')
  await form.getByRole('button', { name: 'Clear name' }).click()
  await expect(name).toBeFocused()
  await expect(name).toHaveValue('')
  await author.fill('Grey')
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await name.fill('春')
  await save.click()
  await expect(form.locator('output')).toHaveText('Local validation passed')
  expect(await form.evaluate(f => Object.fromEntries(new FormData(f as HTMLFormElement)))).toEqual({
    folder: '春',
    author: 'Grey',
    resource: 'IMG-0428',
  })
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(name).toHaveValue('')
  await expect(author).toHaveValue('Faolan Grey')
})

test('Workspace UI Gallery read-only, disabled and auxiliary focus stay distinct', async ({ page }) => {
  await page.goto('/workspace/lab/ui/?appearance=dark#text-field')
  const address = page.getByLabel('Read-only URL')
  const trigger = page.getByRole('button', { name: 'Copy URL' })
  await address.focus()
  await address.selectText()
  await page.keyboard.type('abcd')
  await expect(address).toHaveValue('https://example.org/photos/hokkaido')
  await expect(address.locator('..')).toHaveCSS('border-top-color', 'rgb(133, 139, 149)')
  await page.keyboard.press('Tab')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveCSS('outline-style', 'solid')
  await expect(address.locator('..')).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
  await expect(page.getByRole('button', { name: 'Clear file name' })).toBeDisabled()
  await page.keyboard.press('Tab')
  const error = page.locator('article input[aria-invalid=true]').first()
  await expect(error).toBeFocused()
  await expect(error).toHaveAccessibleDescription('This folder name is already in use.')
  await expect(error).toHaveCSS('color', 'rgb(214, 215, 218)')
  await expect(error.locator('..')).toHaveCSS('background-color', 'rgb(75, 48, 52)')
  const outline = page.locator('article [data-variant=outline] input[aria-invalid=true]')
  await outline.focus()
  await expect(outline.locator('..')).toHaveCSS('border-top-color', 'rgb(242, 160, 165)')
  await expect(error.locator('..')).toHaveCSS('background-color', 'rgb(64, 42, 45)')
  await error.focus()
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await expect(error.locator('..')).toHaveCSS('outline-width', '2px')
})

test('Workspace UI Gallery SearchField keeps the shortcut local and Escape inside the right layer', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/?appearance=dark#search-field')
  const field = page.getByLabel('Instant filter')
  const key = page.locator('article kbd').first()
  await expect(key).toBeVisible()
  await page.keyboard.press('Control+/')
  await expect(field).not.toBeFocused()
  await page.keyboard.press('/')
  await expect(field).toBeFocused()
  await expect(key).toBeHidden()
  await expect(field).toHaveValue('')
  await expect(field.locator('..')).toHaveCSS('border-top-color', 'rgb(102, 108, 118)')
  await field.fill(' Coast ')
  await expect(field).toHaveValue(' Coast ')
  await field.press('Tab')
  const clear = page.getByRole('button', { name: 'Clear filter' })
  await expect(clear).toBeFocused()
  await clear.press('Space')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('')
  await expect(clear).toHaveCount(0)
  for (const name of ['Read-only', 'Disabled']) {
    const control = page.getByLabel(name, { exact: true })
    await expect(control.locator('../..').getByRole('button')).toHaveCount(0)
  }
  const form = page.getByRole('search')
  const submit = form.getByRole('searchbox')
  await submit.press('/')
  await expect(submit).toHaveValue('/')
  await submit.fill('Coasts')
  await submit.press('Enter')
  await expect(form.locator('output')).toContainText('1 matching')
  await submit.press('Escape')
  await expect(submit).toHaveValue('Coasts')
  await submit.press('Escape')
  await expect(submit).toHaveValue('')
  const trigger = page.getByRole('button', { name: 'Search in overlay' })
  await trigger.click()
  const dialog = page.getByRole('dialog')
  const nested = dialog.getByRole('searchbox')
  await expect(nested).toBeFocused()
  await nested.fill('sea')
  await nested.press('Escape')
  await expect(nested).toHaveValue('')
  await expect(nested).toBeFocused()
  await nested.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await page.locator('nav a[href="#textarea"]').click()
  await page.getByLabel('Auto', { exact: true }).press('/')
  await expect(page.getByLabel('Auto', { exact: true })).toHaveValue('/')
})

test('Workspace UI Gallery SearchField waits for composition, including blur and Enter', async ({ page }) => {
  await page.goto('/workspace/lab/ui/#search-field')
  const input = page.getByLabel('Instant filter')
  const live = page.locator('article output').first()
  await input.focus()
  await input.dispatchEvent('compositionstart')
  await input.fill('海')
  await input.press('Escape')
  await expect(input).toHaveValue('海')
  await expect(live).toContainText('Landscapes')
  await input.dispatchEvent('compositionend')
  await expect(live).not.toContainText('Landscapes')
  await expect(live).toContainText('Coasts')
  await input.dispatchEvent('compositionstart')
  await input.fill('北海道')
  await input.blur()
  await expect(live).not.toContainText('Coasts')
  const form = page.getByRole('search')
  const query = form.getByRole('searchbox')
  await query.focus()
  await query.dispatchEvent('compositionstart')
  await query.fill('海岸')
  await query.press('Enter')
  await expect(form.locator('output')).toContainText('on submit')
  await query.dispatchEvent('compositionend')
  await query.press('Enter')
  await expect(form.locator('output')).toContainText('1 matching')
})

test('Workspace UI Gallery search delays the spinner, clears during work and drops stale responses', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.goto('/workspace/lab/ui/#search-field')
  const query = page.getByLabel('Search resources')
  const spinner = query.locator('..').locator('svg[class*="spinner"]')
  const result = page.locator('article output').nth(2)
  await page.getByRole('button', { name: /Slow/ }).click()
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
  await query.fill('first')
  const rect = await query.boundingBox()
  await page.clock.runFor(249)
  await expect(query).not.toHaveAttribute('aria-busy', 'true')
  await page.clock.runFor(1)
  await expect(query).toHaveAttribute('aria-busy', 'true')
  await page.clock.runFor(149)
  await expect(spinner).toHaveCount(0)
  await page.clock.runFor(1)
  await expect(spinner).toHaveCount(1)
  expect(await query.boundingBox()).toEqual(rect)
  await query.fill('Coasts')
  await page.getByRole('button', { name: /Fast/ }).click()
  await page.clock.runFor(300)
  await expect(query).toHaveAttribute('aria-busy', 'true')
  await expect(spinner).toHaveCount(0)
  await page.clock.runFor(3300)
  await expect(result).toContainText('1 matching')
  await expect(spinner).toHaveCount(0)
  await page.getByRole('button', { name: /Normal/ }).click()
  await page.clock.runFor(250)
  await expect(query).toHaveAttribute('aria-busy', 'true')
  await page.clock.runFor(150)
  await expect(spinner).toHaveCount(1)
  await page.getByRole('button', { name: 'Clear query' }).click()
  await expect(query).toBeFocused()
  await expect(spinner).toHaveCount(0)
  await page.clock.runFor(1200)
  await expect(result).toContainText('4 matching')
})

test('Workspace UI Gallery search sizes match buttons and inherit the approved edge', async ({ page }) => {
  await page.goto('/workspace/lab/ui/?appearance=light#search-field')
  await expect(page.locator('article h1')).toHaveText('SearchField')
  await page.evaluate(() => document.fonts.ready)
  for (const [size, height, icon] of [
    ['sm', 28, 14],
    ['md', 32, 16],
    ['lg', 36, 16],
    ['xl', 40, 18],
  ] as const) {
    for (const variant of ['filled', 'outline']) {
      const input = page.getByRole('searchbox', { name: variant + ' ' + size, exact: true })
      const control = input.locator('..')
      await expect(control).toHaveCSS('height', height + 'px')
      await expect(input).toHaveCSS('font-weight', '400')
      await expect(control.locator('svg')).toHaveCSS('width', icon + 'px')
      await input.scrollIntoViewIfNeeded()
      const before = await control.boundingBox()
      const button = await control.locator('../../..').getByRole('button').boundingBox()
      expect([button?.height, button?.y]).toEqual([height, before?.y])
      await input.fill('风景')
      expect(await control.boundingBox()).toEqual(before)
      await expect(control).toHaveCSS(
        'border-top-color',
        variant === 'filled' ? 'rgb(166, 172, 181)' : 'rgb(119, 125, 135)',
      )
      await input.press('Escape')
      await expect(input).toHaveValue('')
    }
  }
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  const first = page.getByLabel('Instant filter')
  await first.focus()
  await expect(first.locator('..')).toHaveCSS('outline-width', '2px')
})

test('Workspace UI Gallery Textarea keeps manual sizing and caps automatic wrapping', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/workspace/lab/ui/?appearance=light#textarea')
  const manual = page.getByLabel('Manual · Vertical')
  const auto = page.getByLabel('Auto', { exact: true })
  const fixed = page.getByLabel('Fixed · None')
  await expect(manual).toHaveCSS('height', '98px')
  await expect(fixed).toHaveCSS('resize', 'none')
  await page.evaluate(() => document.fonts.ready)
  const box = (await manual.boundingBox())!
  await page.mouse.move(box.x + box.width - 4, box.y + box.height - 4)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width + 20, box.y + box.height + 54, { steps: 8 })
  await page.mouse.up()
  const resized = (await manual.boundingBox())!
  expect(resized.width).toBe(box.width)
  expect(resized.height).toBeGreaterThan(box.height)
  const long = 'A long line of text\n'.repeat(12)
  await manual.fill(long)
  await expect(manual).toHaveCSS('height', resized.height + 'px')
  await fixed.fill(long)
  await expect(fixed).toHaveCSS('height', '98px')
  expect(await fixed.evaluate(n => n.scrollHeight > n.clientHeight)).toBe(true)
  await expect(auto).toHaveCSS('height', '58px')
  await page.getByRole('button', { name: 'Use long text' }).click()
  await expect(auto).toHaveCSS('height', '178px')
  await expect(auto).toHaveCSS('overflow-y', 'auto')
  await auto.fill('中文\na\nb')
  await expect(auto).toHaveCSS('height', '78px')
  await auto.fill('风'.repeat(90))
  await auto.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(3, 6))
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(async () => (await auto.boundingBox())!.height).toBeGreaterThan(58)
  expect(await auto.evaluate((t: HTMLTextAreaElement) => [t.selectionStart, t.selectionEnd])).toEqual([3, 6])
  await auto.fill('')
  await expect(auto).toHaveCSS('height', '58px')
  await expect(auto).toHaveCSS('overflow-y', 'hidden')
  expect(errors).toEqual([])
})

test('Workspace UI Gallery Textarea counts UTF-16 units, keeps excess text and resets native forms', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/?appearance=dark#textarea')
  const near = page.getByLabel('Near limit')
  const at = page.getByLabel('At limit')
  const over = page.getByLabel('Over limit')
  await expect(near).toHaveAccessibleDescription('19 / 20')
  await expect(at).not.toHaveAttribute('aria-invalid', 'true')
  await at.press('End')
  await at.press('Z')
  await expect(at).toHaveValue('2026 冬季旅行')
  await expect(over).toHaveValue('Winter landscape · Hokkaido')
  await expect(over).toHaveAccessibleDescription(/27 \/ 20.*Original text.*Shorten/)
  await expect(over).toHaveAttribute('aria-invalid', 'true')
  await over.fill('花🌊\ne\u0301')
  await expect(over).toHaveAccessibleDescription(/6 \/ 20.*Original text/)
  await expect(over).not.toHaveAttribute('aria-invalid', 'true')
  const form = page.locator('article form')
  const text = form.getByLabel('Image description')
  const initial = await text.inputValue()
  await text.fill('abc\n'.repeat(16))
  await expect(text).toHaveCSS('height', '178px')
  await expect(text).toHaveAccessibleDescription(/64 \/ 500/)
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(text).toHaveValue(initial)
  await expect(text).toHaveCSS('height', '58px')
  await expect(text).toHaveAccessibleDescription(new RegExp(initial.length + ' / 500'))
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await text.focus()
  await expect(text).toHaveCSS('outline-width', '2px')
})

test('Workspace UI Gallery Checkbox toggles partial selection once and keeps read-only items intact', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/?appearance=light#checkbox')
  const all = page.getByRole('checkbox', { name: 'Select all' })
  const count = page.locator('article output')
  await expect(all).toHaveAttribute('aria-checked', 'mixed')
  await expect(all.locator('+ input')).toHaveJSProperty('indeterminate', true)
  await all.getByText('Select all').click()
  await expect(count).toHaveText('5 / 5')
  await expect(all).toBeChecked()
  await all.press('Space')
  await expect(count).toHaveText('0 / 5')
  await expect(all.locator('+ input')).toHaveJSProperty('indeterminate', false)
  await page.keyboard.press('Tab')
  const item = page.getByRole('checkbox', { name: 'Landscapes' })
  await expect(item).toBeFocused()
  await item.press('Space')
  await expect(count).toHaveText('1 / 5')
  await page.keyboard.press('Shift+Tab')
  await expect(all).toBeFocused()
  await expect(all).toHaveAttribute('aria-checked', 'mixed')
  await expect(all.locator('> span').first()).toHaveCSS('outline-width', '2px')
  const locked = page.getByRole('checkbox', { name: /Show capture/ })
  await locked.click()
  await locked.press('Space')
  await expect(locked).toBeChecked()
  await expect(locked).toHaveAttribute('aria-readonly', 'true')
  await expect(page.getByRole('checkbox', { name: 'Keep originals' })).toHaveAccessibleDescription(
    /full source file/,
  )
  const required = page.getByRole('checkbox', { name: 'Accept the terms' })
  await expect(required).toHaveAccessibleDescription('Accept the terms to continue.')
  await expect(required).toHaveAttribute('aria-invalid', 'true')
  await required.press('Space')
  await expect(required).not.toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('checkbox', { name: 'Select image' })).toBeVisible()
})

test('Workspace UI Gallery choices keep Compact geometry, surface edges and forced-color focus', async ({
  page,
}) => {
  for (const theme of ['dark', 'light']) {
    await page.goto('/workspace/lab/ui/?appearance=' + theme + '#checkbox')
    for (const [size, side, mark, height, gap] of [
      ['sm', 14, 10, 28, 6],
      ['md', 16, 12, 32, 8],
    ] as const) {
      const choice = page.locator('article [role="checkbox"][data-size="' + size + '"]').first()
      const box = choice.locator('> span').first()
      await expect(choice).toHaveCSS('height', height + 'px')
      await expect(choice).toHaveCSS('column-gap', gap + 'px')
      await expect(box).toHaveCSS(
        'border-color',
        theme === 'dark' ? 'rgb(119, 125, 135)' : 'rgb(133, 138, 147)',
      )
      await expect(box).toHaveCSS('width', side + 'px')
      await choice.click()
      await expect(choice).toBeChecked()
      await expect(box).toHaveCSS('height', side + 'px')
      await expect(box.locator('svg')).toHaveCSS('width', mark + 'px')
    }
  }
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  const all = page.getByRole('checkbox', { name: 'Select all' })
  await all.press('Tab')
  await page.keyboard.press('Shift+Tab')
  const indicator = all.locator('> span').first()
  await expect(indicator).toHaveCSS('forced-color-adjust', 'none')
  await expect(indicator).toHaveCSS('outline-style', 'solid')
  await expect(indicator).toHaveCSS('transition-duration', /^0s/)
})

test('Workspace UI Gallery Radio centers its ring and keeps one keyboard entry per enabled group', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/?appearance=dark#radio')
  const groups = page.getByRole('radiogroup')
  const sort = groups.nth(0).getByRole('radio')
  await sort.first().press('ArrowDown')
  await expect(sort.nth(1)).toBeChecked()
  await expect(sort.first()).not.toBeChecked()
  await page.keyboard.press('ArrowUp')
  await expect(sort.first()).toBeChecked()
  await page.keyboard.press('Tab')
  await expect(groups.nth(1).getByRole('radio').first()).toBeFocused()
  for (const [i, width] of [
    [0, 16],
    [1, 14],
    [2, 16],
  ]) {
    const box = groups.nth(i).locator('[role=radio][data-checked] > span').first()
    await expect(box).toHaveCSS('width', width + 'px')
    await expect(box.locator('circle').first()).toHaveCSS('stroke-width', '2px')
    const outer = (await box.boundingBox())!
    const dot = (await box.locator('circle').last().boundingBox())!
    expect(dot.width).toBeCloseTo(6)
    expect(dot.height).toBeCloseTo(6)
    expect(dot.x + 3).toBeCloseTo(outer.x + width / 2)
    expect(dot.y + 3).toBeCloseTo(outer.y + width / 2)
  }
  await page.keyboard.press('Tab')
  const locked = page.getByRole('radiogroup', { name: /Orientation/ })
  await expect(locked.getByRole('radio').first()).toBeFocused()
  await locked.getByText('Portrait').click()
  await page.keyboard.press('Space')
  await expect(locked.getByRole('radio', { name: 'Landscape' })).toBeChecked()
  const quality = page.getByRole('radiogroup', { name: 'Preview quality' })
  await expect(quality).toHaveAccessibleDescription('Choose a preview quality.')
  await expect(quality).toHaveAttribute('aria-invalid', 'true')
  const required = quality.locator('input').first()
  await expect.poll(() => required.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true)
  await quality.getByRole('radio').first().press('Space')
  await expect.poll(() => required.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(false)
  await expect(quality).not.toHaveAttribute('aria-invalid', 'true')
})

test('Workspace UI Gallery choices submit and reset native form values and skip disabled radios', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#radio')
  const form = page.locator('article form')
  const radios = form.getByRole('radio')
  const values = () => form.evaluate((form: HTMLFormElement) => Object.fromEntries(new FormData(form)))
  await expect(radios.first()).toBeChecked()
  expect(await values()).toEqual({ order: 'date', preview: 'preview' })
  await radios.first().press('ArrowRight')
  await expect(radios.last()).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(radios.first()).toBeChecked()
  await radios.last().getByText('Name').click()
  await page.keyboard.press('Tab')
  await expect(form.getByRole('checkbox')).toBeFocused()
  await page.keyboard.press('Space')
  expect(await values()).toEqual({ order: 'name' })
  await form.getByRole('button', { name: 'Apply example' }).click()
  await expect(form.locator('output')).toHaveText('Name · Hide previews')
  await form.evaluate(el => el.addEventListener('reset', e => e.preventDefault(), { once: true }))
  await form.getByRole('button', { name: 'Reset' }).click()
  await expect(radios.last()).toBeChecked()
  await form.getByRole('button', { name: 'Reset' }).click()
  await expect(radios.first()).toBeChecked()
  await expect(radios.first()).toHaveAttribute('tabindex', '0')
  await expect(form.getByRole('checkbox')).toBeChecked()
  expect(await values()).toEqual({ order: 'date', preview: 'preview' })
})

test('Workspace UI Gallery choices keep actual touch targets separate on a narrow screen', async ({
  browser,
}) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } })
  try {
    const page = await context.newPage()
    for (const key of ['checkbox', 'radio', 'switch', 'segmented-control']) {
      await page.goto('/workspace/lab/ui/#' + key)
      const choices = page.locator('article :is([role=checkbox], [role=radio], [role=switch])')
      await choices.first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      expect(
        await choices.evaluateAll(nodes => {
          const boxes = nodes.map(node => node.getBoundingClientRect())
          return boxes.every(
            (a, i) =>
              a.width >= 40 &&
              a.height >= 40 &&
              a.x >= 0 &&
              a.right <= innerWidth &&
              boxes.every(
                (b, j) =>
                  i === j || a.bottom <= b.top || a.top >= b.bottom || a.left >= b.right || a.right <= b.left,
              ),
          )
        }),
      ).toBe(true)
      const target = choices.nth(key === 'checkbox' || key === 'segmented-control' ? 0 : 1)
      await target.tap({ position: { x: 1, y: 2 } })
      await expect(target).toBeChecked()
    }
  } finally {
    await context.close()
  }
})

test('Workspace UI Gallery Switch uses brand on every surface and preserves keyboard and reset behavior', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/?appearance=light#switch')
  const item = page.getByRole('switch', { name: 'Rotate wallpapers' })
  await expect(item).toHaveAccessibleName('Rotate wallpapers')
  await expect(item).toHaveAccessibleDescription(/regular interval/)
  await expect(page.locator('article section')).toHaveCount(1)
  const track = item.locator('> span').first()
  await expect(track).toHaveCSS('background-color', 'rgb(166, 78, 29)')
  await item.getByText('Rotate wallpapers').click()
  await expect(item).not.toBeChecked()
  await expect(track).toHaveCSS('background-color', 'rgb(133, 138, 147)')
  await item.press('Space')
  await expect(item).toBeChecked()
  await expect(track).toHaveCSS('outline-width', '2px')
  await item.press('Space')
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(item).toBeChecked()
  const locked = page.getByRole('switch', { name: 'Show author' })
  await locked.click()
  await locked.press('Space')
  await expect(locked).toBeChecked()
  await expect(locked).toHaveAttribute('aria-readonly', 'true')
  await expect(page.getByRole('switch', { name: 'Show date' })).toBeDisabled()
  await page.goto('/workspace/lab/ui/?appearance=dark#switch')
  await expect(track).toHaveCSS('background-color', 'rgb(232, 163, 111)')
  const previews = page.getByRole('switch', { name: 'Previews', exact: true })
  await expect(previews).toHaveCount(5)
  for (const preview of await previews.all()) {
    await expect(preview.locator('> span').first()).toHaveCSS('background-color', 'rgb(232, 163, 111)')
  }
  await previews.first().press('Space')
  await expect(previews.first()).not.toBeChecked()
  await expect(previews.last()).toBeChecked()
})

test('Workspace UI Gallery Switch has symmetric insets and immediate reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/workspace/lab/ui/#switch')
  for (const [size, w, h, d] of [
    ['sm', 28, 16, 12],
    ['md', 32, 18, 14],
  ] as const) {
    const input = page.getByRole('switch', { name: size + ' offline cache', exact: true })
    const track = input.locator('> span').first()
    const thumb = track.locator('span')
    await expect(thumb).toHaveCSS('transition-duration', /^0s/)
    for (const on of [false, true, false, true]) {
      await expect(input).toHaveAttribute('aria-checked', String(on))
      const box = (await track.boundingBox())!,
        circle = (await thumb.boundingBox())!
      expect([box.width, box.height, circle.width, circle.height]).toEqual([w, h, d, d])
      expect(circle.y - box.y).toBeCloseTo(2)
      expect(circle.x - box.x).toBeCloseTo(on ? 2 + d : 2)
      await thumb.click()
    }
  }
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(page.locator('[role=switch] > span').first()).toHaveCSS('forced-color-adjust', 'none')
})

test('Workspace UI Gallery segmented controls align the indicator, labels and adjacent fields', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/?appearance=dark#segmented-control')
  const samples = page.locator('article [data-layout]')
  await samples.first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  const widths = () => samples.evaluateAll(els => els.slice(0, 3).map(e => e.getBoundingClientRect().width))
  const initial = await widths()
  for (const [i, h] of [28, 32, 36].entries()) {
    const track = samples.nth(i)
    await expect(track.locator('> span').first()).toHaveCSS('box-shadow', 'none')
    await expect(track).toHaveCSS('height', h + 'px')
    await expect(track.locator('> span').first()).toHaveCSS('height', h - 4 + 'px')
    const row = track.locator('..')
    await expect(row.locator('button')).toHaveCSS('height', h + 'px')
    await expect(row.locator('[data-variant="filled"]')).toHaveCSS('height', h + 'px')
  }
  const item = samples.first().getByRole('radio').last()
  await item.click()
  await item.click()
  await expect(item).toBeChecked()
  expect(await widths()).toEqual(initial)
  const aligned = () =>
    samples.evaluateAll(groups =>
      groups.every(group => {
        const slider = group.firstElementChild!.getBoundingClientRect()
        const selected = group.querySelector('[role=radio][aria-checked=true]')!.getBoundingClientRect()
        return Math.abs(slider.x - selected.x) < 0.1 && Math.abs(slider.width - selected.width) < 0.1
      }),
    )
  await expect.poll(aligned).toBe(true)
  const equal = page.getByRole('radiogroup', { name: 'Sort order' })
  const parts = await equal
    .getByRole('radio')
    .evaluateAll(items => items.map(el => el.getBoundingClientRect().width))
  expect(Math.max(...parts) - Math.min(...parts)).toBeLessThan(0.1)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(aligned).toBe(true)
  await expect(equal.getByRole('radio').first()).toHaveAccessibleName('Recently added')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('Workspace UI Gallery segmented groups navigate independently and share native reset with switches', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#segmented-control')
  const scope = page.getByRole('radiogroup', { name: 'Scope' })
  await scope.getByRole('radio').first().press('ArrowRight')
  await expect(scope.getByRole('radio', { name: 'Folders' })).toBeChecked()
  const view = page.getByRole('radiogroup', { name: 'Gallery view' })
  await expect(view.getByRole('radio', { name: 'Grid' })).toBeChecked()
  await view.getByRole('radio', { name: 'List' }).press('Space')
  await expect(view.getByRole('radio', { name: 'List' })).toBeChecked()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(view.getByRole('radio', { name: 'List' })).toBeFocused()
  await expect(
    page.getByRole('radiogroup', { name: 'Disabled group' }).getByRole('radio', { name: 'Folders' }),
  ).toBeChecked()
  const form = page.locator('article form')
  const data = () => form.evaluate((el: HTMLFormElement) => Array.from(new FormData(el)))
  const defaults = await data()
  expect(defaults).toEqual([
    ['mode', '1'],
    ['features', '0'],
  ])
  await form.getByRole('radio', { name: 'Original' }).click()
  await form.getByRole('switch').first().press('Space')
  expect(await data()).toEqual([['mode', '2']])
  await form.getByRole('button', { name: 'Apply example' }).click()
  await expect(form.locator('output')).toHaveText('Original · 0 enabled')
  await form.getByRole('button', { name: 'Reset' }).click()
  await expect(form.getByRole('radio', { name: 'Fit' })).toBeChecked()
  await expect(form.getByRole('switch').first()).toBeChecked()
  expect(await data()).toEqual(defaults)
})

test('Workspace UI Gallery Slider uses neutral ink and aligns the thumb at each limit', async ({ page }) => {
  await page.goto('/workspace/lab/ui/?appearance=light#slider')
  const thumbnail = page.getByRole('slider', { name: 'Thumbnail size' })
  await expect(thumbnail).toHaveCount(1)
  await expect(page.locator('article')).not.toContainText('Brand')
  await expect(thumbnail.locator('..')).toHaveCSS('background-color', 'rgb(41, 43, 48)')
  await expect(thumbnail.locator('../..').locator(':scope > *').first()).toHaveCSS(
    'background-color',
    'rgb(41, 43, 48)',
  )
  await expect(thumbnail).toHaveAttribute('aria-valuetext', '160 px')
  await expect(thumbnail).toHaveAttribute('min', '64')
  await expect(thumbnail).toHaveAttribute('max', '320')
  await expect(thumbnail).toHaveAttribute('step', '8')
  await thumbnail.press('ArrowRight')
  await expect(thumbnail).toHaveValue('168')
  await expect(thumbnail.locator('..')).toHaveCSS('outline-width', '2px')
  await thumbnail.press('End')
  await expect(thumbnail).toHaveAttribute('aria-valuenow', '320')
  await page.getByRole('slider', { name: 'Blur', exact: true }).press('Home')
  const measure = () =>
    page.locator('article input[type=range]').evaluateAll(inputs =>
      inputs.every(el => {
        const input = el as HTMLInputElement
        const thumb = input.parentElement!
        const box = thumb.getBoundingClientRect()
        const track = thumb.parentElement!.getBoundingClientRect()
        const fill = thumb.previousElementSibling!.getBoundingClientRect()
        const control = thumb.parentElement!.parentElement!.getBoundingClientRect()
        const ratio = (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min))
        const sm = input.closest('[data-size]')!.getAttribute('data-size') === 'sm'
        return (
          track.height === (sm ? 3 : 4) &&
          box.width === (sm ? 12 : 14) &&
          box.height === box.width &&
          control.height === (sm ? 28 : 32) &&
          Math.abs(box.x + box.width / 2 - fill.right) < 0.05 &&
          Math.abs(fill.width - track.width * ratio) < 0.05 &&
          Math.abs(box.y + box.height / 2 - track.y - track.height / 2) < 0.05 &&
          box.x >= control.x - 0.05 &&
          box.right <= control.right + 0.05
        )
      }),
    )
  await expect.poll(measure).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(measure).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await thumbnail.press('Home')
  await expect(thumbnail).toHaveValue('64')
  await thumbnail.press('ArrowUp')
  await expect(thumbnail).toHaveValue('72')
})

test('Workspace UI Gallery Slider tracks the pointer before committing and respects native form state', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/?appearance=dark#slider')
  const input = page.getByRole('slider', { name: 'Preview zoom' })
  const rail = input.locator('../..')
  await rail.scrollIntoViewIfNeeded()
  const box = (await rail.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.click(box.x + box.width * 0.6, y - 9)
  await expect(input).toHaveValue('2')
  const feedback = page.getByText(/Last committed/)
  await expect(feedback).toContainText('2.00×')
  const visibleThumb = async () => {
    const thumb = input.locator('..')
    await expect(thumb).toHaveCSS('background-color', 'rgb(218, 220, 224)')
    expect(
      await thumb.evaluate(el => {
        const box = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        return [
          box.width,
          box.height,
          style.scale,
          style.transitionDuration,
          getComputedStyle(el, '::before').content,
          getComputedStyle(el, '::after').content,
          el.parentElement!.getBoundingClientRect().height,
        ]
      }),
    ).toEqual([14, 14, 'none', '0s', 'none', 'none', 4])
  }
  await page.mouse.move(0, 0)
  await visibleThumb()
  await page.mouse.move(box.x + box.width * 0.6, y)
  await visibleThumb()
  await page.mouse.down()
  await visibleThumb()
  for (const [part, expected] of [
    [0.4, 1.5],
    [0.2, 1],
    [0.8, 2.5],
  ]) {
    await page.mouse.move(box.x + box.width * part, y, { steps: 4 })
    await expect(input).toHaveValue(String(expected))
    await expect(input).toHaveAttribute('aria-valuetext', expected.toFixed(2) + '×')
    await visibleThumb()
    const thumb = (await input.locator('..').boundingBox())!
    expect(Math.abs(thumb.x + thumb.width / 2 - (box.x + box.width * part))).toBeLessThan(0.1)
    await expect(feedback).toContainText('2.00×')
  }
  await page.mouse.up()
  await visibleThumb()
  await expect(feedback).toContainText('2.50×')
  const form = page.locator('article form')
  const data = () => form.evaluate((el: HTMLFormElement) => Object.fromEntries(new FormData(el)))
  const initial = { low: '0', high: '100', locked: '68' }
  expect(await data()).toEqual(initial)
  const locked = form.getByRole('slider', { name: 'Read-only' })
  await expect(locked).toHaveAttribute('aria-readonly', 'true')
  await locked.press('End')
  await locked.locator('../../..').click({ force: true })
  await expect(locked).toHaveValue('68')
  await expect(form.getByRole('slider', { name: 'Disabled' })).toBeDisabled()
  await form.getByRole('slider', { name: 'Minimum' }).press('ArrowUp')
  expect((await data()).low).toBe('1')
  await form.getByRole('button', { name: 'Restore values' }).click()
  await expect.poll(data).toEqual(initial)
})

test('Workspace UI Gallery Slider distinguishes touch scrubbing from vertical scrolling', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Touch coordinates use Chromium CDP')
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  try {
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await page.goto('/workspace/lab/ui/#slider')
    const input = page.getByRole('slider', { name: 'Brightness', exact: true })
    const rail = input.locator('../..')
    await rail.waitFor()
    await page.evaluate(() => document.fonts.ready)
    const box = (await rail.boundingBox())!
    const y = box.y + box.height / 2
    const swipe = async (from: number, to: number, dy: number) => {
      for (let i = 0; i <= 10; i++) {
        const point = { x: box.x + box.width * (from + ((to - from) * i) / 10), y: y + (dy * i) / 10 }
        await cdp.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [point],
        })
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await page.touchscreen.tap(box.x + box.width * 0.6, y)
    await expect(input).toHaveValue('60')
    await swipe(0.6, 0.3, 0)
    await expect(input).toHaveValue('30')
    await swipe(0.75, 0.75, -160)
    await expect.poll(async () => (await rail.boundingBox())!.y).toBeLessThan(box.y - 50)
    await expect(input).toHaveValue('30')
  } finally {
    await context.close()
  }
})

test('Workspace UI Gallery FilterChip toggles once without moving adjacent filters and only removes via the close button', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/?appearance=dark#filter-chip')
  const article = page.locator('article')
  await expect(article).not.toContainText('Neutral')
  await expect(article.getByRole('button', { name: 'Landscape', exact: true })).toHaveCSS(
    'background-color',
    'rgb(57, 47, 40)',
  )
  await expect(article.getByRole('button', { name: 'Remove filter Wolf' }).locator('..')).toHaveCSS(
    'color',
    'rgb(232, 163, 111)',
  )
  const item = article.getByRole('button', { name: 'Portrait', exact: true })
  await expect(item).toHaveCount(1)
  await expect(item).toHaveAttribute('aria-pressed', 'false')
  await page.evaluate(() => document.fonts.ready)
  const row = article.locator('button[aria-pressed]')
  const boxes = async () => row.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()))
  const initial = await boxes()
  await item.press('Enter')
  await expect(item).toHaveAttribute('aria-pressed', 'true')
  await expect(item).toHaveCSS('outline-width', '2px')
  expect(await boxes()).toEqual(initial)
  await item.press('Space')
  await expect(item).toHaveAttribute('aria-pressed', 'false')
  await item.click()
  await expect(item).toHaveAttribute('aria-pressed', 'true')
  const remove = article.getByRole('button', { name: 'Remove filter Portrait' })
  await remove.locator('..').getByText('Portrait', { exact: true }).click()
  await expect(remove).toBeVisible()
  await remove.press('Space')
  await expect(item).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('button', { name: 'Remove filter Portrait' })).toHaveCount(0)
  await expect(article.getByRole('button', { name: 'Local' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Remove filter RAW' })).toBeDisabled()
  await expect(page.locator('article button :is(button,a,input)')).toHaveCount(0)
  await article.getByRole('button', { name: 'Remove filter Wolf' }).click()
  await expect(article.getByRole('button', { name: 'Remove filter Wolf' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Restore example' }).click()
  await expect(article.getByRole('button', { name: 'Remove filter Wolf' })).toBeVisible()
})

test('Workspace UI Gallery FilterChip preserves full labels and touch targets when wrapping', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    const page = await context.newPage()
    await page.goto('/workspace/lab/ui/?appearance=light#filter-chip')
    await expect(page.getByRole('button', { name: 'Landscape', exact: true })).toHaveCSS(
      'background-color',
      'rgb(255, 243, 233)',
    )
    const close = page.getByRole('button', { name: /Remove filter Winter landscapes.*2026/ })
    await expect(close).toBeEnabled()
    const label = close.locator('..').locator('span').first()
    expect(await label.evaluate(e => e.scrollWidth > e.clientWidth)).toBe(true)
    const chips = page
      .locator('article section')
      .filter({ hasText: 'Applied filters' })
      .locator('[data-removable]')
    expect(
      await chips.evaluateAll(els => new Set(els.map(el => el.getBoundingClientRect().y)).size),
    ).toBeGreaterThan(1)
    expect(
      await page.locator('article :is([aria-pressed], [data-removable] button)').evaluateAll(nodes =>
        nodes.every(n => {
          const r = n.getBoundingClientRect()
          return r.width >= 40 && r.height >= 40 && r.x >= 0 && r.right <= innerWidth
        }),
      ),
    ).toBe(true)
    await close.tap()
    await expect(close).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  } finally {
    await context.close()
  }
})

test('Workspace UI Gallery Floating Surface shares geometry and positions a scoped panel outside the scrollport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 540 })
  await page.goto('/workspace/lab/ui/?appearance=dark#floating-surface')
  const scenes = page.locator('article [data-surface=elevated]')
  await expect(scenes).toHaveCount(3)
  await expect(page.locator('article')).not.toContainText('Hairline + Shadow')
  await page.evaluate(() => document.fonts.ready)
  const boxes = await scenes.evaluateAll(items =>
    items.map(el => {
      const { width, height } = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return {
        width,
        height,
        shadow: style.boxShadow,
        radius: style.borderRadius,
        background: style.backgroundColor,
      }
    }),
  )
  for (const box of boxes) {
    expect(box).toMatchObject({
      width: 224,
      height: boxes[0].height,
      radius: '8px',
      background: 'rgb(44, 46, 50)',
    })
    expect(box.shadow).toContain('inset')
  }
  const list = page.getByRole('region', { name: 'Image list', exact: true })
  const trigger = list.getByRole('button', { name: 'Details for dusk' })
  await trigger.click()
  const popup = page.getByRole('dialog', { name: 'dusk' })
  await expect(popup).toHaveAttribute('data-side', 'top')
  await expect(popup).toHaveAttribute('data-surface', 'elevated')
  await expect(popup).toHaveCSS('box-shadow', boxes[0].shadow)
  await expect(popup).toHaveCSS('background-color', boxes[0].background)
  await expect(popup).toHaveCSS('transition-property', 'opacity')
  await expect(popup).toHaveCSS('transition-duration', '0.12s')
  await expect(popup).toHaveCSS(
    'font-family',
    await scenes.first().evaluate(e => getComputedStyle(e).fontFamily),
  )
  expect(await popup.evaluate(e => !!e.closest('[data-workspace-design]') && !e.closest('article'))).toBe(
    true,
  )
  const gap = async () => {
    const anchor = (await trigger.boundingBox())!
    const box = (await popup.boundingBox())!
    return Math.abs(anchor.y - box.y - box.height - 6)
  }
  await expect.poll(gap).toBeLessThan(1)
  await popup.getByRole('button', { name: 'All images' }).click()
  const files = popup.getByRole('region', { name: 'All images' })
  await expect(files).toBeVisible()
  await expect.poll(gap).toBeLessThan(1)
  const y = (await popup.boundingBox())!.y
  await list.evaluate(el => el.scrollBy(0, 22))
  await expect.poll(async () => (await popup.boundingBox())!.y).toBeLessThan(y - 20)
  await expect.poll(gap).toBeLessThan(1)
  await files.hover()
  await page.mouse.wheel(0, 180)
  await expect.poll(() => files.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await page.setViewportSize({ width: 960, height: 700 })
  await expect.poll(gap).toBeLessThan(1)
  await expect
    .poll(async () => {
      const r = (await popup.boundingBox())!
      return r.x + r.width
    })
    .toBeLessThanOrEqual(952)
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(popup).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
})

test('Workspace UI Gallery Floating Surface adapts to system appearance and reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 660 })
  await page.goto('/workspace/lab/ui/?appearance=system#floating-surface')
  await page.getByRole('button', { name: 'Details for summit' }).click()
  const panel = page.getByRole('dialog')
  await expect(panel).toHaveAttribute('data-side', 'bottom')
  await expect(panel).toHaveCSS('box-shadow', /inset/)
  await expect(panel).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(panel).toHaveCSS('transition-duration', '0s')
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await expect(panel).toHaveCSS('background-color', 'rgb(44, 46, 50)')
  await panel.getByRole('button', { name: 'All images' }).click()
  await expect(panel).toHaveAttribute('data-side', 'top')
  await page.setViewportSize({ width: 390, height: 270 })
  await page.locator('article').evaluate(el => el.scrollIntoView({ block: 'end' }))
  await expect
    .poll(async () => {
      const rect = (await panel.boundingBox())!
      const list = (await panel.getByRole('region').boundingBox())!
      return rect.y >= 8 && rect.y + rect.height <= 262 && list.y + list.height <= rect.y + rect.height - 12
    })
    .toBe(true)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
})

test('Workspace UI Gallery Tooltip delays first hover, shares the toolbar delay, and preserves actions', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/?appearance=light#tooltip')
  const group = page.getByRole('group', { name: 'Image actions' })
  const upload = group.getByRole('button', { name: 'Upload images' })
  const folder = group.getByRole('button', { name: 'New folder' })
  const tip = page.getByRole('tooltip')
  await expect(page.locator('article button button')).toHaveCount(0)
  await expect(upload).toHaveAccessibleName('Upload images')
  await upload.hover()
  await page.waitForTimeout(180)
  await expect(tip).toHaveCount(0)
  await expect(tip).toHaveText('Upload images', { timeout: 1500 })
  await expect(tip).toHaveCSS('background-color', 'rgb(41, 43, 48)')
  await expect(tip).toHaveCSS('opacity', '1')
  await expect(upload).toHaveAccessibleDescription('')
  await folder.hover()
  await expect(page.locator('[role=tooltip][data-open]')).toHaveText('New folder', { timeout: 400 })
  await expect(tip).toHaveCount(1)
  await tip.hover()
  await page.waitForTimeout(260)
  await expect(tip).toHaveText('New folder')
  await page.mouse.move(0, 0)
  await expect(tip).toHaveCount(0)
  await folder.hover()
  await expect(tip).toHaveText('New folder')
  await folder.click()
  await expect(page.locator('article output')).toHaveText('New folder · 1')
  await page.waitForTimeout(650)
  await expect(tip).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeDisabled()
})

test('Workspace UI Gallery Tooltip links extra information, dismisses without stealing focus and unmounts', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/workspace/lab/ui/?appearance=dark#tooltip')
  const select = page.getByRole('button', { name: 'Select all' })
  const close = page.locator('article').getByRole('button', { name: 'Close', exact: true })
  const tip = page.getByRole('tooltip')
  await expect(tip).toHaveCount(0)
  await select.focus()
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await expect(tip.locator('kbd')).toHaveText('Esc', { timeout: 400 })
  await expect(tip).toHaveCSS('transition-duration', '0s')
  await expect(close).toHaveAccessibleDescription('Esc')
  await expect(tip).toHaveCSS('background-color', 'rgb(56, 59, 65)')
  await expect(page.locator('article')).not.toContainText('Inverse')
  await expect(tip.locator('kbd')).toHaveCSS('color', 'rgb(229, 230, 232)')
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
  await expect(close).toBeFocused()
  await expect(close).toHaveAccessibleDescription('')
  await page.keyboard.press('Shift+Tab')
  await expect(tip.locator('kbd')).toHaveText('Ctrl A')
  await expect(tip.locator('kbd')).toHaveCSS('height', '20px')
  await select.press('Enter')
  await expect(tip).toHaveCount(0)
  const path = page.getByRole('button', { name: 'Show path' })
  await path.hover()
  await expect(path).toHaveAccessibleDescription(/Keep the full path.*webp/)
  await expect(path).toHaveAttribute('aria-describedby', (await tip.getAttribute('id'))!)
  await expect(tip).toHaveCSS('width', '280px')
  await expect(tip).toHaveCSS('font-size', '12px')
  await expect(tip).toHaveCSS('line-height', '18px')
  expect((await tip.boundingBox())!.height).toBeGreaterThan(46)
  await page.mouse.move(0, 0)
  await expect(tip).toHaveCount(0)
  await select.hover()
  await expect(tip).toHaveCSS('background-color', 'rgb(56, 59, 65)')
  await expect(tip.locator('kbd')).toHaveCSS('color', 'rgb(229, 230, 232)')
  expect(
    await tip.evaluate(el => Boolean(el.closest('[data-workspace-design]')) && !el.closest('article')),
  ).toBe(true)
  await page.evaluate(() => {
    location.hash = 'slider'
  })
  await expect(page.locator('article h1')).toHaveText('Slider')
  await expect(tip).toHaveCount(0)
})

test('Workspace UI Gallery Tooltip follows all sides, flips near edges and leaves on blur', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#tooltip')
  const tip = page.getByRole('tooltip')
  const group = page.getByRole('group', { name: 'Tooltip placement' })
  for (const name of ['Left', 'Top', 'Bottom', 'Right']) {
    const trigger = group.getByRole('button', { name })
    await trigger.hover()
    await expect(page.locator('[role=tooltip][data-open]')).toHaveAttribute('data-side', name.toLowerCase())
  }
  await page.mouse.move(0, 0)
  await expect(tip).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  const left = group.getByRole('button', { name: 'Left' })
  await group.getByRole('button', { name: 'Top' }).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(left).toBeFocused()
  await expect(tip).toHaveAttribute('data-side', 'right')
  const box = (await tip.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(8)
  expect(box.x + box.width).toBeLessThanOrEqual(382)
  await left.evaluate(el => el.blur())
  await expect(tip).toHaveCount(0)
  await expect(left).not.toHaveAttribute('aria-describedby', /.+/)
})

test('Workspace UI Gallery Tooltip keeps touch actions available without sticky hover', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    const page = await context.newPage()
    await page.goto('/workspace/lab/ui/#tooltip')
    await page.getByRole('button', { name: 'Upload images', exact: true }).tap()
    await expect(page.locator('article output')).toHaveText('Upload images · 1')
    await page.waitForTimeout(680)
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  } finally {
    await context.close()
  }
})

test('Workspace UI Gallery Menu uses Compact density, hit areas and portal styling', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const theme of ['light', 'dark']) {
    await page.goto('/workspace/lab/ui/?appearance=' + theme + '#menu')
    await expect(page.locator('article')).not.toContainText('Relaxed')
    await expect(page.locator('article [inert][data-surface=elevated]')).toHaveCount(0)
    const trigger = page.getByRole('button', { name: 'More actions' })
    await trigger.click()
    const menu = page.getByRole('menu')
    await expect(menu).toHaveAccessibleName('More actions')
    await expect(menu).toHaveCSS(
      'background-color',
      theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(44, 46, 50)',
    )
    await expect(menu).toHaveCSS('box-shadow', /inset/)
    await expect(menu).toHaveCSS('padding', '4px')
    await expect(menu).toHaveCSS('transition-property', 'opacity')
    expect(await menu.evaluate(el => !!el.closest('[data-workspace-design]') && !el.closest('article'))).toBe(
      true,
    )
    await expect(menu.getByRole('separator')).toHaveCount(2)
    const first = menu.getByRole('menuitem', { name: 'View original' })
    const second = menu.getByRole('menuitem', { name: 'Download' })
    await expect(first.getByText('Enter')).toHaveCSS('font-size', '12px')
    await expect(first.locator('svg')).toHaveCSS('width', '16px')
    await expect(first).toHaveCSS('font-size', '13px')
    await expect(first).toHaveCSS('border-radius', '6px')
    const box = (await first.boundingBox())!
    expect(box.height).toBe(30)
    expect((await second.boundingBox())!.y - box.y - 30).toBe(2)
    expect((await menu.boundingBox())!.height).toBe(276)
    await first.hover()
    await expect(first).toHaveAttribute('data-highlighted', '')
    expect(await first.boundingBox()).toEqual(box)
    await page.mouse.move(box.x + 20, box.y + 31.5)
    await expect(second).toHaveAttribute('data-highlighted', '')
    await expect(menu.locator('[data-highlighted]')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
  }
})

test('Workspace UI Gallery Menu aligns mixed icons, disables actions and fires a command once', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#menu')
  const trigger = page.getByRole('button', { name: 'File actions' })
  const menu = page.getByRole('menu', { name: 'File actions' })
  const feedback = page.locator('article output')
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(menu.getByRole('group', { name: 'Manage images' })).toBeVisible()
  const upload = menu.getByText('Upload images')
  const create = menu.getByText('New folder')
  expect((await upload.boundingBox())!.x).toBe((await create.boundingBox())!.x)
  const paste = menu.getByRole('menuitem', { name: 'Paste image' })
  await expect(paste).toBeDisabled()
  await paste.click({ force: true })
  await expect(menu).toBeVisible()
  await expect(paste).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await create.click()
  await expect(feedback).toHaveText('Preview · New folder · 1')
  await expect(menu).toHaveCount(0)
  const icon = page.getByRole('button', { name: 'More actions' })
  await icon.click()
  const danger = page.getByRole('menuitem', { name: 'Delete' })
  await danger.hover()
  await expect(danger).toHaveCSS('color', 'rgb(172, 52, 59)')
  await expect(danger).toHaveCSS('background-color', 'rgb(252, 235, 236)')
  await danger.click()
  await expect(feedback).toHaveText('Preview · Delete · 2')
  await expect(page.locator('article button button')).toHaveCount(0)
  await trigger.click()
  await page.locator('article h1').click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
})

test('Workspace UI Gallery Menu keeps text-only commands in view and releases Tab', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 560 })
  await page.goto('/workspace/lab/ui/#menu')
  const trigger = page.getByRole('button', { name: 'Recent folders' })
  await trigger.press('Enter')
  const menu = page.getByRole('menu')
  const first = menu.getByRole('menuitem').first()
  await expect(first).toBeFocused()
  expect((await first.boundingBox())!.height).toBeGreaterThan(30)
  expect((await first.locator('span').boundingBox())!.x - (await first.boundingBox())!.x).toBe(8)
  expect(
    await menu.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollWidth === el.clientWidth),
  ).toBe(true)
  await page.keyboard.press('End')
  await expect(menu.getByRole('menuitem').last()).toBeInViewport({ ratio: 0.99 })
  await page.keyboard.press('Home')
  await expect(first).toBeInViewport({ ratio: 0.99 })
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitem').nth(1)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(menu).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'More actions' })).toBeFocused()
})

test('Workspace UI Gallery Menu preserves uncontrolled choices and separates checked from highlighted', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#menu')
  const trigger = page.getByRole('button', { name: 'Sort and display' })
  await trigger.click()
  const menu = page.getByRole('menu')
  const sort = menu.getByRole('group', { name: 'Sort by' })
  const recent = sort.getByRole('menuitemradio').first()
  const byName = sort.getByRole('menuitemradio', { name: 'File name' })
  await expect(recent).toBeChecked()
  await byName.hover()
  await expect(byName).toHaveAttribute('data-highlighted', '')
  await expect(recent.locator('svg')).toBeVisible()
  await expect(byName.locator('svg')).toBeHidden()
  await byName.click()
  await expect(menu).toHaveCount(0)
  await trigger.click()
  await expect(byName).toBeChecked()
  await expect(recent).not.toBeChecked()
  const toggles = menu.getByRole('group', { name: 'Display options' }).getByRole('menuitemcheckbox')
  const x = (await toggles.nth(1).getByText('Show dimensions').boundingBox())!.x
  await toggles.nth(1).click()
  await expect(toggles.nth(1)).toBeChecked()
  expect((await toggles.nth(1).getByText('Show dimensions').boundingBox())!.x).toBe(x)
  await toggles.nth(2).press('Space')
  await expect(toggles.nth(2)).toBeChecked()
  await toggles.first().click()
  await expect(toggles.first()).not.toBeChecked()
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
})

test('Workspace UI Gallery Menu typeahead and arrows traverse a submenu and Escape returns one level', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
  await page.goto('/workspace/lab/ui/#menu')
  const trigger = page.getByRole('button', { name: 'More actions' })
  await trigger.press('Space')
  const parent = page.getByRole('menuitem', { name: 'Add to wallpaper' })
  await expect(page.getByRole('menu')).toHaveCSS('transition-duration', '0s')
  await page.keyboard.press('r')
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(parent).toBeFocused()
  await expect(parent).toHaveCSS('outline-style', 'solid')
  for (const key of ['ArrowLeft', 'Escape']) {
    await page.keyboard.press('ArrowRight')
    const child = page.getByRole('menu', { name: 'Add to wallpaper' })
    await expect(child.getByRole('menuitem').first()).toBeFocused()
    await expect(child).toHaveCSS('padding', '4px')
    await expect(child).toHaveCSS('row-gap', '2px')
    await expect(child.getByRole('menuitem').first()).toHaveCSS('height', '30px')
    await expect(parent).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press(key)
    await expect(child).toHaveCount(0)
    await expect(parent).toBeFocused()
  }
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
})

test('Workspace UI Gallery Menu protects diagonal travel to both sides and dismisses the tree', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/workspace/lab/ui/?appearance=dark#menu')
  for (const [name, side] of [
    ['More actions', 'inline-end'],
    ['Image actions', 'inline-start'],
  ]) {
    await page.getByRole('button', { name }).click()
    const parent = page.getByRole('menuitem', { name: 'Add to wallpaper' })
    if (side === 'inline-start') await parent.click()
    else await parent.hover()
    const child = page.getByRole('menu', { name: 'Add to wallpaper' })
    await expect(child).toHaveAttribute('data-side', side)
    await expect(child).toHaveCSS('background-color', 'rgb(44, 46, 50)')
    await expect(child).toHaveCSS('opacity', '1')
    const action = child.getByRole('menuitem', { name: 'Work' })
    const b = (await action.boundingBox())!
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 16 })
    await expect(action).toHaveAttribute('data-highlighted', '')
    await expect(parent).toHaveAttribute('data-popup-open', '')
    if (side === 'inline-end') {
      await action.click()
      await expect(page.locator('article output')).toHaveText('Preview · Add to wallpaper / Work · 1')
    } else await page.mouse.click(280, 85)
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
})

test('Workspace UI Gallery ContextMenu reanchors, restores focus and shares image commands', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/workspace/lab/ui/#context-menu')
  const image = page.getByRole('group', { name: 'Image', exact: true })
  const folder = page.getByRole('group', { name: 'Folder', exact: true })
  await image.click()
  const menu = page.getByRole('menu')
  await expect(menu).toHaveCount(0)
  const photo = (await image.boundingBox())!
  const other = (await folder.boundingBox())!
  for (const offset of [35, 160]) {
    await page.mouse.click(photo.x + offset, photo.y + 70, { button: 'right' })
    await expect(menu).toHaveAccessibleName('Image actions')
    await expect(menu).toHaveCSS('padding', '4px')
    await expect(menu).toHaveCSS('row-gap', '2px')
    await expect(menu.getByRole('menuitem').first()).toHaveCSS('height', '30px')
    await expect.poll(async () => Math.abs((await menu.boundingBox())!.x - photo.x - offset)).toBeLessThan(5)
  }
  await page.mouse.click(other.x + 38, other.y + 30, { button: 'right' })
  await expect(menu).toHaveAccessibleName('Folder actions')
  await expect(menu.getByRole('menuitem', { name: 'New subfolder' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(folder).toBeFocused()
  await image.press('Shift+F10')
  await expect(menu).toBeFocused()
  const labels = await menu.getByRole('menuitem').allTextContents()
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitem', { name: 'View original' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('article output')).toHaveText('Preview · View original · 1')
  await expect(image).toBeFocused()
  await page.getByRole('button', { name: 'Image actions' }).click()
  await expect(menu.getByRole('menuitem')).toHaveText(labels)
  await menu.getByRole('menuitem', { name: 'View original' }).click()
  await expect(page.locator('article output')).toHaveText('Preview · View original · 2')
  await image.press('ContextMenu')
  await expect(menu).toBeVisible()
  await page.mouse.click(290, 90)
  await expect(menu).toHaveCount(0)
})

test('Workspace UI Gallery ContextMenu leaves editors and unrelated content native and cleans up on navigation', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#context-menu')
  const folder = page.getByRole('group', { name: 'Folder', exact: true })
  await expect(folder).toBeVisible()
  // Exercise additional native editing hosts without adding more gallery samples.
  const prevented = await folder.evaluate(el => {
    const targets = [el.querySelector('input')!, document.querySelector('h1')!]
    const textarea = document.createElement('textarea')
    const editor = document.createElement('div')
    editor.contentEditable = 'true'
    el.append(textarea, editor)
    const intercepted = [...targets, textarea, editor].map(
      node => !node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    )
    textarea.remove()
    editor.remove()
    return intercepted
  })
  expect(prevented).toEqual([false, false, false, false])
  const note = page.getByRole('textbox', { name: 'Folder note' })
  await note.fill('sample')
  await note.click({ button: 'right' })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(note).toHaveValue('sample')
  await folder.click({ button: 'right', position: { x: 20, y: 25 } })
  await expect(page.getByRole('menu')).toBeVisible()
  await page.evaluate(() => {
    location.hash = 'menu'
  })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.getByRole('button', { name: 'More actions' }).click()
  await expect(page.getByRole('menu')).toBeVisible()
})

test('Workspace UI Gallery ContextMenu fits the viewport and shares controlled state with the visible trigger', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 680 })
  await page.goto('/workspace/lab/ui/?appearance=dark#context-menu')
  const area = page.getByRole('group', { name: 'Background', exact: true })
  await area.evaluate(el => el.scrollIntoView({ block: 'end' }))
  const b = (await area.boundingBox())!
  await page.mouse.click(b.x + b.width - 12, b.y + b.height - 12, { button: 'right' })
  const menu = page.getByRole('menu', { name: 'Background actions' })
  await expect(menu).toHaveAttribute('data-side', 'top')
  const rect = (await menu.boundingBox())!
  expect(rect.x + rect.width).toBeLessThanOrEqual(952)
  expect(rect.y + rect.height).toBeLessThanOrEqual(672)
  await menu.getByRole('menuitem', { name: 'Sort by' }).hover()
  await page.getByRole('menuitemradio', { name: 'File size' }).click()
  await expect(menu).toHaveCount(0)
  await page.getByRole('button', { name: 'Background actions' }).click()
  await menu.getByRole('menuitem', { name: 'Sort by' }).click()
  await expect(page.getByRole('menuitemradio', { name: 'File size' })).toBeChecked()
})

test('Workspace UI Gallery ContextMenu and Menu expose visible touch alternatives at 390 px', async ({
  browser,
}) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    for (const section of ['menu', 'context-menu']) {
      await page.goto('/workspace/lab/ui/#' + section)
      await page.getByRole('button', { name: section === 'menu' ? 'More actions' : 'Image actions' }).tap()
      const menu = page.getByRole('menu')
      await expect(menu).toBeInViewport({ ratio: 0.99 })
      const branch = menu.getByRole('menuitem', { name: 'Add to wallpaper' })
      expect((await branch.boundingBox())!.height).toBeGreaterThanOrEqual(40)
      await branch.tap()
      await page.getByRole('menuitem', { name: 'Mobile', exact: true }).tap()
      await expect(menu).toHaveCount(0)
      await expect(page.locator('article output')).toHaveText('Preview · Add to wallpaper / Mobile · 1')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
  } finally {
    await page.close()
  }
})

for (const [key, width, height] of [
  ['segmented-control', 960, 768],
  ['search-field', 960, 768],
  ['radio', 390, 844],
  ['table', 390, 844],
] as const) {
  test(
    'Workspace UI Gallery contains hidden form fields in the scrolling viewport · ' + key,
    async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/workspace/lab/ui/#' + key)
      const title = page.locator('nav[aria-label="UI Gallery"] [aria-current]')
      await expect(title).toHaveAttribute('href', '#' + key)
      await page.evaluate(() => document.fonts.ready)
      const region = page.getByRole('region', { name: await title.innerText(), exact: true })
      await expect(region).toBeVisible()
      const doc = () => page.evaluate(() => document.documentElement.scrollHeight)
      expect(await doc()).toBe(height)
      const header = page.getByRole('banner')
      const top = await header.boundingBox()
      const index = await title.boundingBox()
      const bottom = await region.evaluate(el => {
        el.scrollTop = el.scrollHeight
        return el.scrollHeight - el.clientHeight
      })
      expect(bottom).toBeGreaterThan(0)
      await region.hover()
      await page.mouse.wheel(0, 500)
      await page.evaluate(
        () =>
          new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
      )
      expect(await region.evaluate(el => el.scrollTop)).toBeCloseTo(bottom, 0)
      expect(await doc()).toBe(height)
      expect(await page.evaluate(() => window.scrollY)).toBe(0)
      expect(await header.boundingBox()).toEqual(top)
      expect(await title.boundingBox()).toEqual(index)
    },
  )
}

test('Workspace UI Gallery exposes only the final directory across history and refresh', async ({
  page,
}) => {
  const root = '/workspace/lab/ui/'
  const nav = page.getByRole('navigation', { name: 'UI Gallery' })
  const active = nav.locator('[aria-current=page]')
  const links = nav.getByRole('link')
  await page.goto(root + '#missing-page')
  await expect(active).toHaveAttribute('href', '#colors')
  await expect(nav.getByRole('heading')).toHaveText([
    'Foundations',
    'Actions',
    'Forms & Selection',
    'Surfaces & Workspace',
    'Overlays',
    'Navigation',
    'Data Display',
    'Feedback',
  ])
  const groups = await nav
    .locator(':scope > div')
    .evaluateAll(nodes => nodes.map(node => Array.from(node.querySelectorAll('a'), a => a.hash)))
  expect(groups.map(group => group.length)).toEqual([7, 5, 12, 5, 8, 7, 5, 4])
  expect(new Set(groups.flat()).size).toBe(53)
  for (const key of [
    'gallery',
    'files',
    'menus',
    'form',
    'shell',
    'group-surfaces',
    'group-patterns',
    'states',
    'surfaces',
    'action-patterns',
  ])
    expect(groups.flat()).not.toContain('#' + key)
  await nav.getByText('Avatar', { exact: true }).click()
  await nav.getByText('Inspector & Workspace').click()
  await page.goBack()
  await expect(active).toHaveAttribute('href', '#avatar')
  await page.goForward()
  await expect(page).toHaveTitle('Inspector & Workspace · Workspace UI Gallery')
  await expect(page.getByRole('banner').filter({ hasText: 'Surfaces & Workspace' })).toContainText(
    'Inspector & Workspace',
  )
  await page.getByRole('button', { name: '简体中文' }).click()
  await expect(active).toHaveText('属性面板与工作台')
  await page.getByRole('button', { name: '沉浸预览' }).click()
  await expect(page).toHaveURL(/preview=full#inspector-panel$/)
  await page.reload()
  await expect(page.locator('[data-scrolling-mode]')).toHaveAttribute('data-scrolling-mode', 'pinned')
  await page.getByRole('button', { name: '退出沉浸' }).click()
  await expect(page).toHaveURL(/ui[/]#inspector-panel$/)
  for (const key of ['semantic','actions','controls','navigation','feedback','identity','preferences','layout','folders','uploads'])
    expect(groups.flat()).not.toContain('#'+key)
  await page.goto(root + '#controls')
  await expect(active).toHaveAttribute('href', '#colors')
  await expect(links).toHaveCount(53)
})

test('Workspace UI Gallery neutral and danger actions keep their geometry through real pointer states', async ({
  page,
}) => {
  for (const [route, neutral, danger] of [
    ['button', 'Save changes', 'Delete image'],
    ['icon-button', 'Add image', 'Remove image'],
  ]) {
    await page.goto('/workspace/lab/ui/#' + route)
    await page.getByRole('button', { name: 'Toggle loading' }).waitFor()
    await page.evaluate(() => document.fonts.ready)
    for (const name of [neutral, danger]) {
      const variants = page.getByRole('button', { name, exact: true })
      await expect(variants).toHaveCount(4)
      for (const variant of ['primary', 'secondary', 'outline', 'ghost']) {
        const action = variants.and(page.locator('[data-variant=' + variant + ']'))
        await expect(action).toHaveAttribute('data-tone', name === danger ? 'danger' : 'neutral')
        await action.scrollIntoViewIfNeeded()
        const bounds = await action.boundingBox()
        const colors = await action.evaluate(node => {
          const css = getComputedStyle(node)
          const probe = document.createElement('span')
          document.body.append(probe)
          const expected = ['--over', '--down'].map(key => {
            probe.style.color = css.getPropertyValue(key)
            return getComputedStyle(probe).color
          })
          probe.remove()
          return expected
        })
        await action.hover()
        await expect(action).toHaveCSS('background-color', colors[0])
        await page.mouse.down()
        await expect(action).toHaveCSS('background-color', colors[1])
        expect(await action.boundingBox()).toEqual(bounds)
        await page.mouse.up()
      }
    }
  }
  const filter = page.locator('article button[aria-pressed][aria-label=Filter]')
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await filter.press('Space')
  await expect(filter).toHaveAttribute('aria-pressed', 'false')
  await expect(filter).toHaveCSS('outline-style', 'solid')
  await filter.press('Enter')
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
})

test('cancelled development effects do not report a failed share destination lookup', async ({ page }) => {
  await page.route('**/api/v1/me', r => r.fulfill({ json: {
    authenticated: true, uid: 85730461, display_name: 'Cedar', avatar: null, session_tag: 'current',
  } }))
  await page.route('**/shared-access', r => r.fulfill({ json: {
    title: 'Forest', kind: 'image', total: 1, download: 'preview', save: true, endpoint: '/shared-media',
    items: [{ id: 'photo', path: [], grant: 'preview', mime: 'image/png', width: 64, height: 32, bytes: 100 }],
  } }))
  await page.route('**/shared-media', r => r.fulfill({ path: '../../services/edge/tests/images/still.png' }))
  await page.route('**/gallery/folders', r => r.fulfill({ json: { folders: [] } }))
  await page.route('**/gallery/albums', r => r.fulfill({ json: { albums: [] } }))
  await page.goto('/s/' + 'a'.repeat(52))
  await page.getByRole('button', { name: 'Save to my gallery' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Save to my gallery' })).toBeEnabled()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
})
