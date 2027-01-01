import { test, expect, type Page } from '@playwright/test'
import { mainContentEndpoint } from '../src/content-preference'
import { setContentMode } from './content-confirmation'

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
    '/advertising': { zh: 'GoFurry 面向 Furry 创作者、游戏开发者、社区及相关品牌提供广告与赞助合作', en: 'GoFurry offers display advertising and sponsorships for the furry community' },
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

test('advertising previews show the live placement formats without requesting or tracking ads', async ({ page }) => {
  const englishPrefix = ''
  const requests: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/v1/advertising')) requests.push(request.url())
  })
  await page.goto(englishPrefix + '/advertising')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Advertising')
  const panel = main.getByRole('tabpanel')
  const dimensions = panel.locator('dd')
  const compact = '1080 × 360 px · 3:1'
  const wide = '1200 × 300 px · 4:1'
  await expect(main.getByRole('tab', { name: 'Home display' })).toHaveCount(0)

  const picker = main.getByRole('combobox', { name: 'Preview placement' })
  const choose = async (name: string) => {
    await picker.click()
    await page.getByRole('option', { name, exact: true }).click()
  }

  await main.getByRole('tab', { name: 'Sites channel' }).click()
  await expect(dimensions).toHaveText([compact, wide])
  await choose('Sites Overview')
  await expect(dimensions).toHaveText([compact])
  await choose('Site Profile')
  await expect(dimensions).toHaveText([compact, wide])
  await choose('Individual Site Yearbook')
  await expect(panel.getByText(/individual site yearbook rail/)).toBeVisible()
  await expect(dimensions).toHaveText([compact, wide])

  await main.getByRole('tab', { name: 'Games channel' }).click()
  await expect(dimensions).toHaveText([compact, wide])
  await choose('Games Overview rail')
  await expect(dimensions).toHaveText([compact])
  await choose('Game Profile')
  await expect(dimensions).toHaveText([compact, wide])

  await main.getByRole('tab', { name: 'Sponsored content' }).click()
  await expect(panel.getByText('Sponsored', { exact: true })).toBeVisible()
  await expect(dimensions).toHaveText([wide])
  await expect(picker).toHaveCount(0)
  await expect(panel.getByText(/Games Overview showcase/)).toBeVisible()
  await expect(dimensions).toHaveText([wide])
  await expect(main.locator('[data-advertisement], iframe')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('advertising jumps to business inquiries and copies the email address in both languages', async ({ page, context }) => {

  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const email = 'contact@librecosta.com'
  for (const { path, action, title, copyButton, copied, send, subject } of [
    {
      path: ('') + '/advertising', action: 'Get in touch', title: 'Work with GoFurry',
      copyButton: 'Copy email address', copied: 'Email address copied', send: 'Send email', subject: 'GoFurry Advertising Inquiry',
    },
    {
      path: ('/zh') + '/advertising', action: '联系合作', title: '与 GoFurry 合作',
      copyButton: '复制邮箱地址', copied: '邮箱地址已复制', send: '发送邮件', subject: 'GoFurry 广告合作',
    },
  ]) {
    await page.goto(path)
    const main = page.getByRole('main')
    await expect(main.getByText(path.startsWith('/zh') ? '面向国际 Furry 社群' : 'International Audience', { exact: true })).toBeVisible()
    await expect(main).not.toContainText(/Regional Reach|Preferred regions|国内站|双区域/)
    const contact = main.getByRole('region', { name: title })
    const jump = main.getByRole('link', { name: action })
    await expect(jump).toHaveAttribute('href', path + '#advertising-contact')
    await jump.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(path + '#advertising-contact$'))
    await expect(contact.getByRole('heading', { name: title })).toBeInViewport()
    await expect(contact).toBeFocused()

    const mailto = `mailto:${email}?subject=${encodeURIComponent(subject)}`
    const address = contact.getByRole('link', { name: email })
    await expect(address).toHaveAttribute('href', mailto)
    await expect(contact.getByRole('link', { name: send })).toHaveAttribute('href', mailto)
    await page.evaluate(() => navigator.clipboard.writeText(''))
    await page.keyboard.press('Tab')
    await expect(address).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(contact.getByRole('button', { name: copyButton })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByText(copied, { exact: true })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(email)
  }
})

test('footer attribution stays clear of the document gauge', async ({ page }) => {
  await page.goto('/terms')
  await page.getByRole('button', { name: 'Got it' }).click()
  const owner = page.getByRole('contentinfo').getByRole('link', { name: 'LibreCosta' })
  const gauge = page.getByRole('slider', { name: 'Page scroll progress' })
  await expect(gauge).toBeVisible()
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 760 })
    await gauge.press('End')
    await expect(gauge).toHaveAttribute('aria-valuenow', '100')
    const link = await owner.boundingBox()
    const percent = await gauge.getByText('100%').boundingBox()
    expect(link!.x + link!.width).toBeLessThan(percent!.x)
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
      copied: 'Email address copied', send: 'Send email', advertising: 'Advertising', topicHeading: 'Contact topics',
      community: 'Community & social media', footer: 'GoFurry community',
      topics: [
        ['Business Inquiries', 'GoFurry Business Inquiry'], ['Listings & Corrections', 'GoFurry Content Feedback'],
        ['Technical Feedback', 'GoFurry Technical Feedback'], ['Copyright & Privacy', 'GoFurry Copyright & Privacy Inquiry'],
      ],
    },
    {
      prefix: '/zh', title: '联系我们', official: '官方联系邮箱', copy: '复制邮箱地址',
      copied: '邮箱地址已复制', send: '发送邮件', advertising: '广告合作', topicHeading: '联系事项',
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
    await expect(topics.getByRole('article', { name: text.topics[0][0] }).getByRole('link', { name: text.advertising }))
      .toHaveAttribute('href', text.prefix + '/advertising')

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

  const englishPrefix = ''
  const domain = 'com'
  await page.goto(englishPrefix + '/about')
  const main = page.getByRole('main')
  const nav = main.getByRole('navigation', { name: 'Information and legal' })

  await expect(nav.getByRole('link')).toHaveCount(8)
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
    ['About', '/about'], ['Advertising', '/advertising'], ['Contact', '/contact'],
    ['Terms of Service', '/terms'], ['Privacy Policy', '/privacy'], ['Legal Notice', '/legal'],
  ]) {
    const link = nav.getByRole('link', { name, exact: true })
    await expect(page.getByRole('contentinfo').getByRole('link', { name, exact: true })).toHaveAttribute('href', englishPrefix + path)
    await link.click()
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(['/terms', '/privacy', '/legal'].includes(path) ? 'GoFurry ' + name : name)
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
    '/lab/ui/main?section=editorial', '/lab/ui/main?section=media', '/lab/ui/main?section=data-display',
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
