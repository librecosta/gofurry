import { expect, test, type Page, type Locator } from '@playwright/test'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const group = (p: Page, name: string) => p.getByRole('group', { name, exact: true })
const dialog = (p: Page) => p.getByRole('dialog', { name: 'More tags' })
const box = async (el: Locator) => (await el.boundingBox())!

async function open(p: Page, theme = 'light') {
  await p.goto('/workspace/lab/ui/?appearance=' + theme + '#data-display')
  await expect(p.locator('article h1')).toHaveText('Badge, Status & Tag')
  await p.evaluate(() => document.fonts.ready)
}

async function mount(p: Page) {
  return p.evaluateHandle(async () => {
    const path = '/workspace/tests/data-display.tsx'
    return (await import(path)).mount() as () => void
  })
}

async function fits(p: Page) {
  expect(
    await p
      .locator('article')
      .evaluate(el =>
        Math.max(document.documentElement.scrollWidth - innerWidth, el.scrollWidth - el.clientWidth),
      ),
  ).toBe(0)
}

test.describe('Workspace UI Gallery Data display', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.beforeEach(({ page }) => {
    page.on('pageerror', error => {
      throw error
    })
    page.on('request', req => {
      if (req.url().includes('/api/')) throw new Error('Unexpected business request')
    })
  })
  for (const theme of ['light', 'dark']) {
    test(
      theme + ' uses readable semantic badge pairs, accurate counts and non-interactive labels',
      async ({ page: p }) => {
        await open(p, theme)
        const badges = p.locator('article section').first()
        await expect(badges.locator('button,a,[tabindex]')).toHaveCount(0)
        await expect(badges.locator('[data-count]')).toHaveText([
          '0',
          '1',
          '8',
          '12',
          '99',
          '128',
          '99+',
          '999+',
        ])
        await expect(badges.getByRole('img', { name: '1248' })).toHaveText('999+')
        for (const [size, height, font] of [
          ['sm', 18, 11],
          ['md', 22, 12],
        ] as const) {
          const badge = badges.locator('[data-size=' + size + ']:has(svg)')
          await expect(badge).toHaveCSS('height', height + 'px')
          await expect(badge).toHaveCSS('font-size', font + 'px')
          await expect(badge.locator('svg')).toHaveAttribute('aria-hidden', 'true')
        }
        const single = badges.locator('[data-count]').nth(1)
        const circle = await box(single),
          digit = await box(single.locator('span'))
        expect(circle.width).toBe(circle.height)
        expect(Math.abs(digit.x + digit.width / 2 - circle.x - circle.width / 2)).toBeLessThan(0.1)
        expect(digit.y + digit.height / 2).toBe(circle.y + circle.height / 2)
        const cleanup = await mount(p)
        const host = p.locator('[data-workspace-design][data-surface=canvas]')
        await expect(host.locator('[data-count]')).toHaveText(['0', '9', '9+'])
        await expect(host.getByRole('img', { name: '10' })).toHaveText('9+')
        const ratios = await host.locator('[data-variant]:not([data-count])').evaluateAll(els => {
          const light = (color: string) => {
            const [r, g, b] = color
              .match(/\d+/g)!
              .map(s => Number(s) / 255)
              .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
            return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
          }
          return els.map(el => {
            const css = getComputedStyle(el)
            const bg =
              css.backgroundColor === 'rgba(0, 0, 0, 0)'
                ? getComputedStyle(el.closest('[data-surface]')!).backgroundColor
                : css.backgroundColor
            const ratio = light(css.color) / light(bg)
            return Math.max(ratio, 1 / ratio)
          })
        })
        expect(ratios).toHaveLength(18)
        expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5)
        await cleanup.evaluate(stop => stop())
      },
    )
    test(
      theme + ' StatusDot centers both sizes, names standalone dots and stays quiet',
      async ({ page: p }) => {
        await open(p, theme)
        const status = p.locator('article section').nth(1)
        await expect(status.getByRole('img')).toHaveCount(6)
        await expect(status.getByRole('img', { name: 'Upload failed' })).toBeVisible()
        await expect(status.locator('[role=status],[aria-live],[tabindex]')).toHaveCount(0)
        for (const size of ['sm', 'md']) {
          const mark = status.locator('[data-size=' + size + '][data-tone=success]').first()
          const dot = mark.locator('[aria-hidden=true]')
          await expect(dot).toHaveCSS('animation-name', 'none')
          const d = await box(dot),
            label = await box(mark.locator('span').last())
          expect(d.height).toBe(size === 'sm' ? 6 : 8)
          expect(d.width).toBe(d.height)
          expect(d.y + d.height / 2).toBe(label.y + label.height / 2)
          expect(label.x - d.x - d.width).toBe(6)
        }
      },
    )
    test(
      theme + ' both tag treatments match across canvas, cards and dense rows at all widths',
      async ({ page: p }) => {
        await open(p, theme)
        const a = group(p, 'A · Neutral Soft'),
          b = group(p, 'B · Subtle Outline')
        const geometry = (root: Locator) =>
          root.getByRole('group').evaluateAll(groups =>
            groups.map(g => {
              const frame = g.getBoundingClientRect()
              return [
                frame.width,
                getComputedStyle(g).gap,
                ...Array.from(g.children, tag => {
                  const rect = tag.getBoundingClientRect(),
                    style = getComputedStyle(tag)
                  return [
                    tag.textContent,
                    rect.x - frame.x,
                    rect.y - frame.y,
                    rect.width,
                    rect.height,
                    style.font,
                    style.color,
                    style.padding,
                    style.borderRadius,
                  ]
                }),
              ]
            }),
          )
        await expect(a.locator('button,a,[tabindex="0"]')).toHaveCount(0)
        await expect(a.getByRole('group')).toHaveCount(4)
        const plain = a.locator('span[data-size]').first()
        const outlined = b.locator('span[data-size]').first()
        await expect(plain).toHaveCSS('border-color', 'rgba(0, 0, 0, 0)')
        await expect(outlined).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
        await expect(outlined).not.toHaveCSS('border-color', 'rgba(0, 0, 0, 0)')
        await expect(plain).toHaveCSS('height', '26px')
        await expect(a.locator('span[data-size=sm]').first()).toHaveCSS('height', '22px')
        for (const width of [1440, 1280, 960, 390]) {
          await p.setViewportSize({ width, height: 860 })
          expect(await geometry(a)).toEqual(await geometry(b))
          await fits(p)
        }
        expect((await box(a.getByRole('group').first())).height).toBeGreaterThan(52)
      },
    )
  }

  test('only clipped labels show full hints and the remove target stays reachable', async ({ page: p }) => {
    await open(p)
    const display = group(p, 'Subjects').getByText('Wolf', { exact: true })
    await display.hover()
    await p.waitForTimeout(650)
    const tooltip = p.getByRole('tooltip')
    await expect(tooltip).toHaveCount(0)
    const long = group(p, 'Long tags')
    const labels = long.locator(':scope > span > span')
    await expect(labels).toHaveCount(3)
    for (const label of await labels.all()) {
      expect(await label.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true)
      await expect(label).toHaveCSS('text-overflow', 'ellipsis')
      await label.hover()
      await expect(tooltip).toHaveText(await label.innerText())
      await p.keyboard.press('Escape')
      await expect(tooltip).toHaveCount(0)
    }
    const remove = long.getByRole('button')
    await expect(remove).toHaveAccessibleName('Remove ' + (await labels.last().innerText()))
    const x = await box(remove),
      text = await box(labels.last())
    expect(x.width).toBe(26)
    expect(x.x).toBeGreaterThanOrEqual(text.x + text.width)
    await remove.press('Enter')
    await expect(long).toBeFocused()
    await expect(labels).toHaveCount(2)
    const cleanup = await mount(p)
    const action = button(p, 'A very long action tag')
    await action.focus()
    await expect(tooltip).toHaveText('A very long action tag')
    await expect(action).toHaveAccessibleDescription('')
    await cleanup.evaluate(stop => stop())
  })
  test('action tags preserve button semantics, removal is independent and keeps keyboard focus', async ({
    page: p,
  }) => {
    await open(p)
    const article = p.locator('article')
    await expect(article.locator('button button,button[aria-pressed]')).toHaveCount(0)
    const status = article.getByRole('status')
    const wolf = button(article, 'Wolf')
    const before = await box(wolf)
    await wolf.click()
    await expect(status).toHaveText('Wolf · 32 images')
    await button(article, 'Fox').press('Space')
    await expect(status).toHaveText('Fox · 18 images')
    await button(article, 'Dragon').press('Enter')
    await expect(status).toHaveText('Dragon · 7 images')
    expect(await box(wolf)).toEqual(before)
    const removable = group(p, 'Image tags')
    await removable.getByText('Wolf').click()
    await expect(button(removable, 'Remove Wolf')).toBeEnabled()
    await button(removable, 'Remove Wolf').press('Enter')
    await expect(button(removable, 'Remove Fox')).toBeFocused()
    await expect(button(removable, 'Remove Fox')).toHaveCSS('outline-style', 'solid')
    await expect(button(removable, 'Remove Husky')).toBeVisible()
    await expect(button(removable, 'Show 31 more tags')).toHaveText('+31')
    await expect(status).toHaveText('Dragon · 7 images')
    await button(article, 'Reset example').click()
    await expect(button(removable, 'Remove Wolf')).toBeVisible()
  })
  test('overflow preserves order, closes on Escape or outside press and respects a new focus target', async ({
    page: p,
  }) => {
    await open(p)
    const trigger = button(p, 'Show 9 more tags')
    await expect(trigger).toHaveText('+9')
    await trigger.press('Enter')
    await expect(button(dialog(p), 'Close')).toBeFocused()
    await expect(dialog(p).locator('span[data-size]')).toHaveText([
      'Husky',
      'Snow Leopard',
      'Arctic Wolf',
      'Landscape',
      'Photography',
      '壁纸',
      '兽设',
      '插画',
      '风景',
    ])
    await p.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await expect(dialog(p)).toHaveCount(0)
    await trigger.click()
    await expect(dialog(p)).toBeVisible()
    await button(p, 'Reset example').click()
    await expect(dialog(p)).toHaveCount(0)
    await expect(button(p, 'Reset example')).toBeFocused()
  })
  test('scrolling remainder supports keyboard deletion, count updates, reduced motion and forced colors', async ({
    page: p,
  }) => {
    await p.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
    await open(p, 'dark')
    const trigger = button(p, 'Show 32 more tags')
    await trigger.press('Space')
    await expect(dialog(p)).toHaveCSS('transition-duration', /^0s(, 0s)*$/)
    const viewport = dialog(p).getByRole('region')
    expect(await viewport.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0)
    await p.keyboard.press('Tab')
    await expect(viewport).toBeFocused()
    await p.keyboard.press('Tab')
    await expect(button(p, 'Remove Husky')).toBeFocused()
    await p.keyboard.press('Enter')
    await expect(button(p, 'Remove Snow Leopard')).toBeFocused()
    await expect(button(p, 'Remove Snow Leopard')).toHaveCSS('outline-style', 'solid')
    await button(dialog(p), 'Remove Cityscape').press('Space')
    await expect(button(p, 'Remove 犬科')).toBeFocused()
    await p.keyboard.press('Escape')
    await expect(button(p, 'Show 30 more tags')).toBeFocused()
  })
  test('retiring overflow restores a surviving action, one tag and empty groups have no trigger', async ({
    page: p,
  }) => {
    await open(p)
    const cleanup = await mount(p)
    const sample = group(p, 'Test tags')
    await button(sample, 'Show 2 more tags').press('Enter')
    await button(dialog(p), 'Delete Three').press('Enter')
    await expect(button(dialog(p), 'Delete Four')).toBeFocused()
    await expect(button(sample, 'Show 1 more tag')).toHaveText('+1')
    await p.keyboard.press('Enter')
    await expect(dialog(p)).toHaveCount(0)
    await expect(button(sample, 'Delete Two')).toBeFocused()
    await expect(sample.locator('[aria-expanded]')).toHaveCount(0)
    await p.keyboard.press('Space')
    await expect(button(sample, 'Delete One')).toBeFocused()
    await expect(sample.getByRole('button')).toHaveCount(1)
    await p.keyboard.press('Enter')
    await expect(sample).toBeFocused()
    await expect(sample).toBeEmpty()
    await cleanup.evaluate(stop => stop())
  })
  test.describe('touch', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    test('full touch targets, localized actions, bounded scrollport and no overflow', async ({ page: p }) => {
      await open(p, 'dark')
      await button(p, '简体中文').tap()
      const trigger = button(p, '查看其余 32 个标签')
      expect((await box(trigger)).height).toBeGreaterThanOrEqual(40)
      await trigger.tap()
      const panel = p.getByRole('dialog', { name: '其余标签' })
      await expect(panel).toBeVisible()
      const b = await box(panel)
      expect(b.x).toBeGreaterThanOrEqual(8)
      expect(b.x + b.width).toBeLessThanOrEqual(382)
      const remove = button(p, '移除 Husky')
      const r = await box(remove)
      expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(40)
      await remove.tap()
      await expect(remove).toHaveCount(0)
      await button(panel, '关闭').tap()
      await expect(button(p, '查看其余 31 个标签')).toBeFocused()
      await fits(p)
    })
  })
})
