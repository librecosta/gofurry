import { expect, test } from '@playwright/test'
import { articles, guideTitle, introduction } from '../../workspace/src/features/guide/registry'
import { localizedPath } from '@gofurry/browser/locale-path'

const me = '**/api/v1/me'

for (const locale of ['en', 'zh'] as const) {
  const prefix = locale === 'zh' ? '/zh' : ''
  const first = introduction('workspace', locale)
  const second = introduction('gallery', locale)

  test('public guide documents without scripts · ' + locale, async ({ browser, request, baseURL }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false })
    const page = await context.newPage()
    for (const article of articles) {
      const path = localizedPath(article.href, locale)
      const response = await request.get(path, {
        headers: { Cookie: 'probe=private-marker', 'X-Forwarded-Host': 'untrusted.example' },
      })
      expect(response.status()).toBe(200)
      expect(response.headers()['x-robots-tag']).toBeUndefined()
      expect(response.headers()['set-cookie']).toBeUndefined()
      const html = await response.text()
      expect(html).not.toMatch(
        /noindex|private-marker|untrusted\.example|session_tag|display_name|identity_account_url|membership|reserved_bytes/i,
      )
      expect(html).toEqual(await (await request.get(path)).text())
      await page.goto(path)
      await expect(page.locator('html')).toHaveAttribute('lang', locale === 'zh' ? 'zh-CN' : 'en')
      const title = article[locale] + ' - GoFurry Workspace'
      await expect(page).toHaveTitle(title)
      await expect(page.locator('h1')).toHaveCount(1)
      await expect(page.locator('main article h1')).toHaveText(article[locale])
      await expect(page.locator('article h2').first()).toBeVisible()
      await expect(page.locator('article p').last()).toBeVisible()
      await expect(page.locator('article ul li')).toHaveCount(4)
      await expect(page.locator('article time')).toHaveAttribute('datetime', article.updatedAt)
      await expect(page.locator('meta[name=description]')).toHaveAttribute(
        'content',
        article.description[locale],
      )
      await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /^index, follow/)
      await expect(page.locator('meta[name=keywords]')).toHaveCount(0)
      const canonical = new URL((await page.locator('link[rel=canonical]').getAttribute('href'))!)
      expect(canonical.pathname).toBe(path)
      for (const lang of ['en', 'zh', 'x-default'] as const) {
        const alternate = localizedPath(article.href, lang === 'zh' ? 'zh' : 'en')
        await expect(page.locator('link[hreflang="' + lang + '"]')).toHaveAttribute(
          'href',
          canonical.origin + alternate,
        )
      }
      for (const [key, value] of Object.entries({
        title,
        url: canonical.href,
        description: article.description[locale],
        site_name: 'GoFurry',
        type: 'article',
        locale: locale === 'zh' ? 'zh_CN' : 'en_US',
      })) {
        await expect(page.locator('meta[property="og:' + key + '"]')).toHaveAttribute('content', value)
      }
      const graph = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText())['@graph']
      expect(graph[0]).toMatchObject({
        '@type': 'TechArticle',
        headline: article[locale],
        dateModified: article.updatedAt,
        url: canonical.href,
      })
      expect(graph[1]['@type']).toBe('BreadcrumbList')
      expect(graph[1].itemListElement.map((item: { name: string }) => item.name)).toEqual(
        await page.locator('article nav ol li').allTextContents(),
      )
      const target = path === first ? second : first
      const link = page.locator('article nav').last().getByRole('link')
      await expect(link).toHaveAttribute('href', target)
      await expect(link.locator('svg,button')).toHaveCount(0)
      await link.click()
      await expect(page).toHaveURL(target)
    }
    await context.close()
  })

  test(
    'Footer and guest navigation respect the URL, even with an unavailable account · ' + locale,
    async ({ page }) => {
      await page.addInitScript(
        language => {
          localStorage.setItem('gofurry.workspace.locale', language)
          localStorage.setItem('gofurry.cookieNotice', 'seen')
        },
        locale === 'en' ? 'zh' : 'en',
      )
      const privateRequests: string[] = []
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('request', req => {
        if (new URL(req.url()).pathname.startsWith('/api/v1/gallery/')) privateRequests.push(req.url())
      })
      await page.route(me, route => route.fulfill({ status: 503, json: {} }))
      await page.goto(prefix + '/about')
      const link = page.locator('footer').getByRole('link', { name: guideTitle[locale], exact: true })
      await expect(link).toHaveAttribute('href', first)
      await link.click()
      await expect(page.locator('article h1')).toHaveText(articles[0][locale])
      await page.reload()
      const pager = page.locator('article nav').last().getByRole('link')
      await pager.hover()
      await expect(pager).toHaveCSS('text-decoration-line', 'none')
      await pager.press('Enter')
      await expect(page).toHaveURL(second)
      await expect(page.locator('article h1')).toHaveText(articles[1][locale])
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new RegExp(second + '$'))
      await page.goBack()
      await expect(page.locator('article h1')).toHaveText(articles[0][locale])
      await page.goForward()
      await expect(page.locator('article h1')).toHaveText(articles[1][locale])
      expect(privateRequests).toEqual([])
      expect(errors).toEqual([])
      await page.route(me, route => route.fulfill({ json: { authenticated: false } }))
      await page.reload()
      await page.locator('aside a[href="/workspace/"]').click()
      await expect(page).toHaveURL('/workspace/')
      await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/)
      await expect(page.locator('link[rel=canonical],article')).toHaveCount(0)
      await page.goto(second)
      await page.locator('aside a[href="/workspace/gallery/"]').click()
      await expect(page).toHaveURL('/workspace/gallery/')
      await expect(page.locator('main h1')).toHaveText(/Sign in to Workspace|登录工作台/)
      expect(privateRequests).toEqual([])
    },
  )
}

test('only registered guide pages are indexable', async ({ request }) => {
  for (const [source, destination] of [
    ['/workspace/guide/', introduction('workspace', 'en')],
    ['/zh/workspace/guide', introduction('workspace', 'zh')],
    ['/en/workspace/guide/gallery/introduction/', introduction('gallery', 'en')],
    ['/zh/workspace/guide/gallery/introduction', introduction('gallery', 'zh')],
  ]) {
    const redirect = await request.get(source, { maxRedirects: 0 })
    expect(redirect.status()).toBe(308)
    expect(redirect.headers().location).toBe(destination)
  }
  for (const path of [
    '/workspace/guide/gallery/',
    '/zh/workspace/guide/trash/hidden/',
    '/workspace/guide/gallery/introduction/extra/',
  ]) {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(404)
    expect(response.headers()['x-robots-tag']).toContain('noindex')
  }
  for (const path of ['', 'gallery/', 'albums/', 'settings/', 'shares/', 'trash/']) {
    const response = await request.get('/workspace/' + path)
    expect(response.headers()['x-robots-tag']).toContain('noindex')
    expect(response.headers()['cache-control']).toContain('no-store')
    expect(await response.text()).not.toContain('<article')
  }
  const response = await request.get('/s/' + 'a'.repeat(52))
  expect(response.headers()['x-robots-tag']).toContain('noindex')
})
