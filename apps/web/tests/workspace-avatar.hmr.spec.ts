import { expect, test, type Locator, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const group = (p: Page, name: string) => p.getByRole('group', { name, exact: true })
const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const box = async (l: Locator) => (await l.boundingBox())!
const dialog = (p: Page) => p.getByRole('dialog', { name: 'More members' })
const amber = /amber[^/]*\.svg/
async function open(p: Page, theme = 'light') {
  await p.goto('/workspace/lab/ui/?appearance=' + theme + '#avatar')
  await expect(p.locator('article h1')).toHaveText('Avatar')
  await p.evaluate(() => document.fonts.ready)
}
async function mount(p: Page) {
  return p.evaluateHandle(async () => {
    const path = '/workspace/tests/avatars.tsx'
    return (await import(path)).mount() as () => void
  })
}

test.describe('Workspace UI Gallery Avatar', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.beforeEach(({ page }) => {
    page.on('pageerror', error => {
      throw error
    })
    page.on('request', req => {
      if (req.url().includes('/api/')) throw new Error('Unexpected business request')
    })
  })
  test('six stable sizes, three shared shapes and five distinct resource states', async ({ page: p }) => {
    await open(p)
    const section = p.locator('article section')
    const ladder = section.first().locator('[data-shape]')
    const sizes = [20, 24, 32, 40, 56, 80]
    await expect(ladder).toHaveCount(sizes.length)
    for (const [index, px] of sizes.entries()) {
      const frame = ladder.nth(index)
      const image = frame.locator('img')
      await expect(image).toHaveAttribute('data-state', 'loaded')
      await expect(image).toHaveAttribute('sizes', px + 'px')
      await expect(image).toHaveAttribute('srcset', /64w, .* 256w, .* 512w$/)
      await expect(image).toHaveCSS('object-fit', 'cover')
      await expect(image).toHaveCSS('filter', 'none')
      await expect(frame).toHaveCSS('flex-shrink', '0')
      expect(await box(frame)).toMatchObject({ width: px, height: px })
      expect(await box(image)).toEqual(await box(frame))
    }
    const shapes = section.nth(1).locator('[data-shape]')
    await expect(shapes.locator('img[data-default]')).toHaveCount(3)
    for (const [i, radius] of ['50%', '12%', '0px'].entries())
      await expect(shapes.nth(i)).toHaveCSS('border-radius', radius)
    const states = section.nth(2)
    await expect(states.locator('button,a,[tabindex]')).toHaveCount(0)
    const frames = states.locator('[data-shape]')
    await expect(frames.nth(0).locator('img')).toHaveAttribute('data-state', 'loaded')
    for (const i of [1, 3])
      await expect(frames.nth(i).locator('img[data-default]')).toHaveAttribute('src', amber)
    await expect(frames.nth(2)).toBeEmpty()
    await expect(frames.nth(4).locator('svg')).toBeVisible()
    await expect(frames.nth(4).locator('img')).toHaveCount(0)
    for (const item of await frames.all()) expect(await box(item)).toMatchObject({ width: 32, height: 32 })
  })

  for (const dpr of [1, 3]) {
    test(
      'DPR ' + dpr + ' requests one candidate, resets on URL changes and recovers after failure',
      async ({ browser, baseURL }) => {
        const p = await browser.newPage({ deviceScaleFactor: dpr, baseURL })
        await open(p)
        const seen: string[] = []
        let release!: () => void
        const gate = new Promise<void>(resolve => {
          release = resolve
        })
        await p.route('**/avatar-test/*', async route => {
          const name = route.request().url().split('/').pop()!
          seen.push(name)
          if (name.startsWith('slow')) await gate
          if (name.startsWith('bad')) return route.fulfill({ contentType: 'image/webp', body: 'invalid' })
          return route.fulfill({
            path: fileURLToPath(
              new URL('../../workspace/src/ui-gallery/previews/images/dusk.webp', import.meta.url),
            ),
          })
        })
        const cleanup = await mount(p)
        const face = p.getByRole('img', { name: 'Preview' })
        const img = face.locator('img')
        await expect(p.getByRole('img', { name: 'Incomplete' }).locator('[data-default]')).toHaveAttribute(
          'src',
          amber,
        )
        await expect(p.getByRole('img', { name: 'Visitor' }).locator('svg')).toBeVisible()
        await button(p, 'slow').click()
        await expect(img).toHaveAttribute('data-state', 'loading')
        await expect(img).toHaveCSS('opacity', '0')
        const frame = await box(face)
        release()
        await expect(img).toHaveAttribute('data-state', 'loaded')
        await button(p, 'bad').click()
        await expect(img).toHaveAttribute('src', amber)
        expect(await box(face)).toEqual(frame)
        await button(p, 'good').click()
        await expect(img).toHaveAttribute('data-state', 'loaded')
        expect(await img.evaluate((el: HTMLImageElement) => el.currentSrc)).toContain('/good-')
        expect(seen).toEqual(['slow', 'bad', 'good'].map(key => key + (dpr === 1 ? '-64.webp' : '-256.webp')))
        await cleanup.evaluate(stop => stop())
        await p.close()
      },
    )
  }
  test('a previously decoded Gallery photo is visible on remount', async ({ page: p }) => {
    await open(p)
    const source = p.locator('article img').first()
    await source.evaluate((el: HTMLImageElement) => el.decode())
    await p.route('**/avatar-test/*', route => route.fulfill({ contentType: 'image/webp', body: 'invalid' }))
    const cleanup = await mount(p)
    const frame = p.getByRole('img', { name: 'Preview' })
    await button(p, 'bad').click()
    await expect(frame.locator('[data-default]')).toBeVisible()
    await button(p, 'cache').click()
    const image = frame.locator('img')
    await expect(image).toHaveAttribute('data-state', 'loaded')
    await expect(image).toHaveCSS('opacity', '1')
    expect(await image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
    expect(await image.getAttribute('src')).toEqual(await source.getAttribute('src'))
    await cleanup.evaluate(stop => stop())
  })
  for (const theme of ['light', 'dark']) {
    test(
      theme + ' stacked avatars keep their diameter, overlap and surface separators',
      async ({ page: p }) => {
        await open(p, theme)
        await expect(p.locator('article section').nth(3).getByRole('group')).toHaveCount(4)
        for (const width of [1440, 1280, 960, 390]) {
          await p.setViewportSize({ width, height: 900 })
          const surfaces = new Set<string>()
          for (const [label, diameter, count] of [
            ['MD', 32, 4],
            ['LG', 40, 5],
            ['SM', 24, 3],
            ['Floating', 32, 4],
          ] as const) {
            const a = await group(p, 'AvatarGroup ' + label).evaluate(el => {
              const faces = Array.from(el.querySelectorAll<HTMLElement>(':scope > [aria-label]'))
              const surface = el.closest('[data-surface]') ?? el.closest('[data-workspace-design]')!
              const style = getComputedStyle(faces[0])
              return {
                surface: surface.getAttribute('data-surface') ?? 'canvas',
                bg: getComputedStyle(surface).backgroundColor,
                separator: style.outlineColor,
                line: style.outlineWidth,
                offset: faces[1].getBoundingClientRect().left - faces[0].getBoundingClientRect().left,
                items: faces.map(f => [
                  f.ariaLabel,
                  f.querySelector('img')?.src,
                  f.offsetWidth,
                  f.offsetHeight,
                ]),
              }
            })
            expect(a.items).toHaveLength(count + Number(label === 'MD'))
            expect(a.items.every(([, , w, h]) => w === diameter && h === diameter)).toBe(true)
            expect(new Set(a.items.slice(0, count).map(row => row[1])).size).toBe(count)
            expect(a.offset).toBeCloseTo(diameter * 0.8, 1)
            expect(a.line).toBe(diameter === 24 ? '1px' : '2px')
            expect(a.separator).toBe(a.bg)
            surfaces.add(a.surface)
          }
          expect([...surfaces]).toEqual(['canvas', 'surface', 'subtle', 'elevated'])
          expect(
            await p
              .locator('article')
              .evaluate(
                e => e.scrollWidth <= e.clientWidth && document.documentElement.scrollWidth <= innerWidth,
              ),
          ).toBe(true)
        }
      },
    )
  }
  test('member changes handle empty, single, exact limits, overflow and read-only rows', async ({
    page: p,
  }) => {
    await open(p)
    const cleanup = await mount(p)
    const members = group(p, 'Members')
    await expect(members).toHaveCount(0)
    for (const count of [1, 3, 5, 1248]) {
      await button(p, String(count)).click()
      await expect(members.getByRole('img')).toHaveCount(Math.min(3, count))
      await expect(members.locator('[tabindex="0"]:not(button)')).toHaveCount(0)
      expect(await members.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
      if (count <= 3) await expect(members.getByRole('button')).toHaveCount(0)
      else if (count === 5) {
        const trigger = button(members, 'Show 2 more members')
        await expect(trigger).toHaveText('+2')
        await trigger.click()
        const region = dialog(p).getByRole('region')
        await expect(region).toHaveText('Member 4Member 5')
        await expect(region.locator('button,a')).toHaveCount(0)
        await p.keyboard.press('Escape')
        await expect(trigger).toBeFocused()
      } else {
        const trigger = button(members, 'Show 1,245 more members')
        await expect(trigger).toHaveText('99+')
        expect(await trigger.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
      }
    }
    await button(p, '5').click()
    await button(members, 'Show 2 more members').press('Enter')
    await expect(button(dialog(p), 'Close')).toBeFocused()
    // Simulate a caller updating the list without moving focus out of the popup.
    await button(p, '3').dispatchEvent('click')
    await expect(dialog(p)).toHaveCount(0)
    await expect(members).toBeFocused()
    await button(p, '0').click()
    await expect(members).toHaveCount(0)
    await cleanup.evaluate(stop => stop())
  })
  test('pointer, keyboard focus and tooltips work across overlapping members', async ({ page: p }) => {
    await open(p)
    const faces = group(p, 'AvatarGroup MD')
    const first = button(faces, '北辰')
    const second = button(faces, 'Haru')
    const author = p.locator('article strong')
    await expect(p.locator('article button button')).toHaveCount(0)
    const before = await box(second)
    await second.hover()
    await expect(p.getByRole('tooltip')).toHaveText('Haru')
    expect(await box(second)).toEqual(before)
    await second.click()
    const identity = p.getByRole('dialog', { name: 'Haru', exact: true })
    await expect(identity).toContainText('@dusk')
    await expect(identity.getByRole('button')).toHaveCount(0)
    await expect(identity.getByRole('heading')).toHaveCount(0)
    await expect(identity.locator('[data-shape]')).toHaveCSS('width', '40px')
    await expect(p.getByRole('tooltip')).toHaveCount(0)
    await expect(author).toHaveText('Haru')
    await first.click()
    await expect(author).toHaveText('北辰')
    await expect(p.getByRole('dialog')).toHaveCount(1)
    await expect(p.getByRole('dialog', { name: '北辰' })).toContainText('@summit')
    await first.click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await p.keyboard.press('Tab')
    await expect(second).toBeFocused()
    await expect(second).toHaveCSS('outline-offset', '2px')
    await expect(second).toHaveCSS('z-index', '1')
    await p.keyboard.press('Enter')
    await expect(identity).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(identity).toHaveCount(0)
    await expect(second).toBeFocused()
    await expect(author).toHaveText('Haru')
    const passive = group(p, 'AvatarGroup LG')
    await expect(passive.locator('button,a,[tabindex="0"]')).toHaveCount(0)
    await passive.getByRole('img', { name: 'Lumi' }).hover()
    await expect(p.getByRole('tooltip')).toHaveText('Lumi')
    const menu = p.locator('article button[aria-haspopup=menu]')
    await menu.click()
    await p.getByRole('menuitem', { name: '小森' }).click()
    await expect(author).toHaveText('小森')
  })
  test('overflow preserves order, scrolls, explains long names and restores focus', async ({ page: p }) => {
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await open(p, 'dark')
    const trigger = button(group(p, 'AvatarGroup MD'), 'Show 4 more members')
    const digit = await box(trigger.locator('span')),
      b = await box(trigger)
    expect(digit.x + digit.width / 2).toBeCloseTo(b.x + b.width / 2, 1)
    expect(digit.y + digit.height / 2).toBeCloseTo(b.y + b.height / 2, 1)
    await trigger.press('Enter')
    const region = dialog(p).getByRole('region')
    const choices = region.getByRole('button')
    await expect(choices).toHaveCount(4)
    await expect(choices.first()).toContainText('青岚')
    await expect(choices.last()).toContainText('凪')
    await p.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await trigger.click()
    const outside = button(group(p, 'AvatarGroup MD'), 'Haru')
    await outside.click()
    await expect(outside).toBeFocused()
    await expect(dialog(p)).toHaveCount(0)
    const more = button(p, 'Show 13 more members')
    await more.click()
    await expect(choices).toHaveCount(13)
    expect(await region.evaluate(el => el.scrollHeight > el.clientHeight && el.clientHeight <= 260)).toBe(
      true,
    )
    await choices.last().scrollIntoViewIfNeeded()
    expect(await region.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
    const long = choices.nth(1)
    await long.hover()
    await expect(p.getByRole('tooltip')).toContainText('Hokkaido')
    await expect(long).toHaveAccessibleDescription('@violet')
    await long.click()
    const details = p.getByRole('dialog', { name: 'Member details' })
    await expect(details.getByRole('heading')).toHaveText('Member details')
    await expect(details.getByRole('button')).toHaveCount(2)
    await expect(details.getByRole('button').first()).toHaveAccessibleName('Back')
    await expect(details.getByRole('button').last()).toHaveAccessibleName('Close')
    await expect(p.getByRole('dialog')).toHaveCount(1)
    await expect(details).toContainText('@violet')
    await expect(details).toContainText('青岚 · Aozora — Field Notes from Hokkaido')
    expect(await details.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    await p.keyboard.press('Escape')
    await expect(details).toHaveCount(0)
    await expect(long).toBeFocused()
    await p.keyboard.press('Escape')
    await expect(more).toBeFocused()
    await expect(dialog(p)).toHaveCount(0)
    await expect(p.locator('article strong')).toContainText('Hokkaido')
    for (const name of ['林间', 'Anonymous', 'Ember']) {
      await more.click()
      await button(dialog(p), name).click()
      const info = details
      await expect(info).toContainText(name)
      if (name === 'Anonymous') await expect(info.locator('[data-shape] svg')).toBeVisible()
      else await expect(info.locator('img[data-default]')).toBeVisible()
      if (name !== '林间') await expect(info).not.toContainText('@')
      await button(info, 'Close').click()
      await expect(more).toBeFocused()
    }
  })
  test('overflow reuses one panel, restores the scrolled member and discards stale details', async ({
    page: p,
  }) => {
    await open(p)
    const more = button(p, 'Show 13 more members')
    await more.press('Enter')
    const list = dialog(p).getByRole('region')
    const last = button(list, 'Ember')
    await last.scrollIntoViewIfNeeded()
    const offset = await list.evaluate(el => el.scrollTop)
    expect(offset).toBeGreaterThan(0)
    const id = await dialog(p).getAttribute('id')
    const width = (await box(dialog(p))).width
    await last.press('Enter')
    const details = p.getByRole('dialog', { name: 'Member details' })
    await expect(details).toHaveAttribute('id', id!)
    expect((await box(details)).width).toBe(width)
    await button(details, 'Back').hover()
    await expect(p.getByRole('tooltip')).toHaveText('Back')
    await button(details, 'Back').click()
    await expect(last).toBeFocused()
    expect(await list.evaluate(el => el.scrollTop)).toBe(offset)
    await last.press('Space')
    await p.keyboard.press('Escape')
    await expect(last).toBeFocused()
    expect(await list.evaluate(el => el.scrollTop)).toBe(offset)
    await p.keyboard.press('Escape')
    await expect(more).toBeFocused()
    await more.click()
    await expect(list).toBeVisible()
    await button(list, 'Ember').click()
    await p.getByRole('heading', { name: 'Avatar', exact: true }).click()
    await expect(details).toHaveCount(0)
    await expect(more).toBeFocused()
    const cleanup = await mount(p)
    await button(p, '5').click()
    await button(p, 'Interactive').click()
    const demo = group(p, 'Members')
    await button(demo, 'Show 2 more members').click()
    await button(dialog(p), 'Member 5').click()
    await expect(details).toContainText('Member 5')
    await p.getByLabel('Member count').selectOption('4')
    await expect(dialog(p)).toContainText('Member 4')
    await expect(p.getByText('Member 5')).toHaveCount(0)
    await p.getByLabel('Member count').selectOption('5')
    await expect(dialog(p).getByRole('region')).toContainText('Member 5')
    await cleanup.evaluate(stop => stop())
  })
  test('touch at 390px can use visible faces and the remaining member action', async ({
    browser,
    baseURL,
  }) => {
    const p = await browser.newPage({
      baseURL,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })
    await open(p, 'dark')
    const faces = group(p, 'AvatarGroup MD')
    await button(faces, '小森').tap()
    await expect(p.locator('article strong')).toHaveText('小森')
    await button(faces, 'Show 4 more members').tap()
    const panel = await box(dialog(p))
    expect(panel.x).toBeGreaterThanOrEqual(7)
    expect(panel.x + panel.width).toBeLessThanOrEqual(383)
    await dialog(p).getByRole('button', { name: /은하/ }).tap()
    const detail = p.getByRole('dialog', { name: 'Member details' })
    await expect(detail).toContainText('@island')
    expect((await box(detail)).width).toBe(panel.width)
    await button(detail, 'Back').tap()
    await expect(dialog(p).getByRole('button', { name: '은하' })).toBeFocused()
    await dialog(p).getByRole('button', { name: '은하' }).tap()
    await button(detail, 'Close').tap()
    await expect(button(faces, 'Show 4 more members')).toBeFocused()
    await expect(p.locator('article strong')).toHaveText('은하')
    await expect(dialog(p)).toHaveCount(0)
    await p.close()
  })
})
