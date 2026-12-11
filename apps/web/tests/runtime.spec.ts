import { test, expect } from '@playwright/test'

test('SSR sends metadata, content and extracted CSS before hydration', async ({ request, browser }) => {
  const response = await request.get('/')
  expect(response.status()).toBe(200)
  const html = await response.text()
  expect(html).toContain('<title>GoFurry</title>')
  expect(html).toContain('name="description"')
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
  await expect(page.getByRole('main').getByRole('link', { name: /GoFurry Start/ })).toHaveCount(1)
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(page.locator('[data-page-dots]')).toHaveCount(0)
  await context.close()
})

test('health probes and direct SSR navigation', async ({ request }) => {
  for (const path of ['/livez', '/readyz']) expect((await request.get(path)).status()).toBe(200)
  expect((await request.get('/status')).status()).toBe(404)
  const missing = await request.get('/does-not-exist')
  expect(missing.status()).toBe(404)
  expect(await missing.text()).toMatch(/aria-label="(?:GoFurry footer|GoFurry 页脚)"/)
})

test('information pages publish localized metadata and keep review drafts out of search', async ({ request }) => {
  const alternate = process.env.WEB_REGION === 'INTL' ? 'zh' : 'en'
  const prefix = '/' + alternate
  const defaultLanguage = alternate === 'en' ? 'zh' : 'en'
  const descriptions = {
    '/about': { zh: '了解 GoFurry。我们为 Furry 社群提供内容发现与服务', en: 'Learn about GoFurry, a discovery and services platform' },
    '/advertising': { zh: 'GoFurry 面向 Furry 创作者、游戏开发者、社区及相关品牌提供广告与赞助合作', en: 'GoFurry offers display advertising and sponsorships for the furry community' },
    '/contact': { zh: '联系 GoFurry，咨询商务合作', en: 'Contact GoFurry about partnerships, listings and corrections' },
    '/terms': { zh: 'GoFurry 服务条款拟定稿', en: 'Draft GoFurry terms of service' },
    '/privacy': { zh: 'GoFurry 隐私政策草稿', en: 'Draft GoFurry privacy policy' },
    '/legal': { zh: 'GoFurry 法律声明拟定稿', en: 'Draft GoFurry legal notice' },
  } as const
  for (const [path, description] of Object.entries(descriptions)) {
    for (const target of [path, prefix + path]) {
      const response = await request.get(target)
      expect(response.status()).toBe(200)
      const html = await response.text()
      if (path === '/terms' || path === '/privacy' || path === '/legal') {
        expect(response.headers()['x-robots-tag']).toBe('noindex')
        expect(html).toContain('name="robots" content="noindex"')
      } else {
        expect(response.headers()['x-robots-tag']).toBeUndefined()
        expect(html).not.toContain('name="robots" content="noindex"')
      }
      const origin = new URL(response.url()).origin
      const language = target === path ? defaultLanguage : alternate
      expect(html).toContain(`name="description" content="${description[language]}`)
      expect(html).toContain(`rel="canonical" href="${origin}${target}"`)
      expect(html).toContain(`rel="alternate" hrefLang="${alternate}" href="${origin}${prefix}${path}"`)
      expect(html).toContain(`rel="alternate" hrefLang="${defaultLanguage}" href="${origin}${path}"`)
      expect(html).not.toMatch(/This page is being prepared|此页面的内容正在准备中/)
      if (path === '/legal') {
        expect(html).toContain('id="website-operator"')
        expect(html).toContain('id="rights-notices"')
        expect(html).toContain('/weather/LICENSE.txt')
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

test('terms draft links to sixteen localized sections and follows the deployment content rules', async ({ page }) => {
  const international = process.env.WEB_REGION === 'INTL'
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const text of [
    {
      prefix: international ? '' : '/en', contents: 'Contents', title: 'Terms of Service', draft: 'Draft pending legal review, for development review only.',
      ratings: 'Content Ratings and Regional Restrictions', advertising: 'Advertising', contact: 'Contact', contactHeading: '16. Changes and General Provisions',
      regionalRule: international ? 'The international site uses SFW content mode by default.' : 'The Chinese site provides only content eligible for public display in that region and does not offer an NSFW content mode.',
    },
    {
      prefix: international ? '/zh' : '', contents: '目录', title: '服务条款', draft: '待正式法律审阅的拟定稿，仅供开发验收。',
      ratings: '内容分级与区域限制', advertising: '广告合作', contact: '联系我们', contactHeading: '16. 条款更新及其他约定',
      regionalRule: international ? '国际站默认采用 SFW 内容模式。' : '国内站仅提供符合其公开展示要求的内容，不提供 NSFW 内容模式。',
    },
  ]) {
    const path = text.prefix + '/terms'
    const response = await page.goto(path)
    expect(response?.headers()['x-robots-tag']).toBe('noindex')
    const main = page.getByRole('main')
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(text.title)
    await expect(main.getByText(text.draft, { exact: true })).toBeVisible()
    await expect(main.locator('time')).toHaveAttribute('datetime', '2026-12-11')
    const contents = main.getByRole('navigation', { name: text.contents })
    const entries = contents.getByRole('link')
    await expect(entries).toHaveCount(16)
    const targets = ['service-scope', 'use-of-services', 'content-ratings', 'acceptable-use', 'automated-access',
      'listings', 'information-accuracy', 'third-party-services', 'advertising-and-sponsorship', 'intellectual-property',
      'infringement-notices', 'privacy', 'service-availability', 'liability', 'disputes', 'updates-and-contact']
    for (const [index, id] of targets.entries()) {
      await expect(entries.nth(index)).toHaveAttribute('href', path + '#' + id)
      await expect(main.locator('h2#' + id)).toHaveText(new RegExp(`^${index + 1}\\. `))
    }
    await contents.getByRole('link', { name: text.ratings }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(path + '#content-ratings$'))
    const listings = main.getByRole('region', { name: '3. ' + text.ratings })
    await expect(listings.getByRole('heading')).toBeFocused()
    await expect(listings.getByRole('heading')).toBeInViewport()
    await expect(listings).toContainText(text.regionalRule)
    await expect(main.locator('#intellectual-property').locator('..').getByRole('link'))
      .toHaveAttribute('href', 'https://github.com/librecosta/gofurry/blob/develop/LICENSE')
    await expect(main.locator('#privacy').locator('..').getByRole('link')).toHaveAttribute('href', text.prefix + '/privacy')

    await expect(main.locator('#advertising-and-sponsorship').locator('..').getByRole('link', { name: text.advertising }))
      .toHaveAttribute('href', text.prefix + '/advertising')
    await page.goto(path + '#updates-and-contact')
    await expect(main.getByRole('heading', { name: text.contactHeading })).toBeInViewport()
    const contact = main.getByRole('region', { name: text.contactHeading })
    await expect(contact.getByRole('link', { name: text.contact, exact: true })).toHaveAttribute('href', text.prefix + '/contact')
    await expect(contact.getByRole('link', { name: 'contact@librecosta.com' })).toHaveAttribute('href', 'mailto:contact@librecosta.com')
  }
})

test('privacy draft offers localized sections, accessible tables and region-specific storage', async ({ page }) => {
  const international = process.env.WEB_REGION === 'INTL'
  const screenshots = process.env.PRIVACY_SCREENSHOTS
  for (const [locale, mobile] of [['zh', false], ['en', true]] as const) {
    const zh = locale === 'zh'
    const prefix = (international ? 'en' : 'zh') === locale ? '' : '/' + locale
    const path = prefix + '/privacy'
    await page.setViewportSize(mobile ? { width: 360, height: 780 } : { width: 1440, height: 1000 })
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: mobile ? 'dark' : 'light' })
    await page.goto(path)
    const main = page.getByRole('main')
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(zh ? '隐私政策' : 'Privacy Policy')
    await expect(main.locator('time')).toHaveAttribute('datetime', '2026-12-11')
    const entries = main.getByRole('navigation', { name: zh ? '目录' : 'Contents' }).getByRole('link')
    const targets = ['scope', 'information', 'use', 'storage', 'third-parties', 'statistics', 'sharing',
      'retention', 'rights', 'children', 'changes']
    await expect(entries).toHaveCount(targets.length)
    for (const [index, id] of targets.entries()) {
      await expect(entries.nth(index)).toHaveAttribute('href', path + '#' + id)
      await expect(main.locator('h2#' + id)).toHaveText(new RegExp(`^${index + 1}\\. `))
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(mobile ? 360 : 1440)
    if (screenshots) await page.screenshot({ path: `${screenshots}/${process.env.WEB_REGION}-${locale}-overview.png` })

    await entries.nth(3).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(path + '#storage$'))
    await expect(main.locator('h2#storage')).toBeFocused()
    const storage = main.getByRole('table', { name: zh ? '浏览器存储清单' : 'Browser storage' })
    await expect(storage.getByRole('row')).toHaveCount(international ? 8 : 6)
    await expect(storage.getByText('IndexedDB', { exact: true })).toBeVisible()
    await expect(storage.getByRole('row', { name: /NSFW/ })).toHaveCount(international ? 1 : 0)
    if (mobile) {
      const viewport = main.getByRole('region', { name: 'Browser storage', exact: true })
      expect(await viewport.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0)
      await page.setViewportSize({ width: 320, height: 780 })
      await viewport.focus()
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => viewport.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
      await page.setViewportSize({ width: 360, height: 780 })
    }
    if (screenshots) await page.screenshot({ path: `${screenshots}/${process.env.WEB_REGION}-${locale}-storage.png` })
    const vendors = main.getByRole('table', { name: zh ? '第三方服务及数据流' : 'Third-party services and data flows' })
    await expect(vendors.getByRole('row')).toHaveCount(6)
    await expect(vendors.getByRole('row', { name: /DuckDuckGo/ }).getByRole('link')).toHaveAttribute('href', 'https://duckduckgo.com/privacy')
    const changes = main.locator('#changes').locator('..')
    await expect(changes.getByRole('link', { name: 'contact@librecosta.com' })).toHaveAttribute('href', 'mailto:contact@librecosta.com')
    await expect(changes.getByRole('link', { name: zh ? '联系我们' : 'Contact', exact: true })).toHaveAttribute('href', prefix + '/contact')
    await expect(changes.getByRole('link', { name: /Terms of Service|服务条款/ })).toHaveAttribute('href', prefix + '/terms')
  }
})

test('advertising previews show the live placement formats without requesting or tracking ads', async ({ page }) => {
  const englishPrefix = process.env.WEB_REGION === 'INTL' ? '' : '/en'
  const requests: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/v1/advertising')) requests.push(request.url())
  })
  await page.goto(englishPrefix + '/advertising')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Advertising')
  const panel = main.getByRole('tabpanel')
  const dimensions = panel.locator('dd')
  const portrait = '800 × 1000 px · 4:5'
  const compact = '1080 × 360 px · 3:1'
  const wide = '1200 × 300 px · 4:1'
  await expect(dimensions).toHaveText([portrait, compact])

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
  await choose('Games Showcase')
  await expect(panel.getByText(/Games Overview showcase/)).toBeVisible()
  await expect(dimensions).toHaveText([wide])
  await expect(main.locator('[data-advertisement], iframe')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('advertising jumps to business inquiries and copies the email address in both languages', async ({ page, context }) => {
  const international = process.env.WEB_REGION === 'INTL'
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const email = 'contact@librecosta.com'
  for (const { path, action, title, copyButton, copied, send, subject } of [
    {
      path: (international ? '' : '/en') + '/advertising', action: 'Get in touch', title: 'Work with GoFurry',
      copyButton: 'Copy email address', copied: 'Email address copied', send: 'Send email', subject: 'GoFurry Advertising Inquiry',
    },
    {
      path: (international ? '/zh' : '') + '/advertising', action: '联系合作', title: '与 GoFurry 合作',
      copyButton: '复制邮箱地址', copied: '邮箱地址已复制', send: '发送邮件', subject: 'GoFurry 广告合作',
    },
  ]) {
    await page.goto(path)
    const main = page.getByRole('main')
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

test('contact connects each topic to the official mailbox and shares regional community links with the footer', async ({ page, context }) => {
  const international = process.env.WEB_REGION === 'INTL'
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
      prefix: international ? '' : '/en', title: 'Contact', official: 'Official contact email', copy: 'Copy email address',
      copied: 'Email address copied', send: 'Send email', advertising: 'Advertising', topicHeading: 'Contact topics',
      community: 'Community & social media', footer: 'GoFurry community',
      topics: [
        ['Business Inquiries', 'GoFurry Business Inquiry'], ['Listings & Corrections', 'GoFurry Content Feedback'],
        ['Technical Feedback', 'GoFurry Technical Feedback'], ['Copyright & Privacy', 'GoFurry Copyright & Privacy Inquiry'],
      ],
    },
    {
      prefix: international ? '/zh' : '', title: '联系我们', official: '官方联系邮箱', copy: '复制邮箱地址',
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
    await expect(community.getByRole('link')).toHaveCount(international ? 4 : 2)
    await expect(footer.getByRole('link')).toHaveCount(international ? 4 : 2)
    for (const [label, href] of international ? social : social.slice(0, 2)) {
      await expect(community.getByRole('link').filter({ hasText: label })).toHaveAttribute('href', href)
      await expect(footer.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', href)
    }
    if (international) await expect(community.getByRole('link', { name: 'X LibreCosta HQ' })).toBeVisible()
  }
})

test('information navigation and About product destinations work in both languages', async ({ page }) => {
  const international = process.env.WEB_REGION === 'INTL'
  const englishPrefix = international ? '' : '/en'
  const domain = international ? 'com' : 'cn'
  await page.goto(englishPrefix + '/about')
  const main = page.getByRole('main')
  const nav = main.getByRole('navigation', { name: 'Information and legal' })

  await expect(nav.getByRole('link')).toHaveCount(6)
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('About')
  await expect(main.getByRole('img', { name: 'GoFurry' })).toBeVisible()
  await expect(main.getByRole('heading', { name: 'Explore the Furry World.' })).toBeVisible()
  for (const [name, path] of [
    [/^Sites Discover/, '/sites'], [/^Games Explore/, '/games'], [/^Start Make your/, '/start'],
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
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(name)
    await expect(link).toHaveAttribute('aria-current', 'page')
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1)
  }

  const chinesePrefix = englishPrefix ? '' : '/zh'
  await page.goto(chinesePrefix + '/sites')
  await page.getByRole('contentinfo').getByRole('link', { name: '关于我们' }).click()
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('关于我们')
  await expect(main.getByRole('navigation', { name: '信息与法律' }).getByRole('link', { name: '关于我们' }))
    .toHaveAttribute('aria-current', 'page')
  await expect(main.getByRole('link', { name: '游戏年鉴' })).toHaveAttribute('href', chinesePrefix + '/games/yearbook')
  await expect(main.getByRole('link', { name: /^Tool4Furry 面向 Furry 创作者/ })).toHaveAttribute('href', `https://tool4furry.${domain}/`)
})

test('About shows the approved milestones in a horizontal or vertical timeline', async ({ page }) => {
  const englishPrefix = process.env.WEB_REGION === 'INTL' ? '' : '/en'
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(englishPrefix + '/about')
  const principles = page.getByRole('region', { name: 'Discovery & Archive' })
  await expect(principles.getByRole('heading', { level: 3 })).toHaveText([
    'Discover more works and communities', 'Document an evolving ecosystem',
  ])
  const dates = page.getByRole('region', { name: 'Our Story' }).locator('time')
  await expect(dates).toHaveText(['2025.10.01', '2026.05.16', '2026.10.10'])
  for (const [index, date] of ['2025-10-01', '2026-05-16', '2026-10-10'].entries()) {
    await expect(dates.nth(index)).toHaveAttribute('datetime', date)
  }
  const desktop = await dates.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top))
  expect(desktop[0]).toBe(desktop[2])

  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => dates.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top)))
    .not.toEqual(desktop)
  const mobile = await dates.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top))
  expect(mobile[0]).toBeLessThan(mobile[1])
  expect(mobile[1]).toBeLessThan(mobile[2])
})

test('production excludes the Gallery and section deep links', async ({ request }) => {
  for (const path of [
    '/lab/ui/', '/lab/ui/start?section=overlays', '/lab/ui/main?section=inputs',
    '/lab/ui/main?section=choices', '/lab/ui/main?section=navigation',
    '/lab/ui/main?section=overlays', '/lab/ui/main?section=feedback',
    '/lab/ui/main?section=editorial', '/lab/ui/main?section=media', '/lab/ui/main?section=data-display',
    '/lab/ui/main?section=reading', '/lab/ui/main?section=layouts',
  ]) {
    expect((await request.get(path)).status()).toBe(404)
  }
})

test('public search renders the requested language and only accepts a keyword and locale for suggestions', async ({ request }) => {
  const page = await request.get(process.env.WEB_REGION === 'INTL' ? '/search' : '/en/search')
  expect(page.status()).toBe(200)
  expect(await page.text()).toContain('<title>Search results · GoFurry</title>')
  expect(page.headers()['x-robots-tag']).toBe('noindex, follow')
  expect((await request.get('/fr/search')).status()).toBe(404)
  expect((await request.get('/search/suggestions?locale=fr&q=fox')).status()).toBe(400)
  expect((await request.get('/search/suggestions?locale=en&q=fox&mode=NSFW')).status()).toBe(400)
})

test('the document gauge follows native scrolling and stays scoped to the main site', async ({ page }) => {
  await page.goto('/legal')
  const gauge = page.locator('[data-document-scroll-gauge]')
  await expect(gauge).toHaveCount(1)
  const article = page.locator('article[aria-labelledby="information-title"]')
  await article.evaluate(element => element.setAttribute('hidden', ''))
  await expect(gauge).toBeHidden()

  await article.evaluate(element => element.removeAttribute('hidden'))
  await expect(gauge).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('scrollbar-width', 'none')
  await gauge.press('End')
  await expect(gauge).toHaveAttribute('aria-valuenow', '100')
  expect(await page.evaluate(() => Math.abs(window.scrollY - (document.documentElement.scrollHeight - window.innerHeight)))).toBeLessThan(2)
  await gauge.press('Home')
  await expect(gauge).toHaveAttribute('aria-valuenow', '0')

  await page.goto('/start')
  await expect(page.locator('html')).toHaveAttribute('data-product', 'start')
  await expect(gauge).toHaveCount(0)
})
