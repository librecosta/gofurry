import { expect, test, type Page } from '@playwright/test'
import { normalizeName } from '../src/main/account/name'

const main = '/lab/ui/main?section=account'
const start = '/start/lab/ui/?section=account'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const choice = (page: Page, name: string) => page.getByRole('radio', { name, exact: true })
async function select(page: Page, name: string, label = 'Account state') {
  await page.getByRole('combobox', { name: label }).click()
  await page.getByRole('option', { name, exact: true }).click()
}

async function visit(page: Page, path = main) {
  await page.goto(path, { waitUntil: 'networkidle' })
  if (path.startsWith(main)) await expect(page.locator('[data-main-preview-theme]')).toHaveAttribute('data-ready', 'true')
  const consent = button(page, 'Got it')
  if (await consent.isVisible()) await consent.click()
  await expect(page.locator('[data-gallery-section="account"]')).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.route(/\/api\/v1\/(auth|me)(\/|\?|$)|https:\/\/(edge|usercontent)(-dev)?\.gofurry\.com\//, async route => {
    await route.abort()
    throw new Error('Account previews must stay local')
  })
})

test('Account names follow the product normalization and visible grapheme limits', () => {
  expect(normalizeName('  e\u0301 旅人 🐾  ')).toBe('é 旅人 🐾')
  const family = '👨‍👩‍👦'
  expect(normalizeName(family.repeat(24))).toBe(family.repeat(24))
  for (const raw of [' ', 'x\n', 'x\u202e', '\u0301', 'a'.repeat(25), 'b' + '\u0301'.repeat(600)]) {
    expect(normalizeName(raw)).toBeNull()
  }
})

test('Account menu supports hover, safe passage, UID copy, keyboard and preference handoff', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (text: string) => { document.title = text } },
  }))
  await visit(page, main + '&sample=guest')
  await expect(button(page, '偏好设置')).toBeVisible()
  await button(page, '登录').click()
  await expect(button(page, '偏好设置')).toHaveCount(0)
  const trigger = button(page, '用户菜单')
  await page.mouse.move(100, 480)
  const menu = page.getByRole('dialog')
  await trigger.hover()
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('button', { disabled: false })).toHaveCount(3)
  await expect(menu.getByRole('button', { name: '收藏' })).toBeDisabled()
  await button(page, '个人中心').hover()
  await page.mouse.move(100, 480)
  await expect(menu).toHaveCount(0)
  await trigger.hover()
  await expect(menu).toBeVisible()
  await menu.getByRole('button', { name: '复制 UID' }).click()
  await expect(page).toHaveTitle('83619274')
  await button(page, '偏好设置').click()
  await expect(menu).toHaveCount(1)
  await expect(choice(page, '深色')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(menu).toHaveCount(0)
  await trigger.press('Enter')
  await expect(button(page, '个人中心')).toBeFocused()
  await trigger.click()
  await expect(menu).toHaveCount(0)
  await trigger.click()
  await expect(menu).toBeVisible()
  await page.mouse.move(100, 480)
  await expect(menu).toHaveCount(0)
  await trigger.hover()
  await expect(menu).toBeVisible()
  await page.getByRole('heading', { name: '个人中心' }).click()
  await expect(menu).toHaveCount(0)
})

test('Account name edits respect composition, cancellation, errors and cooldown', async ({ page }) => {
  await visit(page)
  await select(page, 'Default name')
  await expect(page.getByText('用户 83619274')).toBeVisible()
  const input = page.getByRole('textbox', { name: '显示名称' })
  await button(page, '编辑显示名称').click()
  await expect(button(page, '保存')).toBeDisabled()
  await input.fill('新名字')
  await input.dispatchEvent('compositionstart')
  await input.press('Enter')
  await input.press('Escape')
  await expect(input).toHaveValue('新名字')
  await input.dispatchEvent('compositionend')
  await input.press('Escape')
  await expect(button(page, '编辑显示名称')).toBeFocused()
  await select(page, 'Fail once', 'Action result')
  await button(page, '编辑显示名称').click()
  await input.fill('  月光 🐾 ')
  await input.press('Enter')
  await expect(page.getByText('保存失败，请重试。')).toBeVisible()
  await expect(input).toHaveValue('  月光 🐾 ')
  await input.press('Enter')
  await expect(page.getByText('月光 🐾', { exact: true })).toBeVisible()
  await expect(page.getByText(/^下次可修改时间/)).toContainText('2027年1月20日')
  await expect(button(page, '编辑显示名称')).toHaveCount(0)
  await expect(input).toHaveCount(0)
})

test('Account avatar edits use three local WebPs, synchronize and release the files', async ({ page }) => {
  await visit(page)
  const store = await page.evaluateHandle(() => {
    const create = URL.createObjectURL, revoke = URL.revokeObjectURL
    const files = new Map<string, Blob>()
    URL.createObjectURL = value => {
      const url = create(value)
      if (value instanceof Blob) files.set(url, value)
      return url
    }
    URL.revokeObjectURL = url => { files.delete(url); revoke(url) }
    return files
  })
  const chooser = page.waitForEvent('filechooser')
  await button(page, '更换头像').click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 720
    canvas.getContext('2d')!.fillRect(10, 10, 500, 400)
    return canvas.toDataURL().split(',')[1]
  })
  await (await chooser).setFiles({ name: 'crop.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByRole('dialog', { name: '裁剪头像' })).toBeVisible()
  await button(page, '保存头像').click()
  const img = page.getByText('头像', { exact: true }).locator('..').locator('img')
  await expect(img).toHaveAttribute('data-state', 'loaded')
  const srcset = (await img.getAttribute('srcset'))!
  await expect(button(page, '用户菜单').locator('img')).toHaveAttribute('srcset', srcset)
  const urls = srcset.split(', ').map(item => item.split(' ')[0])
  const sizes = await store.evaluate(async (files, urls) => Promise.all(urls.map(async url => {
    const blob = files.get(url)!
    const image = await createImageBitmap(blob)
    const result = [blob.type, image.width, image.height]
    image.close()
    return result
  })), urls)
  expect(sizes).toEqual([64, 256, 512].map(size => ['image/webp', size, size]))
  await button(page, '更换头像').click()
  await page.getByRole('menuitem', { name: '恢复默认头像' }).click()
  await button(page, '恢复默认头像').click()
  await expect(img).toHaveAttribute('data-default', '')
  await expect(button(page, '更换头像')).toBeFocused()
  await expect(button(page, '用户菜单').locator('img')).toHaveAttribute('data-default', '')
  await expect.poll(() => store.evaluate((files, urls) => urls.map(url => files.has(url)), urls)).toEqual([false, false, false])
})

test('Account closure asks again after verification and permits recovery only after sign-in', async ({ page }) => {
  await visit(page)
  await select(page, 'Verify for closure', 'Action result')
  const close = '注销 GoFurry 账户'
  const dialog = page.getByRole('dialog')
  await button(page, close).click()
  await expect(dialog).toContainText('30 天')
  await expect(dialog).toContainText('恢复期内，原头像仍可能通过已有链接访问。您可以在申请注销前删除头像。')
  await dialog.getByRole('button', { name: close }).click()
  await button(page, '前往 LibreCosta 验证').click()
  await expect(dialog).toHaveCount(0)
  await expect(button(page, '更换头像')).toBeVisible()
  await button(page, close).click()
  await dialog.getByRole('button', { name: close }).click()
  await button(page, '登录').click()
  await expect(page.getByText('Faolan Grey')).toHaveCount(0)
  await button(page, '取消注销').click()
  await dialog.getByRole('button', { name: '取消注销' }).click()
  await expect(page.getByText('Faolan Grey')).toBeVisible()
  await button(page, '退出登录').click()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(button(page, '退出登录')).toBeFocused()
  await button(page, '退出登录').click()
  await dialog.getByRole('button', { name: '退出登录' }).click()
  await expect(button(page, '登录')).toBeVisible()
})

test('Account Start entry opens original settings, preserves preferences and opens the Main preview', async ({ page }) => {
  await visit(page, start)
  const gear = page.locator('[data-start-settings]')
  await expect(gear).toBeVisible()
  await button(page, 'Sign in').click()
  await expect(gear).toHaveCount(0)
  const trigger = button(page, 'User menu')
  await trigger.press('Enter')
  await expect(button(page, 'My account')).toBeFocused()
  await button(page, 'Preferences').click()
  const settings = page.locator('[data-start-preferences]')
  await expect(settings).toBeVisible()
  await settings.getByRole('tab', { name: 'Quick access' }).click()
  await settings.getByRole('switch', { name: 'Show quick access' }).click()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await choice(page, 'Guest').click()
  await gear.click()
  await settings.getByRole('tab', { name: 'Quick access' }).click()
  await expect(settings.getByRole('switch', { name: 'Show quick access' })).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(gear).toBeFocused()
  await choice(page, 'Custom').click()
  await trigger.click()
  await button(page, 'My account').click()
  await expect(page.getByRole('heading', { name: 'My account' })).toBeVisible()
  await expect(page.getByText('Avatar', { exact: true }).locator('..').locator('img')).toHaveAttribute('data-state', 'loaded')
})

test('Account touch controls and long names fit both headers at phone width', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true })
  try {
    for (const path of [main + '&sample=guest&lang=en', start]) {
      await visit(page, path)
      await button(page, 'Sign in').tap()
      if (path === start) await choice(page, 'Long name').tap()
      else await select(page, 'Long name')
      await button(page, 'User menu').tap()
      const menu = page.getByRole('dialog')
      await expect(menu).toBeVisible()
      await expect(menu).toHaveCSS('opacity', '1')
      const box = (await menu.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(360)
      await page.touchscreen.tap(8, 360)
      await expect(menu).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    }
  } finally { await page.close() }
})

test('Account guest search never covers the last navigation link at tablet widths', async ({ page }) => {
  await visit(page, main + '&sample=guest&lang=en')
  for (const width of [768, 820, 864, 960, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    const last = await page.getByRole('navigation', { name: 'Main navigation' }).getByText('Games').boundingBox()
    const search = await page.locator('header input[type="search"], header input[placeholder]').first().boundingBox()
    expect(last!.x + last!.width + 16).toBeLessThanOrEqual(search!.x)
    await expect(button(page, 'Sign in')).toBeInViewport()
  }
})

test('Account preview keeps preferences local and shows the real content confirmation', async ({ page }) => {
  await visit(page)
  const before = await page.evaluate(() => JSON.stringify(localStorage))
  await button(page, '用户菜单').click()
  await button(page, '偏好设置').click()
  await choice(page, '深色').click()
  await choice(page, 'NSFW').click()
  await expect(page.getByRole('dialog', { name: '开启 NSFW 内容模式' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, '用户菜单')).toBeFocused()
  await select(page, 'Checking sign-in')
  await expect(button(page, '登录')).toHaveCount(0)
  await expect(page.getByRole('status', { name: '正在检查登录状态' })).toBeVisible()
  await select(page, 'Load failed')
  await button(page, '重试').click()
  await expect(button(page, '用户菜单')).toBeVisible()
  await select(page, 'Session expired')
  await button(page, '登录').click()
  await select(page, 'UID 1')
  const uid = page.getByRole('region', { name: '个人中心' }).getByText('UID', { exact: true }).locator('..')
  await expect(uid.getByText('1', { exact: true })).toBeVisible()
  await expect(uid.getByRole('button', { name: '复制 UID' })).toBeEnabled()
  await select(page, 'Image failed')
  await expect(button(page, '用户菜单').locator('[data-default]')).toBeVisible()
  await expect(page.locator('[data-main-preview-theme]')).toHaveAttribute('data-main-preview-theme', 'dark')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(before)
})
