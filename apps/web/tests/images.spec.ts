import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const edge = 'https://edge-dev.gofurry.com/v1/gallery/'
const body = readFileSync('../../services/edge/tests/images/still.png')
async function setup(page: Page, count = 3) {
  let tag = 'first'
  const access: string[] = [],
    reads: string[] = []
  const link = (id: string, variant: string, expired = false) => ({
    url: edge + id + '/' + variant + '?token=test',
    expires_at: new Date(Date.now() + (expired ? -1 : 300000)).toISOString(),
  })
  let images = Array.from({ length: count }, (_, i) => ({
    id: String(i),
    original_filename: 'Lake ' + i + '.png',
    folder_id: null as null | string,
    width: 64,
    height: 32,
    mime: 'image/png',
    bytes: body.length,
    source_url: 'https://example.org/sky',
    created_at: new Date().toISOString(),
    thumbnail: link(String(i), 'thumbnail', i === 0),
  }))
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await page.route('**/api/v1/me', r =>
    r.fulfill({
      json: { authenticated: true, uid: 12345678, display_name: 'River', avatar: null, session_tag: tag },
    }),
  )
  await page.route('**/api/v1/gallery/folders', r =>
    r.fulfill({ json: { folders: [{ id: 'album', parent_id: null, name: 'Alpine' }] } }),
  )
  await page.route('**/api/v1/gallery/storage', r =>
    r.fulfill({
      json: {
        used_bytes: images.length * body.length,
        available_bytes: 100000000 - images.length * body.length,
        limit_bytes: 100000000,
        reserved_bytes: 0,
      },
    }),
  )
  await page.route('**/api/v1/gallery/images**', r => {
    const req = r.request(),
      url = new URL(req.url())
    expect(req.headers()['x-gofurry-session']).toBe(tag)
    const id = url.pathname.split('/')[5]
    if (url.pathname.endsWith('/access')) {
      const variant = url.searchParams.get('variant')!
      access.push(id + '/' + variant)
      return r.fulfill({ json: link(id, variant) })
    }
    if (req.method() === 'DELETE') {
      images = images.filter(image => image.id !== id)
      return r.fulfill({ status: 204 })
    }
    if (req.method() === 'PATCH') {
      images.find(image => image.id === id)!.folder_id = req.postDataJSON().folder_id
      return r.fulfill({ status: 204 })
    }
    const folder = url.searchParams.get('folder')
    const all = images.filter(image => tag === 'first' && (!folder || (image.folder_id ?? 'root') === folder))
    const offset = Number(url.searchParams.get('cursor')),
      size = count > 3 ? 60 : 2
    return r.fulfill({
      json: {
        images: all.slice(offset, offset + size),
        next_cursor: offset + size < all.length ? String(offset + size) : null,
      },
    })
  })
  await page.route(edge + '**', r => {
    reads.push(new URL(r.request().url()).pathname)
    expect(r.request().headers().referer).toBeUndefined()
    return r.fulfill({ body, contentType: 'image/png' })
  })
  await page.goto('/workspace/')
  await expect(page.locator('.photos img').first()).toBeVisible()
  return {
    access,
    reads,
    switchAccount: async () => {
      tag = 'second'
      await page.evaluate(() => {
        const bus = new BroadcastChannel('gf-account')
        bus.postMessage('session')
        bus.close()
      })
    },
  }
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
test('renew a stale thumbnail, preview and reuse, original only on demand, reset on switch', async ({
  page,
}) => {
  const { access, switchAccount } = await setup(page)
  await expect.poll(() => access).toEqual(['0/thumbnail'])
  await expect(page.locator('.photos button')).toHaveCount(2)
  await button(page, 'Lake 0.png').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('img')).toBeVisible()
  await expect(dialog.getByText('64 × 32')).toBeVisible()
  await expect(dialog.getByRole('link')).toHaveAttribute('rel', 'noreferrer noopener')
  await button(page, 'Full screen').click()
  await expect(button(page, 'Exit full screen')).toBeVisible()
  await button(page, 'Exit full screen').click()
  await expect(button(page, 'Full screen')).toBeVisible()
  await button(page, 'Zoom in').click()
  await expect(button(page, 'Fit image')).toHaveText('150%')
  await page.keyboard.press('ArrowRight')
  await expect(dialog.getByText('Lake 1.png')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(dialog.locator('img')).toBeVisible()
  expect(access.filter(x => x === '0/preview')).toHaveLength(1)
  expect(access.some(v => v.includes('original'))).toBe(false)
  await button(page, 'View original').click()
  await expect.poll(() => access.includes('0/original')).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await button(page, 'Load more').click()
  await button(page, 'Lake 2.png').click()
  await switchAccount()
  await expect(page.getByText('Your gallery is empty')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.photos')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('token=')
})
test('move from all images, filter folder and delete with confirmation', async ({ page }) => {
  await setup(page)
  await button(page, 'Lake 0.png').click()
  const dialog = page.getByRole('dialog')
  await button(page, 'Move').click()
  await dialog.getByRole('combobox').selectOption('album')
  await button(page, 'Move').click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('link', { name: 'Root', exact: true }).click()
  await expect(button(page, 'Lake 0.png')).toHaveCount(0)
  await page.getByRole('complementary').getByRole('link', { name: 'Alpine' }).click()
  await button(page, 'Lake 0.png').click()
  await expect(dialog.getByText('Alpine')).toBeVisible()
  await button(page, 'Move').click()
  await button(page, 'Move').click()
  await expect(dialog).toHaveCount(0)
  await button(page, 'Lake 0.png').click()
  await button(page, 'Delete').click()
  await expect(dialog.getByText(/cannot be undone/)).toBeVisible()
  await button(page, 'Cancel').click()
  await button(page, 'Delete').click()
  await button(page, 'Delete').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('This folder is empty')).toBeVisible()
  await expect(page.locator('.space')).toContainText('304')
})
test('mobile grid defers distant thumbnails and exposes image details', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 680 })
  const { reads } = await setup(page, 60)
  expect(reads.length).toBeLessThan(30)
  await button(page, 'Lake 0.png').click()
  await button(page, 'Image details').click()
  await expect(button(page, 'Download original')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await button(page, 'Close preview').click()
  await button(page, 'Lake 59.png').scrollIntoViewIfNeeded()
  await expect.poll(() => reads.some(v => v.includes('/59/thumbnail'))).toBe(true)
})

test('retry a failed resource and renew a previously cached preview on demand', async ({ page }) => {
  const { access } = await setup(page)
  const dialog = page.getByRole('dialog')
  let broken = true
  await page.route(edge + '0/preview**', r => (broken ? r.fulfill({ status: 404 }) : r.fallback()))
  await button(page, 'Lake 0.png').click()
  await expect(dialog.getByText(/Image unavailable/)).toBeVisible()
  broken = false
  await button(page, 'Retry').click()
  await expect(dialog.locator('img')).toBeVisible()
  const issued = access.length
  await button(page, 'Close preview').click()
  await page.evaluate(() => {
    const now = Date.now()
    Date.now = () => now + 600000
  })
  await button(page, 'Lake 0.png').click()
  await expect.poll(() => access.length).toBe(issued + 1)
  await expect(dialog.locator('img')).toBeVisible()
})
