import { test, expect, type Page } from '@playwright/test'
import { mainContentEndpoint } from '../src/content-preference'
import { guestAccount, setContentMode } from './content-confirmation'

// Headless Chromium keeps every Playwright tab foregrounded.
async function switchTabs(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'))
    for (const hidden of [true, false]) {
      Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    Reflect.deleteProperty(document, 'hidden')
    Reflect.deleteProperty(document, 'visibilityState')
    window.dispatchEvent(new Event('focus'))
  })
}

async function holdContentCheck(page: Page) {
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route(mainContentEndpoint, async route => {
    await pending
    await route.continue()
  })
  return release
}

for (const mode of ['SFW', 'NSFW'] as const) {
  test('Main stays visible while rechecking ' + mode + ' after tab switches', async ({ page, context, baseURL }) => {
    await guestAccount(context, baseURL!)
    if (mode === 'NSFW') await setContentMode(context.request, baseURL!, mode)
    let documents = 0
    page.on('request', request => { if (request.isNavigationRequest()) documents++ })
    await page.goto('/terms')
    await expect(page.locator('html')).toHaveAttribute('data-content-mode', mode)
    await page.getByRole('button', { name: 'Got it' }).click()
    const search = page.locator('header input')
    await search.fill('Cedar')
    const y = await page.evaluate(() => { window.scrollTo(0, 600); return window.scrollY })
    expect(y).toBeGreaterThan(0)
    const release = await holdContentCheck(page)
    const checking = page.waitForRequest(mainContentEndpoint)
    await switchTabs(page)
    await checking
    await switchTabs(page)
    const checked = page.waitForResponse(mainContentEndpoint)
    try {
      // Sample before releasing the response. Waiting for visibility would miss the flash.
      expect(await page.locator('header, header nav, main').evaluateAll(nodes =>
        nodes.map(node => getComputedStyle(node).visibility))).toEqual(['visible', 'visible', 'visible'])
    } finally {
      release()
    }
    expect((await checked).status()).toBe(200)
    expect(await page.evaluate(() => window.scrollY)).toBe(y)
    await expect(search).toHaveValue('Cedar')
    await page.keyboard.press('Escape')
    await page.locator('footer a[href="/privacy"]').first().click()
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText('GoFurry Privacy Policy')
    expect(documents).toBe(1)
  })
}

test('Main keeps a current confirmation through a temporary failure and rechecks on return', async ({ page, context, baseURL }) => {
  await guestAccount(context, baseURL!)
  await setContentMode(context.request, baseURL!, 'NSFW')
  await page.goto('/terms')
  await expect(page.getByRole('button', { name: 'Preferences', exact: true })).toBeEnabled()
  const header = await page.locator('header').elementHandle()
  await page.route(mainContentEndpoint, route => route.fulfill({ status: 503 }), { times: 1 })
  for (const status of [503, 200]) {
    const checked = page.waitForResponse(mainContentEndpoint)
    await switchTabs(page)
    expect((await checked).status()).toBe(status)
    expect(await header.isVisible()).toBe(true)
  }
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'NSFW')
})

for (const reason of ['expiry', 'mode change', 'history restore'] as const) {
  test('Main protects confirmed content immediately on ' + reason, async ({ page, context, baseURL }) => {
    await guestAccount(context, baseURL!)
    await setContentMode(context.request, baseURL!, 'NSFW')
    await page.goto('/terms')
    await expect(page.getByRole('button', { name: 'Preferences', exact: true })).toBeEnabled()
    await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'NSFW')
    const release = await holdContentCheck(page)
    const checking = page.waitForRequest(mainContentEndpoint)
    if (reason === 'expiry') {
      await context.clearCookies({ name: 'gf-nsfw-confirmation' })
      await page.clock.setFixedTime(Date.now() + 366 * 86_400_000)
      await switchTabs(page)
    } else if (reason === 'mode change') {
      await setContentMode(context.request, baseURL!, 'SFW')
      await page.evaluate(() => {
        const channel = new BroadcastChannel('gf-main-content')
        channel.postMessage(null)
        channel.close()
      })
    } else {
      await context.clearCookies({ name: 'gf-nsfw-confirmation' })
      await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
      })
    }
    await checking
    expect(await page.locator('main').isVisible()).toBe(false)
    release()
    await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
    await expect(page.locator('main')).toBeVisible()
  })
}

test('SSR sends metadata, content and extracted CSS before hydration', async ({ request, browser }) => {
  const response = await request.get('/')
  expect(response.status()).toBe(200)
  const html = await response.text()
  expect(html).toContain('<title>GoFurry - Discover Furry Websites, Communities &amp; Games</title>')
  expect(html).toContain('name="description"')
  expect(html).toContain('name="robots" content="index, follow, max-image-preview:large"')
  expect(html).toContain('name="twitter:card" content="summary_large_image"')
  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)![1])['@graph']
  const site = graph.find((item: { '@type': string }) => item['@type'] === 'WebSite')
  expect(site.creator).toEqual({ '@id': new URL('/#organization', response.url()).href })
  expect(site.publisher).toEqual(site.creator)
  expect(html).toContain('rel="canonical"')
  expect(html).toMatch(/hreflang="en"/i)
  const cssURLs = [...html.matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map((m) => m[1])
  expect(cssURLs.length).toBeGreaterThan(0)
  let css = ''
  for (const url of cssURLs) {
    const asset = await request.get(url)
    expect(asset.status()).toBe(200)
    css += await asset.text()
  }
  expect(css).toMatch(/min-height:\s*100vh/)
  expect(css).toContain('#18191c')
  expect(css).toContain('Inter Variable')
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'light' })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('[aria-labelledby="homepage-title"]')).toHaveCSS('padding-top', '20px')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Start', exact: true })).toHaveAttribute('href', '/start/')
  await expect(page.getByRole('main').getByRole('link', { name: 'Workspace' })).toHaveAttribute('href', '/workspace/')
  await expect(page.getByRole('main').getByRole('link', { name: 'Submit / Feedback' })).toHaveAttribute('href', '/contribute')
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(page.locator('[data-page-dots]')).toHaveCount(0)
  await context.close()
})

test('health probes and direct SSR navigation', async ({ request }) => {
  for (const path of ['/livez', '/readyz']) expect((await request.get(path)).status()).toBe(200)
  expect((await request.get('/status')).status()).toBe(404)
  const missing = await request.get('/does-not-exist')
  expect(missing.status()).toBe(404)
  expect(await missing.text()).toContain('<title>Page not found - GoFurry</title>')
  expect(await missing.text()).not.toMatch(/rel="canonical"|application\/ld\+json|name="robots"/)
  expect(await missing.text()).toMatch(/aria-label="(?:GoFurry footer|GoFurry 页脚)"/)
})

test('information and legal pages publish localized metadata', async ({ request }) => {
  const alternate = 'zh'
  const prefix = '/' + alternate
  const defaultLanguage = 'en'
  const descriptions = {
    '/about': { zh: '了解 GoFurry。我们为 Furry 社群提供内容发现与服务', en: 'Learn about GoFurry, a discovery and services platform' },
    '/contact': { zh: '联系 GoFurry，咨询商务合作', en: 'Contact GoFurry about partnerships, listings and corrections' },
    '/terms': { en: 'These Terms of Service govern', zh: '本服务条款适用于' },
    '/privacy': { en: 'We value your privacy', zh: '我们重视您的隐私' },
    '/legal': { en: 'GoFurry website operator', zh: 'GoFurry 的网站运营主体' },
  } as const
  for (const [path, description] of Object.entries(descriptions)) {
    for (const target of [path, prefix + path]) {
      const response = await request.get(target)
      expect(response.status()).toBe(200)
      const html = await response.text()
      const origin = new URL(response.url()).origin
      const language = target === path ? defaultLanguage : alternate
      expect(response.headers()['x-robots-tag']).toBeUndefined()
      expect(html).toContain('name="robots" content="index, follow, max-image-preview:large"')
      expect(html).toContain(`name="description" content="${description[language]}`)
      expect(html).toContain(`rel="canonical" href="${origin}${target}"`)
      expect(html).toContain(`property="og:url" content="${origin}${target}"`)
      expect(html).toContain(`rel="alternate" hrefLang="${alternate}" href="${origin}${prefix}${path}"`)
      expect(html).toContain(`rel="alternate" hrefLang="${defaultLanguage}" href="${origin}${path}"`)
      expect(html).not.toMatch(/This page is being prepared|此页面的内容正在准备中/)
      if (path === '/terms') expect(html).toContain('id="content-ratings"')
      if (path === '/legal') {
        expect(html).toContain('id="website-operator"')
        expect(html).toContain('id="rights-notices"')
      }
      expect(html).toContain('href="' + target + '"')
      expect(html).not.toContain('data-variant="channel"')
      expect(html).not.toContain('data-advertisement')
      if (target.startsWith(prefix + '/')) expect(html).toContain('<html lang="' + alternate + '"')
    }
  }
  expect((await request.get(prefix)).status()).toBe(200)
  expect((await request.get('/fr/about')).status()).toBe(404)
})

test('legal metadata and document navigation are available without JavaScript', async ({ browser, request }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 780 } })
  const page = await context.newPage()
  for (const prefix of ['', '/zh']) {
    const zh = prefix !== ''
    for (const [path, title, count] of [
      ['/terms', zh ? '服务条款' : 'Terms of Service', 18],
      ['/privacy', zh ? '隐私政策' : 'Privacy Policy', 14],
      ['/legal', zh ? '法律声明' : 'Legal Notice', 8],
    ] as const) {
      const response = await page.goto(prefix + path)
      expect(response?.headers()['x-robots-tag']).toBeUndefined()
      await expect(page.locator('#information-title')).toHaveText('GoFurry ' + title)
      await expect(page.locator('main time')).toHaveAttribute('datetime', '2026-12-22')
      await expect(page.locator('main section[aria-labelledby] > h2')).toHaveCount(count)
      await expect(page.locator('#legal-contents-heading + ol a')).toHaveCount(count)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      if (path === '/legal') {
        await expect(page.locator('#rights-notices-review')).toHaveText(zh ? '7.4 处理流程' : '7.4 Review and Response')
        const email = await page.locator('main a[href^="mailto:contact@librecosta.com?subject="]').first().getAttribute('href')
        expect(new URL(email!).searchParams.get('subject')).toBe(zh ? 'GoFurry 权利通知' : 'GoFurry Rights Notice')
        await expect(page.locator('a[download][href="/License/THIRD_PARTY_NOTICES.txt"]')).toHaveCount(1)
        for (const kind of ['terms', 'privacy']) await expect(page.locator('main a[href="https://accounts.librecosta.com/' + kind + '"]').first()).toBeVisible()
      }
      if (path === '/terms') await expect(page.locator('#content-ratings + h3')).toContainText('4.1')
    }
  }
  for (const file of ['gofurry.txt', 'tuneshape-scroll-gauge.txt', 'THIRD_PARTY_NOTICES.txt']) {
    const res = await request.get('/License/' + file)
    expect(res.status()).toBe(200)
    const content = await res.text()
    expect(content).toMatch(/copyright/i)
    if (file === 'THIRD_PARTY_NOTICES.txt') {
      expect(content).toContain('@jsquash/webp@')
      expect(content).toContain('react-dom@')
      expect(content).not.toContain('License text missing')
    }
  }
  await context.close()
})

test('retired advertising URLs use the normal missing page in both languages', async ({ request }) => {
  for (const path of ['/advertising', '/zh/advertising', '/en/advertising']) {
    const response = await request.get(path)
    expect(response.status()).toBe(404)
    expect(await response.text()).not.toMatch(/rel="canonical"|hrefLang=|advertising-contact|advertising-placements/i)
  }
})

test('Main shell keeps compact header gutters and closes the ecosystem at the mobile breakpoint', async ({ page }) => {
  await page.route('**/api/v1/me', r => r.fulfill({ json: { authenticated: false } }))
  await page.goto('/zh/terms')
  await page.getByRole('button', { name: '知道了' }).click()
  const header = page.getByRole('banner')
  const home = header.getByRole('link', { name: '首页' })
  const menu = header.getByRole('tablist')
  const start = header.getByRole('link', { name: '起始页' })
  for (const width of [1920, 1440, 1200, 1024, 768, 767, 390]) {
    await page.setViewportSize({ width, height: 860 })
    const main = await page.locator('main > div').boundingBox()
    expect(main!.width).toBe(Math.min(1200, width))
    const gutter = Math.max(16, Math.min(32, width * 0.03))
    const left = main!.x + gutter
    const logo = header.getByRole('img', { name: 'GoFurry', exact: true })
    expect((await logo.boundingBox())!.x).toBeCloseTo(main!.x + 6, 0)
    await expect(header.locator(':scope > div').first()).toHaveCSS('padding-right', width >= 768 ? '12px' : '16px')
    const footerLogo = page.getByRole('contentinfo').getByRole('img', { name: 'GoFurry', exact: true })
    expect((await footerLogo.boundingBox())!.x).toBeCloseTo(left, 0)
    const owner = await page.getByRole('contentinfo').getByRole('link', { name: 'LibreCosta' }).boundingBox()
    expect(owner!.x + owner!.width).toBeCloseTo(width - left, 0)
    if (width >= 768) await expect(start).toBeVisible()
    else await expect(start).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await page.setViewportSize({ width: 1440, height: 860 })
  await home.press('ArrowDown')
  await expect(menu.getByRole('tab', { name: '网站' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  const links = header.getByRole('tabpanel').getByRole('link')
  await expect(links).toHaveCount(6)
  await expect(links.nth(2)).toHaveAttribute('href', '/zh/games/rankings')
  await page.keyboard.press('ArrowDown')
  await expect(links).toHaveCount(3)
  await expect(links.nth(1)).toHaveAttribute('href', '/workspace/')
  await page.setViewportSize({ width: 767, height: 860 })
  await expect(menu).toHaveCount(0)
  await expect(home).toBeFocused()
  await home.press('ArrowDown')
  await expect(home).not.toHaveAttribute('aria-keyshortcuts')
  await expect(menu).toHaveCount(0)
  await page.setViewportSize({ width: 768, height: 860 })
  await home.hover()
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(home).toBeFocused()
  await expect(menu).toHaveCount(0)
})

test('contribution choices center between header and footer even when stacked', async ({ page }) => {
  await page.goto('/zh/contribute')
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 960 })
    const main = await page.locator('main').boundingBox()
    const cards = page.locator('main nav > a')
    const first = await cards.first().boundingBox()
    const last = await cards.last().boundingBox()
    expect(first!.x + last!.x + last!.width).toBeCloseTo(width, 0)
    expect(first!.y + last!.y + last!.height).toBeCloseTo(2 * main!.y + main!.height, 0)
  }
})

test('footer attribution stays clear of the document gauge', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 760 })
  await page.goto('/terms')
  await page.getByRole('button', { name: 'Got it' }).click()
  const owner = page.getByRole('contentinfo').getByRole('link', { name: 'LibreCosta' })
  const gauge = page.getByRole('slider', { name: 'Page scroll progress' })
  await expect(gauge).toBeVisible()
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 760 })
    if (width === 1440) {
      await gauge.press('End')
      await expect(gauge).toHaveAttribute('aria-valuenow', '100')
      const footer = await page.locator('footer').boundingBox()
      const box = await gauge.boundingBox()
      expect(box!.y + box!.height).toBeLessThan(footer!.y)
    } else {
      await expect(gauge).toBeHidden()
      await owner.scrollIntoViewIfNeeded()
    }
    const link = await owner.boundingBox()
    await owner.click({ trial: true, position: { x: link!.width - 4, y: link!.height / 2 } })
  }
})

test('contact connects each topic to the official mailbox and shares community links with the footer', async ({ page, context }) => {

  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const email = 'contact@librecosta.com'
  const social = [
    ['GitHub', 'https://github.com/librecosta/gofurry'],
    ['QQ', 'https://qm.qq.com/q/EBtWC3DH5C'],
    ['Telegram', 'https://t.me/GoFurryOfficial'],
    ['X', 'https://x.com/LibreCostaHQ'],
  ] as const
  for (const text of [
    {
      prefix: '', title: 'Contact', official: 'Official contact email', copy: 'Copy email address',
      copied: 'Email address copied', send: 'Send email', topicHeading: 'Contact topics',
      community: 'Community & social media', footer: 'GoFurry community',
      topics: [
        ['Business Inquiries', 'GoFurry Business Inquiry'], ['Listings & Corrections', 'GoFurry Content Feedback'],
        ['Technical Feedback', 'GoFurry Technical Feedback'], ['Copyright & Privacy', 'GoFurry Copyright & Privacy Inquiry'],
      ],
    },
    {
      prefix: '/zh', title: '联系我们', official: '官方联系邮箱', copy: '复制邮箱地址',
      copied: '邮箱地址已复制', send: '发送邮件', topicHeading: '联系事项',
      community: '社区与社交媒体', footer: 'GoFurry 社区',
      topics: [
        ['商务合作', 'GoFurry 商务合作'], ['内容收录与纠错', 'GoFurry 内容反馈'],
        ['技术反馈', 'GoFurry 技术反馈'], ['版权与隐私', 'GoFurry 版权与隐私'],
      ],
    },
  ]) {
    await page.goto(text.prefix + '/contact')
    const main = page.getByRole('main')
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(text.title)
    const official = main.getByRole('region', { name: text.official })
    const address = official.getByText(email, { exact: true })
    await expect(address).toBeVisible()
    await expect(official.getByRole('link', { name: text.send })).toHaveAttribute('href', 'mailto:' + email)
    const before = await official.boundingBox()
    await page.evaluate(() => navigator.clipboard.writeText(''))
    const copyButton = official.getByRole('button', { name: text.copy })
    await copyButton.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText(text.copied, { exact: true })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(email)
    expect((await official.boundingBox())?.height).toBe(before?.height)

    const topics = main.getByRole('region', { name: text.topicHeading })
    await expect(topics.getByRole('article')).toHaveCount(4)
    for (const [title, subject] of text.topics) {
      const topic = topics.getByRole('article', { name: title })
      await expect(topic.getByRole('link', { name: `${text.send} (${title})` })).toHaveAttribute(
        'href', `mailto:${email}?subject=${encodeURIComponent(subject)}`,
      )
    }
    await expect(page.locator('a[href$="/advertising"]')).toHaveCount(0)

    const community = main.getByRole('region', { name: text.community })
    const footer = page.getByRole('contentinfo').getByRole('navigation', { name: text.footer })
    await expect(community.getByRole('link')).toHaveCount(4)
    await expect(footer.getByRole('link')).toHaveCount(4)
    for (const [label, href] of social) {
      await expect(community.getByRole('link').filter({ hasText: label })).toHaveAttribute('href', href)
      await expect(footer.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', href)
    }
    await expect(community.getByRole('link', { name: 'X LibreCosta HQ' })).toBeVisible()
  }
})

test('information navigation and About product destinations work in both languages', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  const englishPrefix = ''
  const domain = 'com'
  await page.goto(englishPrefix + '/about')
  const main = page.getByRole('main')
  const nav = main.getByRole('navigation', { name: 'Information and legal' })

  await expect(nav.getByRole('link')).toHaveCount(7)
  await expect(nav.getByRole('link', { name: 'Announcements' })).toHaveAttribute('href', '/announcements')
  await expect(nav.getByRole('link', { name: 'Help & feedback' })).toHaveAttribute('href', '/support')
  await expect(nav.getByRole('link', { name: 'User Guide' })).toHaveCount(0)
  await expect(page.locator('footer').getByRole('link', { name: 'User Guide' }))
    .toHaveAttribute('href', '/workspace/guide/workspace/introduction/')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('About')
  const milestones = main.locator('[aria-labelledby="about-story"] ol')
  await expect(milestones.locator('time')).toHaveText(['2025.10.01', '2026.05.16', '2026.10.10', '2026.12.12'])
  await expect(milestones.getByRole('heading').last()).toHaveText('GoFurry Goes Global')
  await expect(main.getByRole('img', { name: 'GoFurry' })).toBeVisible()
  await expect(main.getByRole('heading', { name: 'Explore the Furry World.' })).toBeVisible()
  for (const [name, path] of [
    [/^Sites Discover/, '/sites'], [/^Games Explore/, '/games'], [/^Start Make your/, '/start/'],
    ['Sites Yearbook', '/sites/yearbook'], ['Games Yearbook', '/games/yearbook'],
  ] as const) {
    await expect(main.getByRole('link', { name })).toHaveAttribute('href', englishPrefix + path)
  }
  await expect(main.getByRole('link', { name: 'LibreCosta' })).toHaveAttribute('href', `https://librecosta.${domain}/`)
  await expect(main.getByRole('link', { name: /^Tool4Furry A browser-based/ })).toHaveAttribute('href', `https://tool4furry.${domain}/`)

  for (const [name, path] of [
    ['About', '/about'], ['Contact', '/contact'],
    ['Terms of Service', '/terms'], ['Privacy Policy', '/privacy'], ['Legal Notice', '/legal'],
  ]) {
    const link = nav.getByRole('link', { name, exact: true })
    await expect(page.getByRole('contentinfo').getByRole('link', { name, exact: true })).toHaveAttribute('href', englishPrefix + path)
    await link.click()
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(['/terms', '/privacy', '/legal'].includes(path) ? 'GoFurry ' + name : name)
    await expect(main.locator(':scope > div')).toHaveCSS('width', '1200px')
    await expect(main.locator('article[aria-labelledby="information-title"]')).toHaveCSS('border-inline-start-width', '1px')
    if (['/terms', '/privacy', '/legal'].includes(path)) {
      const body = await main.locator('section[aria-labelledby]').first().boundingBox()
      const title = await main.locator('#information-title').boundingBox()
      expect(body!.width).toBeCloseTo(title!.width, 0)
    }
    await expect(nav).toHaveCSS('width', '208px')
    await expect(link).toHaveAttribute('aria-current', 'page')
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1)
  }

  const chinesePrefix = englishPrefix ? '' : '/zh'
  await page.goto(chinesePrefix + '/sites')
  await page.getByRole('contentinfo').getByRole('link', { name: '关于我们' }).click()
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('关于我们')
  await expect(milestones.getByRole('heading').last()).toHaveText('GoFurry 国际站上线')
  await expect(main.getByRole('navigation', { name: '信息与法律' }).getByRole('link', { name: '关于我们' }))
    .toHaveAttribute('aria-current', 'page')
  await expect(main.getByRole('link', { name: '游戏年鉴' })).toHaveAttribute('href', chinesePrefix + '/games/yearbook')
  await expect(main.getByRole('link', { name: /^Tool4Furry 面向 Furry 创作者/ })).toHaveAttribute('href', `https://tool4furry.${domain}/`)
})

test('production excludes the Gallery and section deep links', async ({ request }) => {
  for (const path of ['/about', '/start']) {
    const page = await request.get(path)
    expect(page.status()).toBe(200)
    expect(await page.text()).not.toMatch(/Faolan Grey|data-gallery-section|aria-label="User menu"/)
  }
  for (const path of [
    '/start/lab/ui/?section=account', '/lab/ui/', '/lab/ui/main?section=account', '/lab/ui/start?section=account', '/lab/ui/start?section=overlays', '/lab/ui/main?section=inputs',
    '/lab/ui/main?section=choices', '/lab/ui/main?section=navigation',
    '/lab/ui/main?section=overlays', '/lab/ui/main?section=feedback',
    '/lab/ui/main?section=reviews', '/lab/ui/main?section=steam-rankings', '/lab/ui/main?section=editorial', '/lab/ui/main?section=media', '/lab/ui/main?section=data-display',
    '/lab/ui/main?section=reading', '/lab/ui/main?section=layouts', '/lab/ui/main?section=avatars',
  ]) {
    expect((await request.get(path)).status()).toBe(404)
  }
})

test('public search renders the requested language and only accepts a keyword and locale for suggestions', async ({ request }) => {
  const page = await request.get('/search?q=Fox')
  expect(page.status()).toBe(200)
  expect(await page.text()).toContain('<title>Search results - GoFurry</title>')
  expect(page.headers()['x-robots-tag']).toBeUndefined()
  expect(await page.text()).toContain('name="robots" content="noindex, follow"')
  expect((await request.get('/fr/search')).status()).toBe(404)
  expect((await request.get('/search/suggestions?locale=fr&q=fox')).status()).toBe(400)
  expect((await request.get('/search/suggestions?locale=en&q=fox&mode=NSFW')).status()).toBe(400)
})
